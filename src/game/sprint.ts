import { opponent, winPoints } from './rules';
import type { Color, GameAction, GameState, WinType } from './types';
import { variantConfig } from './variantConfig';

export const MATCH_TARGET_POINTS = 15;
export const MAIN_TIME_MINUTES = 8;
export const INCREMENT_SECONDS = 8;
export const ENABLE_BREAK = true;
export const BREAK_AFTER_MINUTES = 45;
export const BREAK_DURATION_MINUTES = 5;
export const TIMEOUT_LOSES_MATCH = true;

export interface SprintMatchConfig {
  matchTargetPoints: number;
  mainTimeMinutes: number;
  incrementSeconds: number;
  /** Fischer +8s by default. Set true to prevent exceeding the initial 8 minutes. */
  capIncrementAtMainTime: boolean;
  enableBreak: boolean;
  breakAfterMinutes: number;
  breakDurationMinutes: number;
  /** false: timeout awards one round point rather than ending the match */
  timeoutLosesMatch: boolean;
}

export const SPRINT_MATCH_CONFIG: Readonly<SprintMatchConfig> = {
  matchTargetPoints: MATCH_TARGET_POINTS,
  mainTimeMinutes: MAIN_TIME_MINUTES,
  incrementSeconds: INCREMENT_SECONDS,
  capIncrementAtMainTime: false,
  enableBreak: ENABLE_BREAK,
  breakAfterMinutes: BREAK_AFTER_MINUTES,
  breakDurationMinutes: BREAK_DURATION_MINUTES,
  timeoutLosesMatch: TIMEOUT_LOSES_MATCH,
};

export interface TimerSnapshot {
  remainingMs: Readonly<Record<Color, number>>;
  active: Color | null;
  started: boolean;
  elapsedMs: number;
  breakUsed: boolean;
  breakRemainingMs: number;
  timedOut: Color | null;
}

export type PauseReason = 'menu' | 'visibility' | 'advertisement';

/** Independent, monotonic, pause-aware match clock. One clock per color. */
export class MatchTimerService {
  private readonly listeners = new Set<() => void>();
  private readonly pauses = new Set<PauseReason>();
  private readonly now: () => number;
  private interval: ReturnType<typeof setInterval> | undefined;
  private lastSample: number;
  private inGame = false;
  private onTimeout: ((color: Color) => void) | null = null;
  private snapshot: TimerSnapshot;

  constructor(public readonly config: Readonly<SprintMatchConfig>, now: () => number = () => performance.now(), autoTick = true) {
    this.now = now;
    this.lastSample = now();
    const initial = config.mainTimeMinutes * 60_000;
    this.snapshot = {
      remainingMs: { white: initial, black: initial },
      active: null,
      started: false,
      elapsedMs: 0,
      breakUsed: false,
      breakRemainingMs: 0,
      timedOut: null,
    };
    if (autoTick) this.interval = setInterval(() => this.update(), 100);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): TimerSnapshot => this.snapshot;
  getBreakActive = (): boolean => this.snapshot.breakRemainingMs > 0;

  setOnTimeout(listener: ((color: Color) => void) | null) {
    this.onTimeout = listener;
  }

  private commit(next: TimerSnapshot) {
    this.snapshot = next;
    this.listeners.forEach((l) => l());
  }

  /** Sample elapsed monotonic time; safe against throttled background intervals. */
  update() {
    const now = this.now();
    const delta = Math.max(0, now - this.lastSample);
    this.lastSample = now;
    if (!delta || !this.snapshot.started || this.pauses.size) return;
    const s = this.snapshot;

    if (s.breakRemainingMs > 0) {
      // Shared break freezes both players. The clock resumes on the next tick.
      this.commit({ ...s, breakRemainingMs: Math.max(0, s.breakRemainingMs - delta) });
      return;
    }
    if (!this.inGame) return;

    const next: TimerSnapshot = { ...s, elapsedMs: s.elapsedMs + delta };
    if (s.active) {
      const remaining = Math.max(0, s.remainingMs[s.active] - delta);
      next.remainingMs = { ...s.remainingMs, [s.active]: remaining };
      if (remaining === 0) {
        next.timedOut = s.active;
        next.active = null;
        this.inGame = false;
      }
    }
    this.commit(next);
    if (next.timedOut && !s.timedOut) this.onTimeout?.(next.timedOut);
  }

  startTurn(color: Color) {
    this.update();
    const s = this.snapshot;
    if (s.timedOut) return;
    this.inGame = true;
    this.commit({ ...s, started: true, active: color });
  }

  completeTurn(color: Color) {
    this.update();
    const s = this.snapshot;
    if (s.active !== color || s.timedOut) return;
    const current = s.remainingMs[color] + this.config.incrementSeconds * 1000;
    const remaining = this.config.capIncrementAtMainTime ? Math.min(current, this.config.mainTimeMinutes * 60_000) : current;
    this.commit({ ...s, active: null, remainingMs: { ...s.remainingMs, [color]: remaining } });
  }

  endGame() {
    this.update();
    this.inGame = false;
    if (this.snapshot.active || this.snapshot.breakRemainingMs) {
      this.commit({ ...this.snapshot, active: null, breakRemainingMs: 0 });
    }
  }

  /** Preserve both clocks, elapsed match time and break usage between rounds. */
  nextGame() {
    this.update();
    this.inGame = false;
    if (this.snapshot.timedOut) {
      const loser = this.snapshot.timedOut;
      // If timeout only loses a game, give the timed-out player a new clock.
      // With the default match-loss rule nextGame is never called after timeout.
      const remainingMs = this.config.timeoutLosesMatch
        ? this.snapshot.remainingMs
        : { ...this.snapshot.remainingMs, [loser]: this.config.mainTimeMinutes * 60_000 };
      this.commit({ ...this.snapshot, timedOut: null, remainingMs });
    }
  }

  setPaused(reason: PauseReason, paused: boolean) {
    this.update();
    if (paused) this.pauses.add(reason);
    else this.pauses.delete(reason);
    this.lastSample = this.now();
  }

  canBreak(): boolean {
    const s = this.snapshot;
    return this.config.enableBreak && !s.breakUsed && s.started && this.inGame && !s.timedOut && s.breakRemainingMs === 0 &&
      s.elapsedMs >= this.config.breakAfterMinutes * 60_000;
  }

  requestBreak(): boolean {
    this.update();
    if (!this.canBreak()) return false;
    this.commit({ ...this.snapshot, breakUsed: true, breakRemainingMs: this.config.breakDurationMinutes * 60_000 });
    return true;
  }

  dispose() {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    this.onTimeout = null;
    this.listeners.clear();
  }
}

export type SprintResultKind = WinType | 'timeout';

export interface SprintRoundResult {
  winner: Color;
  kind: SprintResultKind;
  points: number;
  matchWinner: Color | null;
  round: number;
}

export interface SprintMatchSnapshot {
  score: Readonly<Record<Color, number>>;
  round: number;
  matchWinner: Color | null;
  lastResult: SprintRoundResult | null;
}

/** Sprint composes the existing short-nardy reducer with match scoring & clocks. */
export class SprintBackgammonMode {
  readonly piecesCount = variantConfig('sprint').piecesCount;
  readonly config: Readonly<SprintMatchConfig>;
  readonly timer: MatchTimerService;
  private readonly listeners = new Set<() => void>();
  private snapshot: SprintMatchSnapshot = {
    score: { white: 0, black: 0 }, round: 1, matchWinner: null, lastResult: null,
  };

  constructor(overrides: Partial<SprintMatchConfig> = {}, now?: () => number, autoTick = true) {
    this.config = { ...SPRINT_MATCH_CONFIG, ...overrides };
    this.timer = new MatchTimerService(this.config, now, autoTick);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): SprintMatchSnapshot => this.snapshot;

  private commit(next: SprintMatchSnapshot) {
    this.snapshot = next;
    this.listeners.forEach((l) => l());
  }

  observeAction(action: GameAction, prev: GameState, next: GameState) {
    if (action.type === 'ROLL' && prev.phase === 'rolling' && next.phase === 'moving') {
      this.timer.startTurn(prev.turn);
    } else if (action.type === 'END_TURN' && prev.phase === 'moving' && next.phase === 'rolling') {
      this.timer.completeTurn(prev.turn);
    } else if (action.type === 'MOVE' && next.phase === 'finished') {
      this.timer.completeTurn(prev.turn);
      this.timer.endGame();
    } else if (action.type === 'RESIGN') {
      this.timer.endGame();
    }
  }

  /** Called exactly once per completed game, including cox/mars. */
  finishGame(winner: Color, kind: WinType): SprintRoundResult {
    if (this.snapshot.lastResult) return this.snapshot.lastResult;
    this.timer.endGame();
    const points = winPoints(kind);
    const score = { ...this.snapshot.score, [winner]: this.snapshot.score[winner] + points };
    const matchWinner = score[winner] >= this.config.matchTargetPoints ? winner : null;
    const result: SprintRoundResult = { winner, kind, points, round: this.snapshot.round, matchWinner };
    this.commit({ ...this.snapshot, score, matchWinner, lastResult: result });
    return result;
  }

  /** Timeout: default is immediate match loss; optionally only a single round. */
  timeout(loser: Color): SprintRoundResult {
    if (this.snapshot.lastResult) return this.snapshot.lastResult;
    this.timer.endGame();
    const winner = opponent(loser);
    const points = this.config.timeoutLosesMatch ? 0 : 1;
    const score = { ...this.snapshot.score, [winner]: this.snapshot.score[winner] + points };
    const matchWinner = this.config.timeoutLosesMatch || score[winner] >= this.config.matchTargetPoints ? winner : null;
    const result: SprintRoundResult = { winner, kind: 'timeout', points, round: this.snapshot.round, matchWinner };
    this.commit({ ...this.snapshot, score, matchWinner, lastResult: result });
    return result;
  }

  nextGame(): boolean {
    if (!this.snapshot.lastResult || this.snapshot.matchWinner) return false;
    this.timer.nextGame();
    this.commit({ ...this.snapshot, round: this.snapshot.round + 1, lastResult: null });
    return true;
  }

  dispose() {
    this.timer.dispose();
    this.listeners.clear();
  }
}