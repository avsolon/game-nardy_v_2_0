import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  allInHome, applyMoveToBoard, createBoard, createGame, legalMoves, movesForDie, pipCount,
  reduce, winPoints, winTypeFor,
} from './rules';
import { HumanController } from './controllers';
import { GameSession } from './session';
import { MatchTimerService, SprintBackgammonMode, SPRINT_MATCH_CONFIG } from './sprint';
import type { BoardState, Color } from './types';
import { variantConfig } from './variantConfig';

const emptyBoard = (): BoardState => ({
  stacks: Array.from({ length: 24 }, () => [] as string[]),
  bar: { white: [], black: [] },
  off: { white: [], black: [] },
});

const turn = (color: Color, variant: 'sprint' | 'short' = 'sprint') => ({ color, variant, headLimit: 1 });

describe('sprint setup and short-nardy movement', () => {
  it('places exactly three checkers in mirrored opposing home boards', () => {
    const board = createBoard('sprint');
    expect([23, 22, 21].map((i) => board.stacks[i])).toEqual([['w0'], ['w1'], ['w2']]);
    expect([0, 1, 2].map((i) => board.stacks[i])).toEqual([['b0'], ['b1'], ['b2']]);
    expect(board.stacks.flat()).toHaveLength(6);
    expect(variantConfig('sprint').piecesCount).toBe(3);
    expect(pipCount(board, 'white', 'sprint')).toBe(24 + 23 + 22);
    expect(pipCount(board, 'black', 'sprint')).toBe(24 + 23 + 22);
  });

  it('does not change the long or short setups', () => {
    const long = createBoard('long');
    expect(long.stacks[11]).toHaveLength(15);
    expect(long.stacks[23]).toHaveLength(15);
    const short = createBoard('short');
    expect([23, 12, 7, 5].map((i) => short.stacks[i].length)).toEqual([2, 5, 3, 5]);
    expect([0, 11, 16, 18].map((i) => short.stacks[i].length)).toEqual([2, 5, 3, 5]);
    expect(short.bar.white).toHaveLength(0);
  });

  it('moves white down and black up, sharing the short-nardy move generator', () => {
    const board = createBoard('sprint');
    expect(movesForDie(board, 1, 0, turn('white'))).toContainEqual({ from: 23, to: 22, die: 1 });
    expect(movesForDie(board, 1, 0, turn('black'))).toContainEqual({ from: 0, to: 1, die: 1 });
    expect(movesForDie(board, 1, 0, turn('white', 'short'))).toEqual(movesForDie(board, 1, 0, turn('white')));
  });

  it('hits a blot, forces re-entry, and blocks points with two enemies', () => {
    const board = emptyBoard();
    board.stacks[7] = ['w0'];
    board.stacks[6] = ['b0'];
    const hit = { from: 7, to: 6, die: 1 } as const;
    expect(movesForDie(board, 1, 0, turn('white'))).toContainEqual(hit);
    const next = applyMoveToBoard(board, hit, 'white');
    expect(next.bar.black).toEqual(['b0']);
    expect(next.stacks[6]).toEqual(['w0']);

    // Black can enter from the bar on point 2 with die 2, but cannot
    // move any other piece until every bar checker has been entered.
    next.stacks[10] = ['b1'];
    expect(movesForDie(next, 2, 0, turn('black'))).toEqual([{ from: 'bar', to: 1, die: 2 }]);
    next.stacks[1] = ['w1', 'w2'];
    expect(movesForDie(next, 2, 0, turn('black'))).toEqual([]);

    const whiteOnBar = createBoard('sprint');
    whiteOnBar.bar.white.push(whiteOnBar.stacks[23].pop()!);
    expect(movesForDie(whiteOnBar, 2, 0, turn('white'))).toEqual([{ from: 'bar', to: 22, die: 2 }]);
  });

  it('only bears off once all pieces are home and the bar is empty', () => {
    const board = emptyBoard();
    board.stacks[0] = ['w0'];
    board.stacks[1] = ['w1'];
    board.stacks[2] = ['w2'];
    expect(allInHome(board, 'white', 'sprint')).toBe(true);
    expect(movesForDie(board, 6, 0, turn('white'))).toEqual([{ from: 2, to: 'off', die: 6 }]);
    board.bar.white.push(board.stacks[0].pop()!);
    expect(allInHome(board, 'white', 'sprint')).toBe(false);
    expect(movesForDie(board, 6, 0, turn('white'))).toEqual([{ from: 'bar', to: 18, die: 6 }]);

    const black = emptyBoard();
    black.stacks[23] = ['b0'];
    black.stacks[22] = ['b1'];
    black.stacks[21] = ['b2'];
    expect(allInHome(black, 'black', 'sprint')).toBe(true);
    expect(movesForDie(black, 1, 0, turn('black'))).toContainEqual({ from: 23, to: 'off', die: 1 });
    expect(movesForDie(black, 6, 0, turn('black'))).toEqual([{ from: 21, to: 'off', die: 6 }]);
  });

  it('uses the higher die when only one can be played', () => {
    const board = emptyBoard();
    board.bar.black = ['b0'];
    board.stacks[23] = ['b1', 'b2'];
    board.stacks[2] = ['w0', 'w1'];
    const game = { ...createGame('sprint'), board, phase: 'moving' as const, turn: 'black' as const,
      dice: [1, 2] as [number, number], remaining: [1, 2] };
    expect(legalMoves(game)).toEqual([{ from: 'bar', to: 1, die: 2 }]);
  });

  it('plays a complete sprint game without losing or duplicating any checker', () => {
    let seed = 8421;
    const nextDie = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed % 6) + 1;
    };
    let game = createGame('sprint');
    game = reduce(game, { type: 'OPENING_ROLL', color: 'white', value: 6 });
    game = reduce(game, { type: 'OPENING_ROLL', color: 'black', value: 2 });

    for (let steps = 0; steps < 2000 && game.phase !== 'finished'; steps++) {
      if (game.phase === 'rolling') {
        game = reduce(game, { type: 'ROLL', dice: [nextDie(), nextDie()] });
      } else {
        const moves = legalMoves(game);
        game = reduce(game, moves.length ? { type: 'MOVE', move: moves[0] } : { type: 'END_TURN' });
      }
      for (const color of ['white', 'black'] as const) {
        const initial = color === 'white' ? 'w' : 'b';
        const onBoard = game.board.stacks.flat().filter((id) => id.startsWith(initial));
        const ids = [...onBoard, ...game.board.bar[color], ...game.board.off[color]];
        expect(ids).toHaveLength(3);
        expect(new Set(ids).size).toBe(3);
      }
    }
    expect(game.phase).toBe('finished');
    expect(game.board.off[game.winner!]).toHaveLength(3);
  });
});

describe('single, mars, cox and instant victory', () => {
  it('scores 1/2/3 using the same rules in short and sprint', () => {
    const board = emptyBoard();
    board.stacks[8] = ['b0', 'b1', 'b2'];
    expect(winTypeFor(board, 'white', 'sprint')).toBe('mars');
    expect(winTypeFor(board, 'white', 'short')).toBe('mars');
    board.bar.black.push(board.stacks[8].pop()!);
    expect(winTypeFor(board, 'white', 'sprint')).toBe('cox');
    board.bar.black.pop();
    board.stacks[2] = ['b2']; // winner White's home board
    expect(winTypeFor(board, 'white', 'sprint')).toBe('cox');
    board.off.black.push('b2');
    expect(winTypeFor(board, 'white', 'sprint')).toBe('oin');
    expect(winPoints('oin')).toBe(1);
    expect(winPoints('mars')).toBe(2);
    expect(winPoints('cox')).toBe(3);
  });

  it('finishes immediately when the third checker leaves the board', () => {
    const board = emptyBoard();
    board.off.white = ['w0', 'w1'];
    board.stacks[0] = ['w2'];
    board.stacks[1] = ['b0']; // cox: Black remains in White's home
    board.stacks[9] = ['b1', 'b2'];
    const game = { ...createGame('sprint'), board, phase: 'moving' as const, turn: 'white' as const,
      dice: [1, 1] as [number, number], remaining: [1, 1, 1, 1] };
    const finished = reduce(game, { type: 'MOVE', move: { from: 0, to: 'off', die: 1 } });
    expect(finished.phase).toBe('finished');
    expect(finished.winner).toBe('white');
    expect(finished.board.off.white).toHaveLength(3);
    expect(finished.winType).toBe('cox');
  });
});

describe('automatic dice', () => {
  it('rolls for a human without a button once the rolling phase begins', () => {
    vi.useFakeTimers();
    const game = { ...createGame('sprint'), phase: 'rolling' as const };
    const session = new GameSession({
      white: new HumanController('white'), black: new HumanController('black'),
    }, game);
    try {
      session.start();
      vi.advanceTimersByTime(900);
      expect(session.getState().phase).toBe('moving');
      expect(session.getState().dice?.every((die) => die >= 1 && die <= 6)).toBe(true);
    } finally {
      session.dispose();
      vi.useRealTimers();
    }
  });
});

describe('match clock', () => {
  const clocks: MatchTimerService[] = [];
  afterEach(() => clocks.splice(0).forEach((clock) => clock.dispose()));

  it('starts on the first main roll, runs only for the mover and adds Fischer increment', () => {
    let now = 0;
    const clock = new MatchTimerService({ ...SPRINT_MATCH_CONFIG, mainTimeMinutes: 1 }, () => now, false);
    clocks.push(clock);
    now = 5_000;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(60_000);
    expect(clock.getSnapshot().elapsedMs).toBe(0);

    clock.startTurn('white');
    now += 2_500;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(57_500);
    expect(clock.getSnapshot().remainingMs.black).toBe(60_000);
    clock.completeTurn('white');
    expect(clock.getSnapshot().remainingMs.white).toBe(65_500); // +8, not capped by default

    now += 1_000; // waiting for next roll: neither player's clock ticks
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(65_500);
    clock.startTurn('black');
    now += 1_500;
    clock.update();
    expect(clock.getSnapshot().remainingMs.black).toBe(58_500);
    expect(clock.getSnapshot().elapsedMs).toBe(5_000);
  });

  it('stops during hidden tabs and advertisements without losing background time', () => {
    let now = 0;
    const clock = new MatchTimerService(SPRINT_MATCH_CONFIG, () => now, false);
    clocks.push(clock);
    clock.startTurn('white');
    now = 2_000;
    clock.setPaused('visibility', true);
    now += 120_000;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(478_000);
    clock.setPaused('visibility', false);
    clock.setPaused('advertisement', true);
    now += 30_000;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(478_000);
    clock.setPaused('advertisement', false);
    now += 1_000;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(477_000);
  });

  it('times out once at zero and can optionally cap the increment at main time', () => {
    let now = 0;
    const clock = new MatchTimerService({ ...SPRINT_MATCH_CONFIG, mainTimeMinutes: 0.01, capIncrementAtMainTime: true }, () => now, false);
    clocks.push(clock);
    const onTimeout = vi.fn();
    clock.setOnTimeout(onTimeout);
    clock.startTurn('white');
    now += 250;
    clock.completeTurn('white');
    expect(clock.getSnapshot().remainingMs.white).toBe(600);
    clock.startTurn('black');
    now += 601;
    clock.update();
    expect(clock.getSnapshot().remainingMs.black).toBe(0);
    expect(clock.getSnapshot().timedOut).toBe('black');
    now += 10_000;
    clock.update();
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('offers one shared break after the configured threshold and resumes both clocks', () => {
    let now = 0;
    const clock = new MatchTimerService({ ...SPRINT_MATCH_CONFIG, breakAfterMinutes: 0.01, breakDurationMinutes: 0.05 }, () => now, false);
    clocks.push(clock);
    clock.startTurn('white');
    expect(clock.requestBreak()).toBe(false);
    now += 1_000;
    clock.update();
    expect(clock.requestBreak()).toBe(true);
    const before = clock.getSnapshot().remainingMs.white;
    now += 1_000;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(before);
    clock.setPaused('visibility', true);
    now += 10_000;
    clock.update();
    expect(clock.getSnapshot().breakRemainingMs).toBe(2_000);
    clock.setPaused('visibility', false);
    now += 2_100;
    clock.update();
    expect(clock.getBreakActive()).toBe(false);
    now += 500;
    clock.update();
    expect(clock.getSnapshot().remainingMs.white).toBe(before - 500);
    expect(clock.requestBreak()).toBe(false);
  });
});

describe('sprint match', () => {
  it('keeps score and time between games; ends at the target and supports a fresh match', () => {
    const mode = new SprintBackgammonMode({ matchTargetPoints: 5 }, () => 0, false);
    try {
      expect(mode.piecesCount).toBe(3);
      const first = mode.finishGame('white', 'cox');
      expect(first.points).toBe(3);
      expect(mode.finishGame('white', 'cox')).toBe(first); // idempotent
      expect(mode.getSnapshot().score.white).toBe(3);
      expect(mode.nextGame()).toBe(true);
      expect(mode.getSnapshot().round).toBe(2);
      const second = mode.finishGame('white', 'mars');
      expect(second.points).toBe(2);
      expect(second.matchWinner).toBe('white');
      expect(mode.getSnapshot().score.white).toBe(5);
      expect(mode.nextGame()).toBe(false);
    } finally {
      mode.dispose();
    }
  });

  it('ends the whole match on timeout by default', () => {
    const mode = new SprintBackgammonMode({}, () => 0, false);
    try {
      const result = mode.timeout('black');
      expect(result.winner).toBe('white');
      expect(result.matchWinner).toBe('white');
      expect(result.points).toBe(0);
      expect(mode.nextGame()).toBe(false);
    } finally {
      mode.dispose();
    }
  });

  it('can instead award a single round point on timeout via config', () => {
    let now = 0;
    const mode = new SprintBackgammonMode({ timeoutLosesMatch: false }, () => now, false);
    try {
      mode.timer.setOnTimeout((loser) => mode.timeout(loser));
      mode.timer.startTurn('white');
      now = 8 * 60_000 + 1;
      mode.timer.update();
      const result = mode.getSnapshot().lastResult!;
      expect(result.winner).toBe('black');
      expect(result.matchWinner).toBeNull();
      expect(result.points).toBe(1);
      expect(mode.getSnapshot().score.black).toBe(1);
      expect(mode.nextGame()).toBe(true);
      expect(mode.timer.getSnapshot().timedOut).toBeNull();
      expect(mode.timer.getSnapshot().remainingMs.white).toBe(8 * 60_000);
    } finally {
      mode.dispose();
    }
  });

  it('preserves the clock and the single shared break across games', () => {
    let now = 0;
    const mode = new SprintBackgammonMode({ breakAfterMinutes: 0 }, () => now, false);
    try {
      mode.timer.startTurn('white');
      now = 2_000;
      mode.timer.completeTurn('white');
      expect(mode.timer.requestBreak()).toBe(true);
      const before = mode.timer.getSnapshot().remainingMs.white;
      mode.finishGame('white', 'oin');
      mode.nextGame();
      expect(mode.timer.getSnapshot().remainingMs.white).toBe(before);
      expect(mode.timer.getSnapshot().breakUsed).toBe(true);
      expect(mode.timer.requestBreak()).toBe(false);
    } finally {
      mode.dispose();
    }
  });

  it('rejects a move after the deadline instead of letting it beat a late timer tick', () => {
    let now = 0;
    const mode = new SprintBackgammonMode({ mainTimeMinutes: 0.001 }, () => now, false);
    const game = { ...createGame('sprint'), phase: 'moving' as const, turn: 'white' as const,
      dice: [1, 2] as [number, number], remaining: [1, 2] };
    const session = new GameSession({
      white: new HumanController('white'), black: new HumanController('black'),
    }, game);
    try {
      session.setBeforeAction((action) => {
        if (action.type === 'MOVE' || action.type === 'END_TURN') {
          mode.timer.update();
          return !mode.timer.getSnapshot().timedOut;
        }
        return true;
      });
      mode.timer.setOnTimeout((loser) => {
        mode.timeout(loser);
        session.dispatch({ type: 'RESIGN', color: loser });
      });
      mode.timer.startTurn('white');
      const move = legalMoves(session.getState())[0];
      expect(move).toBeDefined();
      now = 61;
      expect(session.humanMove(move)).toBe(false);
      expect(session.getState().phase).toBe('finished');
      expect(session.getState().winner).toBe('black');
      expect(mode.getSnapshot().matchWinner).toBe('black');
    } finally {
      session.dispose();
      mode.dispose();
    }
  });
});