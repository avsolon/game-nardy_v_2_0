import { chooseSequence } from './ai';
import { legalMoves, rollDie } from './rules';
import type { GameSession, PlayerController } from './session';
import type { Color, Difficulty, GameState, Move } from './types';
import type { Transport } from '../net/transport';

/** Key that identifies a decision point, to avoid scheduling the same reaction twice. */
const stateKey = (s: GameState) => `${s.phase}:${s.turn}:${s.history.length}`;

/**
 * Shared behaviour for controllers that run on THIS device (human & AI):
 *  - roll the opening die
 *  - end the turn automatically when no moves remain
 */
abstract class LocalController implements PlayerController {
  abstract kind: 'human' | 'ai';
  session!: GameSession;
  protected handled = new Set<string>();
  constructor(public readonly color: Color) {}

  attach(session: GameSession) {
    this.session = session;
  }

  protected once(state: GameState, fn: () => void) {
    const k = stateKey(state);
    if (this.handled.has(k)) return;
    this.handled.add(k);
    fn();
  }

  onState(state: GameState) {
    if (state.phase === 'finished') return;
    if (state.phase === 'opening') {
      if (state.opening[this.color] === null) {
        // one key per opening round (a round = two rolls; ties start a new round)
        const rolls = state.history.filter((a) => a.type === 'OPENING_ROLL').length;
        const k = `open:${this.color}:${rolls >> 1}`;
        if (!this.handled.has(k)) {
          this.handled.add(k);
          const delay = this.color === 'white' ? 500 : 1300;
          this.session.schedule(
            () => this.session.dispatch({ type: 'OPENING_ROLL', color: this.color, value: rollDie() }),
            delay,
          );
        }
      }
      return;
    }
    if (state.turn !== this.color) return;
    if (state.phase === 'moving') {
      const moves = legalMoves(state);
      if (moves.length === 0) {
        this.once(state, () => {
          const noMovesAtAll = state.turnMoves.length === 0;
          this.session.schedule(() => this.session.dispatch({ type: 'END_TURN' }), noMovesAtAll ? 1600 : 500);
        });
        return;
      }
      this.onMustMove(state, moves);
    } else if (state.phase === 'rolling') {
      this.onMustRoll(state);
    }
  }

  protected abstract onMustRoll(state: GameState): void;
  protected abstract onMustMove(state: GameState, moves: Move[]): void;
  reset() {
    this.handled.clear();
  }
  dispose() {
    this.handled.clear();
  }
}

export class HumanController extends LocalController {
  kind = 'human' as const;
  /** Dice are thrown automatically – the player only chooses moves. */
  protected onMustRoll(state: GameState) {
    this.once(state, () => {
      this.session.schedule(() => {
        this.session.dispatch({ type: 'ROLL', dice: [rollDie(), rollDie()] });
      }, 850);
    });
  }
  protected onMustMove() {
    /* UI triggers session.humanMove() */
  }
}

export class AIController extends LocalController {
  kind = 'ai' as const;
  private plan: Move[] = [];
  constructor(color: Color, public difficulty: Difficulty = 'normal') {
    super(color);
  }
  reset() {
    super.reset();
    this.plan = [];
  }
  protected onMustRoll(state: GameState) {
    this.once(state, () => {
      this.session.schedule(() => {
        this.session.dispatch({ type: 'ROLL', dice: [rollDie(), rollDie()] });
      }, 900);
    });
  }
  protected onMustMove(state: GameState, moves: Move[]) {
    this.once(state, () => {
      if (state.turnMoves.length === 0 || this.plan.length === 0) {
        this.plan = chooseSequence(state, this.difficulty);
      }
      let next = this.plan.shift();
      const isLegal = (m: Move) => moves.some((x) => x.from === m.from && x.to === m.to && x.die === m.die);
      if (!next || !isLegal(next)) {
        this.plan = chooseSequence(state, this.difficulty);
        next = this.plan.shift();
      }
      if (!next) next = moves[0];
      const move = next;
      this.session.schedule(() => this.session.dispatch({ type: 'MOVE', move }), state.turnMoves.length === 0 ? 1100 : 650);
    });
  }
}

/**
 * Remote opponent: does nothing locally – all of its actions arrive through
 * the transport attached to the session (see net/transport.ts).
 */
export class RemoteController implements PlayerController {
  kind = 'remote' as const;
  session!: GameSession;
  constructor(public readonly color: Color, public readonly transport: Transport) {}
  attach(session: GameSession) {
    this.session = session;
    session.setTransport(this.transport);
  }
  onState() {}
  reset() {}
  dispose() {}
}
