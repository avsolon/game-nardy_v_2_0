import { opponent } from '../game/rules';
import type { Color, Variant } from '../game/types';
import type { PeerMessage, RawLink } from './protocol';
import type { SessionNetMessage, Transport } from './transport';

export type MatchRole = 'host' | 'guest';
export type MatchKind = 'quick' | 'room';
export type LinkStatus = 'online' | 'lagging' | 'lost';
export type MatchVia = 'p2p' | 'server';

export interface MatchInit {
  link: RawLink;
  role: MatchRole;
  kind: MatchKind;
  code: string | null;
  myName: string;
  opponentName: string;
  hostColor: Color;
  via: MatchVia;
  variant: Variant;
}

/** Matchmaking backend. Implemented by the P2P (PeerJS) and WebSocket-server providers. */
export interface OnlineProvider {
  readonly via: MatchVia;
  quickMatch(o: { name: string; signal: AbortSignal; variant: Variant; onStatus?: (s: 'connecting' | 'waiting') => void }): Promise<OnlineMatch>;
  createRoom(o: { name: string; signal: AbortSignal; variant: Variant; code?: string; onRoom: (code: string) => void }): Promise<OnlineMatch>;
  joinRoom(o: { name: string; code: string; signal: AbortSignal; variant: Variant }): Promise<OnlineMatch>;
}

const PING_EVERY = 2000;
const LAG_AFTER = 8000;
const LOST_AFTER = 30000;
const LOST_AFTER_AWAY = 120000;

/**
 * A live connection with one opponent. Survives several games (rematches):
 * each game has its own id (`gid`) and its own session channel.
 */
export class OnlineMatch {
  readonly role: MatchRole;
  readonly kind: MatchKind;
  readonly code: string | null;
  readonly myName: string;
  readonly opponentName: string;
  readonly via: MatchVia;
  readonly variant: Variant;
  hostColor: Color;
  gid = 1;
  status: LinkStatus = 'online';
  oppAway = false;
  rematch = { me: false, opp: false };
  rtt = 0;

  private link: RawLink;
  private unsubs: (() => void)[] = [];
  private sinks = new Map<number, (m: SessionNetMessage) => void>();
  private buffers = new Map<number, SessionNetMessage[]>();
  private listeners = new Set<() => void>();
  private newGameListeners = new Set<(gid: number) => void>();
  private lastSeen = Date.now();
  private graceUntil = 0;
  private timer: ReturnType<typeof setInterval>;
  private closed = false;
  private version = 0;

  constructor(init: MatchInit) {
    this.link = init.link;
    this.role = init.role;
    this.kind = init.kind;
    this.code = init.code;
    this.myName = init.myName;
    this.opponentName = init.opponentName;
    this.hostColor = init.hostColor;
    this.via = init.via;
    this.variant = init.variant;
    this.unsubs.push(this.link.onMessage(this.handle));
    this.unsubs.push(this.link.onClose(() => this.markLost()));
    this.timer = setInterval(this.tick, PING_EVERY);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get myColor(): Color {
    return this.role === 'host' ? this.hostColor : opponent(this.hostColor);
  }

  // ------------------------------------------------------------ UI subscription (useSyncExternalStore)
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getVersion = () => this.version;

  onNewGame(cb: (gid: number) => void) {
    this.newGameListeners.add(cb);
    return () => {
      this.newGameListeners.delete(cb);
    };
  }

  private emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  // ------------------------------------------------------------ incoming
  private handle = (m: PeerMessage) => {
    this.lastSeen = Date.now();
    if (this.status === 'lagging') {
      this.status = 'online';
      this.emit();
    }
    switch (m.t) {
      case 'action':
        this.route(m.gid, { type: 'action', action: m.action, seq: m.seq, hash: m.h });
        break;
      case 'sync':
        this.route(m.gid, { type: 'sync', state: m.state });
        break;
      case 'sync-req':
        this.route(m.gid, { type: 'sync-req' });
        break;
      case 'ping':
        this.link.send({ t: 'pong', ts: m.ts });
        break;
      case 'pong':
        this.rtt = Date.now() - m.ts;
        break;
      case 'away':
        this.oppAway = m.away;
        this.emit();
        break;
      case 'rematch':
        if (m.gid === this.gid && !this.rematch.opp) {
          this.rematch = { ...this.rematch, opp: true };
          this.emit();
          this.maybeStartNext();
        }
        break;
      case 'start':
        if (this.role === 'guest' && m.gid > this.gid) this.beginGame(m.gid, m.hostColor);
        break;
      case 'leave':
        this.markLost();
        break;
      default:
        break;
    }
  };

  private route(gid: number, msg: SessionNetMessage) {
    if (gid < this.gid) return; // stale message from a finished game
    const sink = this.sinks.get(gid);
    if (sink) sink(msg);
    else {
      const buf = this.buffers.get(gid) ?? [];
      buf.push(msg);
      this.buffers.set(gid, buf);
    }
  }

  // ------------------------------------------------------------ session channel
  /** Transport for the GameSession of game `gid` (buffers messages until subscribed). */
  channel(gid: number): Transport {
    return {
      authoritative: this.role === 'host',
      send: (msg) => {
        if (this.closed) return;
        if (msg.type === 'action') this.link.send({ t: 'action', gid, seq: msg.seq, action: msg.action, h: msg.hash });
        else if (msg.type === 'sync') this.link.send({ t: 'sync', gid, state: msg.state });
        else this.link.send({ t: 'sync-req', gid });
      },
      onMessage: (cb) => {
        this.sinks.set(gid, cb);
        const buffered = this.buffers.get(gid);
        if (buffered) {
          this.buffers.delete(gid);
          buffered.forEach((m) => cb(m));
        }
        return () => {
          if (this.sinks.get(gid) === cb) this.sinks.delete(gid);
        };
      },
      close: () => {},
    };
  }

  // ------------------------------------------------------------ rematch
  requestRematch() {
    if (this.closed || this.status === 'lost' || this.rematch.me) return;
    this.rematch = { ...this.rematch, me: true };
    this.link.send({ t: 'rematch', gid: this.gid });
    this.emit();
    this.maybeStartNext();
  }

  /** The host starts the next game once both players agreed; sides are swapped. */
  private maybeStartNext() {
    if (this.role !== 'host' || !this.rematch.me || !this.rematch.opp) return;
    const gid = this.gid + 1;
    const hostColor = opponent(this.hostColor);
    this.link.send({ t: 'start', gid, hostColor });
    this.beginGame(gid, hostColor);
  }

  private beginGame(gid: number, hostColor: Color) {
    this.gid = gid;
    this.hostColor = hostColor;
    this.rematch = { me: false, opp: false };
    for (const k of Array.from(this.buffers.keys())) if (k < gid) this.buffers.delete(k);
    this.emit();
    this.newGameListeners.forEach((l) => l(gid));
  }

  // ------------------------------------------------------------ liveness
  private tick = () => {
    if (this.closed || this.status === 'lost') return;
    this.link.send({ t: 'ping', ts: Date.now() });
    const now = Date.now();
    if (now < this.graceUntil) return;
    const silence = now - this.lastSeen;
    if (silence > (this.oppAway ? LOST_AFTER_AWAY : LOST_AFTER)) this.markLost();
    else if (silence > LAG_AFTER && this.status === 'online') {
      this.status = 'lagging';
      this.emit();
    }
  };

  private onVisibility = () => {
    const hidden = document.hidden;
    if (!hidden) {
      // our own timers were throttled in background – don't misjudge the opponent
      this.graceUntil = Date.now() + 8000;
      this.lastSeen = Math.max(this.lastSeen, Date.now() - LAG_AFTER / 2);
    }
    this.link.send({ t: 'away', away: hidden });
  };

  private markLost() {
    if (this.status === 'lost') return;
    this.status = 'lost';
    this.emit();
  }

  /** Leave the match for good (notifies the opponent). */
  leave() {
    if (this.closed) return;
    this.closed = true;
    this.link.send({ t: 'leave' });
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.listeners.clear();
    this.newGameListeners.clear();
    this.sinks.clear();
    this.buffers.clear();
    setTimeout(() => this.link.close(), 250); // let the "leave" message flush
  }
}
