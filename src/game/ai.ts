import { analyzeTurn, countAt, HEAD, opponent, ownerAt, pipCount, toAbs, toRel, turnCtx } from './rules';
import type { BoardState, Color, Difficulty, GameState, Move, Variant } from './types';

/** Static evaluation of a board from `c`'s perspective (higher is better). */
export function evaluate(board: BoardState, c: Color, variant: Variant = 'long'): number {
  return variant === 'long' ? evaluateLong(board, c) : evaluateShort(board, c);
}

function evaluateLong(board: BoardState, c: Color): number {
  const opp = opponent(c);
  let score = 0;

  // race
  score += (pipCount(board, opp, 'long') - pipCount(board, c, 'long')) * 1.0;
  score += board.off[c].length * 12;
  score -= board.off[opp].length * 10;

  // where is the opponent's furthest-back checker (in opp-rel coords)?
  let oppMinRel = 24;
  for (let i = 0; i < 24; i++) if (ownerAt(board, i) === opp) oppMinRel = Math.min(oppMinRel, toRel(i, opp));

  // own structure: consecutive points / blocks in front of opponent checkers
  let run = 0;
  let distinctPoints = 0;
  for (let rel = 0; rel < 24; rel++) {
    const abs = toAbs(rel, opp);
    if (ownerAt(board, abs) === c) {
      run++;
      distinctPoints++;
      // a point ahead of opponent's rearmost checker is a blocker
      if (rel > oppMinRel) score += 2.5 + Math.min(run, 5) * 1.5;
    } else {
      if (run >= 3) score += run * run * 0.8;
      run = 0;
    }
  }
  if (run >= 3) score += run * run * 0.8;
  score += distinctPoints * 1.2;

  // penalty for leaving many checkers on head mid-game
  const headCount = ownerAt(board, HEAD[c]) === c ? countAt(board, HEAD[c]) : 0;
  score -= Math.max(0, headCount - 8) * 1.5;

  // penalty for tall stacks (inflexible)
  for (let i = 0; i < 24; i++) {
    if (ownerAt(board, i) === c && i !== HEAD[c]) {
      const n = countAt(board, i);
      if (n > 3) score -= (n - 3) * 1.2;
    }
  }

  // home distribution for bearing off
  for (let i = 0; i < 24; i++) {
    if (ownerAt(board, i) === c && toRel(i, c) >= 18) score += 0.6;
  }
  return score;
}

/** Short nardy evaluation: race, bar, blots, home board, primes. */
function evaluateShort(board: BoardState, c: Color): number {
  const opp = opponent(c);
  let score = 0;

  score += (pipCount(board, opp, 'short') - pipCount(board, c, 'short')) * 1.0;
  score += board.off[c].length * 14;
  score -= board.off[opp].length * 12;
  score += board.bar[opp].length * 16; // opponent on the bar is gold
  score -= board.bar[c].length * 18;

  const homeOf = (col: Color): [number, number] => (col === 'white' ? [0, 5] : [18, 23]);
  const [h0, h1] = homeOf(c);
  const [o0, o1] = homeOf(opp);

  for (let i = 0; i < 24; i++) {
    const o = ownerAt(board, i);
    if (o === c) {
      const n = countAt(board, i);
      if (n === 1) score -= 5; // blot
      if (n >= 2 && i >= h0 && i <= h1) score += 4; // home board point
      if (n >= 2 && i >= o0 && i <= o1) score += 2; // prime in opponent's home
    } else if (o === opp && countAt(board, i) === 1) {
      score += 3; // hittable blot
    }
  }

  // consecutive own points (prime)
  let run = 0;
  for (let i = 0; i < 24; i++) {
    if (ownerAt(board, i) === c && countAt(board, i) >= 2) {
      run++;
      if (run >= 3) score += run * 1.2;
    } else run = 0;
  }
  return score;
}

/** Choose a full move sequence for the current player. */
export function chooseSequence(state: GameState, difficulty: Difficulty): Move[] {
  const { finals } = analyzeTurn(state.board, state.remaining, state.headMoves, turnCtx(state), true);
  if (!finals.length) return [];
  if (finals.length === 1) return finals[0].moves;

  const scored = finals.map((f) => ({ moves: f.moves, score: evaluate(f.board, state.turn, state.variant) }));
  scored.sort((a, b) => b.score - a.score);

  if (difficulty === 'hard') return scored[0].moves;
  if (difficulty === 'normal') {
    // mostly best, sometimes top-3 with noise
    const noise = scored.map((s) => ({ ...s, score: s.score + (Math.random() - 0.5) * 6 }));
    noise.sort((a, b) => b.score - a.score);
    return noise[0].moves;
  }
  // easy: random among top half with bias
  const pool = scored.slice(0, Math.max(2, Math.ceil(scored.length / 2)));
  const noise = pool.map((s) => ({ ...s, score: s.score + (Math.random() - 0.5) * 20 }));
  noise.sort((a, b) => b.score - a.score);
  return noise[0].moves;
}
