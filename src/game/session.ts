import { createGame, legalMoves, reduce, stateHash } from './rules';
import type { Color, GameAction, GameState, Move } from './types';
import type { SessionNetMessage, Transport } from '../net/transport';

export interface SessionEvent {
  action: GameAction;
  prev: GameState;
  next: GameState;
  origin: 'local' | 'remote';
}

/**
 * A controller decides actions for one color. The session calls `onState`
 * after every state change; the controller may react if it is its turn.
 */
export interface PlayerController {
  readonly kind: 'human' | 'ai' | 'remote';
  readonly color: Color;
  attach(session: GameSession): void;
  onState(state: GameState): void;
  /** Forget per-state bookkeeping (called after a network resync). */
  reset(): void;
  dispose(): void;
}

type Listener = (state: GameState) => void;
type EventListener = (e: SessionEvent) => void;

/**
 * Framework-agnostic orchestrator: owns the state, validates & applies actions,
 * drives controllers, offers pause-aware timers and replicates actions over a
 * Transport (online play).
 */
export class GameSession {
  state: GameState;
  controllers: Record<Color, PlayerController>;
  paused = false;
  disposed = false;
  private listeners = new Set<Listener>();
  private eventListeners = new Set<EventListener>();
  private deferred: (() => void)[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private transport: Transport | null = null;
  private unsubTransport: (() => void) | null = null;
  private beforeAction: ((action: GameAction) => boolean) | null = null;
  private started = false;
  private seq = 0;

  constructor(controllers: Record<Color, PlayerController>, initial?: GameState) {
    this.state = initial ?? createGame();
    this.controllers = controllers;
    controllers.white.attach(this);
    controllers.black.attach(this);
  }

  /** Re-startable after dispose() (React StrictMode double-mount safe). */
  start() {
    this.disposed = false;
    this.started = true;
    this.subscribeTransport();
    this.notifyControllers();
  }

  // ------------------------------------------------------------ subscriptions
  subscribe = (cb: Listener) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  onEvent = (cb: EventListener) => {
    this.eventListeners.add(cb);
    return () => {
      this.eventListeners.delete(cb);
    };
  };
  getState = () => this.state;

  /** Optional deadline guard, called before a local or remote action is applied. */
  setBeforeAction(fn: ((action: GameAction) => boolean) | null) {
    this.beforeAction = fn;
  }

  // ------------------------------------------------------------ network
  setTransport(t: Transport) {
    this.transport = t;
    if (this.started && !this.disposed) this.subscribeTransport();
  }

  private subscribeTransport() {
    if (!this.transport || this.unsubTransport) return;
    this.unsubTransport = this.transport.onMessage((m) => this.onNetMessage(m));
  }

  private remoteColor(): Color | null {
    if (this.controllers.white.kind === 'remote') return 'white';
    if (this.controllers.black.kind === 'remote') return 'black';
    return null;
  }

  /** The opponent may only act for its own color (anti-cheat / desync guard). */
  private isFromRemoteSide(a: GameAction): boolean {
    const rc = this.remoteColor();
    if (!rc) return true;
    if (a.type === 'OPENING_ROLL' || a.type === 'RESIGN') return a.color === rc;
    return this.state.turn === rc;
  }

  private onNetMessage(m: SessionNetMessage) {
    if (this.disposed) return;
    const t = this.transport;
    if (!t) return;
    if (m.type === 'action') {
      const applied = this.isFromRemoteSide(m.action) && this.dispatch(m.action, 'remote');
      // opening rolls are concurrent, so intermediate hashes may legitimately differ
      const comparable = m.action.type !== 'OPENING_ROLL';
      if (!applied || (comparable && m.hash && m.hash !== stateHash(this.state))) this.resolveDesync();
    } else if (m.type === 'sync-req') {
      if (t.authoritative) t.send({ type: 'sync', state: this.snapshot() });
    } else if (m.type === 'sync') {
      if (!t.authoritative) this.replaceState(m.state);
    }
  }

  private resolveDesync() {
    const t = this.transport;
    if (!t) return;
    if (t.authoritative) t.send({ type: 'sync', state: this.snapshot() });
    else t.send({ type: 'sync-req' });
  }

  private snapshot(): GameState {
    return { ...this.state, history: [] };
  }

  /** Replace the whole state (authoritative snapshot from the host). */
  replaceState(next: GameState) {
    if (this.disposed) return;
    this.state = next;
    this.controllers.white.reset();
    this.controllers.black.reset();
    this.listeners.forEach((l) => l(next));
    this.notifyControllers();
  }

  // ------------------------------------------------------------ dispatch
  dispatch(action: GameAction, origin: 'local' | 'remote' = 'local'): boolean {
    if (this.disposed) return false;
    if (this.beforeAction && !this.beforeAction(action)) return false;
    const prev = this.state;
    const next = reduce(prev, action);
    if (next === prev) return false;
    this.state = next;
    if (origin === 'local' && this.transport) {
      this.transport.send({ type: 'action', action, seq: this.seq++, hash: stateHash(next) });
    }
    const ev: SessionEvent = { action, prev, next, origin };
    this.eventListeners.forEach((l) => l(ev));
    this.listeners.forEach((l) => l(next));
    this.notifyControllers();
    return true;
  }

  private notifyControllers() {
    if (this.disposed) return;
    const s = this.state;
    this.controllers.white.onState(s);
    this.controllers.black.onState(s);
  }

  // ------------------------------------------------------------ helpers
  current(): PlayerController {
    return this.controllers[this.state.turn];
  }
  isHumanTurn(): boolean {
    return this.current().kind === 'human' && this.state.phase !== 'finished';
  }
  legalMoves(): Move[] {
    return legalMoves(this.state);
  }

  /** Called by UI for the human player */
  humanRoll(dice: [number, number]) {
    if (!this.isHumanTurn() || this.state.phase !== 'rolling') return false;
    return this.dispatch({ type: 'ROLL', dice });
  }
  humanMove(move: Move) {
    if (!this.isHumanTurn() || this.state.phase !== 'moving') return false;
    return this.dispatch({ type: 'MOVE', move });
  }
  humanUndo() {
    if (!this.isHumanTurn()) return false;
    return this.dispatch({ type: 'UNDO_TURN' });
  }

  // ------------------------------------------------------------ pause-aware timers
  schedule(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (this.disposed) return;
      if (this.paused) this.deferred.push(fn);
      else fn();
    }, ms);
    this.timers.add(t);
    return t;
  }
  pause() {
    this.paused = true;
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    const d = this.deferred;
    this.deferred = [];
    d.forEach((fn) => fn());
  }

  dispose() {
    this.disposed = true;
    this.beforeAction = null;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.controllers.white.dispose();
    this.controllers.black.dispose();
    this.deferred = [];
    this.unsubTransport?.();
    this.unsubTransport = null;
  }
}
