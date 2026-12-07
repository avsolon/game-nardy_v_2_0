import type { BoardState, CheckerId, Color, GameAction, GameState, Move, Variant, WinType } from './types';
import { variantConfig } from './variantConfig';

// Point 1 is the lower-left point; point 13 is the upper-right point.
export const HEAD: Record<Color, number> = { white: 11, black: 23 };

export const opponent = (c: Color): Color => (c === 'white' ? 'black' : 'white');
export const colorOf = (id: CheckerId): Color => (id[0] === 'w' ? 'white' : 'black');

// Relative progress increases counter-clockwise around the on-screen board.
// Both colors share this visual direction but begin from opposite heads.
export const toRel = (abs: number, c: Color) => (HEAD[c] - abs + 24) % 24;
export const toAbs = (rel: number, c: Color) => (HEAD[c] - rel + 24) % 24;

export function ownerAt(board: BoardState, abs: number): Color | null {
  const s = board.stacks[abs];
  return s.length ? colorOf(s[0]) : null;
}
export const countAt = (board: BoardState, abs: number) => board.stacks[abs].length;

export function createBoard(variant: Variant = 'long'): BoardState {
  const stacks: CheckerId[][] = Array.from({ length: 24 }, () => []);
  const off = { white: [] as CheckerId[], black: [] as CheckerId[] };
  const bar = { white: [] as CheckerId[], black: [] as CheckerId[] };
  const config = variantConfig(variant);
  for (const color of ['white', 'black'] as const) {
    let id = 0;
    for (const [point, count] of config.initialPlacement[color]) {
      if (!Number.isInteger(point) || point < 1 || point > 24 || count < 1) throw new Error('Invalid variant placement');
      for (let i = 0; i < count; i++) stacks[point - 1].push(`${color === 'white' ? 'w' : 'b'}${id++}`);
    }
    if (id !== config.piecesCount) throw new Error('Variant piecesCount does not match initialPlacement');
  }
  return { stacks, off, bar };
}

export function cloneBoard(b: BoardState): BoardState {
  return {
    stacks: b.stacks.map((s) => s.slice()),
    off: { white: b.off.white.slice(), black: b.off.black.slice() },
    bar: { white: b.bar.white.slice(), black: b.bar.black.slice() },
  };
}

export function boardHash(b: BoardState): string {
  let h = '';
  for (let i = 0; i < 24; i++) {
    const s = b.stacks[i];
    h += s.length ? (colorOf(s[0]) === 'white' ? s.length : -s.length) : 0;
    h += ',';
  }
  return h + b.off.white.length + ':' + b.off.black.length + '|' + b.bar.white.length + ':' + b.bar.black.length;
}

export function applyMoveToBoard(board: BoardState, move: Move, color?: Color): BoardState {
  const nb = cloneBoard(board);
  let id: CheckerId | undefined;
  if (move.from === 'bar') {
    const c = color ?? (nb.bar.white.length ? 'white' : 'black');
    id = nb.bar[c].pop();
  } else {
    id = nb.stacks[move.from].pop();
  }
  if (!id) return nb;
  if (move.to === 'off') {
    nb.off[colorOf(id)].push(id);
  } else {
    // short nardy: landing on a single opposing checker sends it to the bar
    const target = nb.stacks[move.to];
    if (target.length === 1 && colorOf(target[0]) !== colorOf(id)) {
      const hit = target.pop()!;
      nb.bar[colorOf(hit)].push(hit);
    }
    target.push(id);
  }
  return nb;
}

/** Pip count: sum of distances to bear off for all checkers of color */
export function pipCount(board: BoardState, c: Color, variant: Variant = 'long'): number {
  let p = board.bar[c].length * 25;
  for (let i = 0; i < 24; i++) {
    if (ownerAt(board, i) !== c) continue;
    p += (variantConfig(variant).movement === 'long' ? 24 - toRel(i, c) : c === 'white' ? i + 1 : 24 - i) * countAt(board, i);
  }
  return p;
}

export function allInHome(board: BoardState, c: Color, variant: Variant = 'long'): boolean {
  if (board.bar[c].length > 0) return false;
  for (let i = 0; i < 24; i++) {
    if (ownerAt(board, i) !== c) continue;
    if (variantConfig(variant).movement === 'long') {
      if (toRel(i, c) < 18) return false;
    } else if (c === 'white' ? i > 5 : i < 18) return false;
  }
  return true;
}

/** Single (1), mars (2), or cox (3). Short and sprint share the same rules. */
export function winTypeFor(board: BoardState, winner: Color, variant: Variant): WinType {
  const loser = opponent(winner);
  if (board.off[loser].length > 0) return 'oin';
  if (variantConfig(variant).movement === 'long') return 'mars';
  if (board.bar[loser].length > 0) return 'cox';
  const [first, last] = winner === 'white' ? [0, 5] : [18, 23];
  for (let point = first; point <= last; point++) {
    if (ownerAt(board, point) === loser) return 'cox';
  }
  return 'mars';
}

export const winPoints = (kind: WinType): number => (kind === 'cox' ? 3 : kind === 'mars' ? 2 : 1);

/**
 * Rule of six: a player may not build a block of 6+ consecutive points
 * unless at least one opponent checker is ahead of that block.
 */
export function violatesPrimeRule(board: BoardState, c: Color): boolean {
  const opp = opponent(c);
  // iterate in opponent-relative coordinates (opponent path is linear 0..23)
  let run = 0;
  for (let rel = 0; rel < 24; rel++) {
    const abs = toAbs(rel, opp);
    if (ownerAt(board, abs) === c) {
      run++;
      if (run >= 6) {
        // need an opponent checker with rel > current rel (or already borne off)
        if (board.off[opp].length > 0) continue;
        let ahead = false;
        for (let r2 = rel + 1; r2 < 24; r2++) {
          if (ownerAt(board, toAbs(r2, opp)) === opp) {
            ahead = true;
            break;
          }
        }
        if (!ahead) return true;
      }
    } else run = 0;
  }
  return false;
}

export function headLimit(dice: [number, number] | null, isFirstTurn: boolean): number {
  if (!isFirstTurn || !dice) return 1;
  const [a, b] = dice;
  if (a === b && (a === 6 || a === 4 || a === 3)) return 2;
  return 1;
}

interface TurnCtx {
  color: Color;
  headLimit: number;
  variant: Variant;
}

/** Legal single-step moves for one die value (long nardy). */
function movesForDieLong(board: BoardState, die: number, headMoves: number, ctx: TurnCtx): Move[] {
  const { color } = ctx;
  const res: Move[] = [];
  const bearing = allInHome(board, color, 'long');
  for (let abs = 0; abs < 24; abs++) {
    if (ownerAt(board, abs) !== color) continue;
    if (abs === HEAD[color] && headMoves >= ctx.headLimit) continue;
    const rel = toRel(abs, color);
    const target = rel + die;
    let move: Move | null = null;
    if (target <= 23) {
      const tAbs = toAbs(target, color);
      const o = ownerAt(board, tAbs);
      if (o === null || o === color) move = { from: abs, to: tAbs, die };
    } else if (bearing) {
      if (target === 24) move = { from: abs, to: 'off', die };
      else {
        // higher die allowed only if no checkers on lower home points
        let lower = false;
        for (let r = 18; r < rel; r++) {
          if (ownerAt(board, toAbs(r, color)) === color) {
            lower = true;
            break;
          }
        }
        if (!lower) move = { from: abs, to: 'off', die };
      }
    }
    if (move) {
      const nb = applyMoveToBoard(board, move, color);
      if (!violatesPrimeRule(nb, color)) res.push(move);
    }
  }
  return res;
}

/** Legal single-step moves for one die value (short nardy, with hitting & bar). */
function movesForDieShort(board: BoardState, die: number, ctx: TurnCtx): Move[] {
  const { color } = ctx;
  const res: Move[] = [];
  const canLand = (abs: number) => {
    const o = ownerAt(board, abs);
    return o === null || o === color || countAt(board, abs) === 1; // blot can be hit
  };

  // checkers on the bar must enter first
  if (board.bar[color].length > 0) {
    const target = color === 'white' ? 24 - die : die - 1;
    if (canLand(target)) res.push({ from: 'bar', to: target, die });
    return res;
  }

  const bearing = allInHome(board, color, 'short');
  for (let abs = 0; abs < 24; abs++) {
    if (ownerAt(board, abs) !== color) continue;
    const target = color === 'white' ? abs - die : abs + die;
    if (target >= 0 && target <= 23) {
      if (canLand(target)) res.push({ from: abs, to: target, die });
    } else if (bearing) {
      const need = color === 'white' ? abs + 1 : 24 - abs;
      if (die === need) {
        res.push({ from: abs, to: 'off', die });
      } else if (die > need) {
        // higher die bears off only from the highest occupied home point
        let higher = false;
        if (color === 'white') {
          for (let a = abs + 1; a <= 5; a++) if (ownerAt(board, a) === color) higher = true;
        } else {
          for (let a = 18; a < abs; a++) if (ownerAt(board, a) === color) higher = true;
        }
        if (!higher) res.push({ from: abs, to: 'off', die });
      }
    }
  }
  return res;
}

/** Legal single-step moves for one die value. */
export function movesForDie(board: BoardState, die: number, headMoves: number, ctx: TurnCtx): Move[] {
  return variantConfig(ctx.variant).movement === 'short' ? movesForDieShort(board, die, ctx) : movesForDieLong(board, die, headMoves, ctx);
}

export interface TurnAnalysis {
  maxUsed: number;
  /** All legal first moves respecting "must play max dice / larger die" */
  firstMoves: Move[];
  /** Optimal routes, preserving the first two move choices for dice hints. */
  sequences: Move[][];
  /** Distinct final outcomes (for AI) */
  finals: { board: BoardState; moves: Move[] }[];
}

export interface CheckerMoveOption {
  to: number | 'off';
  kind: 'die' | 'sum';
  moves: Move[];
}

/**
 * Analyze legal turns. Position memoization is safe for max-depth/final-board
 * search, but UI hints separately enumerate both legal first-two-die orders.
 */
export function analyzeTurn(
  board: BoardState,
  remaining: number[],
  headMoves: number,
  ctx: TurnCtx,
  collectFinals = false,
): TurnAnalysis {
  const seqs: { moves: Move[]; board: BoardState }[] = [];
  const visited = new Set<string>();

  const dfs = (b: BoardState, rem: number[], hm: number, path: Move[]) => {
    const key = boardHash(b) + '|' + rem.slice().sort().join('') + '|' + hm;
    if (visited.has(key)) return;
    visited.add(key);
    let extended = false;
    const tried = new Set<number>();
    for (let i = 0; i < rem.length; i++) {
      const d = rem[i];
      if (tried.has(d)) continue;
      tried.add(d);
      const moves = movesForDie(b, d, hm, ctx);
      for (const m of moves) {
        extended = true;
        const nb = applyMoveToBoard(b, m, ctx.color);
        const nrem = rem.slice();
        nrem.splice(i, 1);
        dfs(nb, nrem, hm + (m.from === HEAD[ctx.color] ? 1 : 0), [...path, m]);
      }
    }
    if (!extended) seqs.push({ moves: path, board: b });
  };
  if (collectFinals) dfs(board, remaining, headMoves, []);

  const maxCache = new Map<string, number>();
  const maxFuture = (b: BoardState, rem: number[], hm: number): number => {
    if (rem.length === 0) return 0;
    const key = boardHash(b) + '|' + rem.slice().sort().join('') + '|' + hm;
    const cached = maxCache.get(key);
    if (cached !== undefined) return cached;

    let best = 0;
    const tried = new Set<number>();
    for (let i = 0; i < rem.length; i++) {
      const die = rem[i];
      if (tried.has(die)) continue;
      tried.add(die);
      for (const move of movesForDie(b, die, hm, ctx)) {
        const nextRemaining = rem.slice();
        nextRemaining.splice(i, 1);
        const nextBoard = applyMoveToBoard(b, move, ctx.color);
        best = Math.max(best, 1 + maxFuture(nextBoard, nextRemaining, hm + (move.from === HEAD[ctx.color] ? 1 : 0)));
      }
    }
    maxCache.set(key, best);
    return best;
  };

  const maxUsed = maxFuture(board, remaining, headMoves);
  let valid = collectFinals ? seqs.filter((s) => s.moves.length === maxUsed) : [];

  if (maxUsed === 1 && remaining.length === 2 && remaining[0] !== remaining[1]) {
    const larger = Math.max(remaining[0], remaining[1]);
    const withLarger = valid.filter((s) => s.moves[0].die === larger);
    if (withLarger.length) valid = withLarger;
  }

  // Re-enumerate the first two steps using the cached max-depth evaluator.
  // This keeps both die orders when one checker can use both dice in sequence.
  const sequences: Move[][] = [];
  const firstMap = new Map<string, Move>();
  const firstTried = new Set<number>();
  for (let i = 0; i < remaining.length; i++) {
    const die = remaining[i];
    if (firstTried.has(die)) continue;
    firstTried.add(die);
    for (const first of movesForDie(board, die, headMoves, ctx)) {
      const afterFirst = applyMoveToBoard(board, first, ctx.color);
      const afterFirstHead = headMoves + (first.from === HEAD[ctx.color] ? 1 : 0);
      const remainingAfterFirst = remaining.slice();
      remainingAfterFirst.splice(i, 1);
      if (1 + maxFuture(afterFirst, remainingAfterFirst, afterFirstHead) !== maxUsed) continue;

      sequences.push([first]);
      firstMap.set(`${first.from}-${first.to}-${first.die}`, first);

      if (maxUsed < 2) continue;
      const secondTried = new Set<number>();
      for (let j = 0; j < remainingAfterFirst.length; j++) {
        const secondDie = remainingAfterFirst[j];
        if (secondTried.has(secondDie)) continue;
        secondTried.add(secondDie);
        for (const second of movesForDie(afterFirst, secondDie, afterFirstHead, ctx)) {
          const afterSecond = applyMoveToBoard(afterFirst, second, ctx.color);
          const afterSecondHead = afterFirstHead + (second.from === HEAD[ctx.color] ? 1 : 0);
          const remainingAfterSecond = remainingAfterFirst.slice();
          remainingAfterSecond.splice(j, 1);
          if (2 + maxFuture(afterSecond, remainingAfterSecond, afterSecondHead) !== maxUsed) continue;
          sequences.push([first, second]);
        }
      }
    }
  }

  if (maxUsed === 1 && remaining.length === 2 && remaining[0] !== remaining[1]) {
    const larger = Math.max(remaining[0], remaining[1]);
    const hasLarger = sequences.some((sequence) => sequence[0]?.die === larger);
    if (hasLarger) {
      for (const [key, move] of firstMap) if (move.die !== larger) firstMap.delete(key);
      for (let i = sequences.length - 1; i >= 0; i--) if (sequences[i][0]?.die !== larger) sequences.splice(i, 1);
    }
  }

  const finals: TurnAnalysis['finals'] = [];
  if (collectFinals) {
    const seen = new Set<string>();
    for (const s of valid) {
      const h = boardHash(s.board);
      if (!seen.has(h)) {
        seen.add(h);
        finals.push({ board: s.board, moves: s.moves });
      }
    }
  }
  return { maxUsed, firstMoves: Array.from(firstMap.values()), sequences, finals };
}

/**
 * Destinations for a selected checker across every optimal route. A sum option
 * is offered only when that same checker can legally use both next dice in
 * sequence, without violating any turn rules.
 */
export function moveOptionsForChecker(analysis: TurnAnalysis, from: number | 'bar'): CheckerMoveOption[] {
  const options = new Map<string, CheckerMoveOption>();
  for (const sequence of analysis.sequences) {
    const first = sequence[0];
    if (!first || first.from !== from) continue;

    const singleKey = `die:${first.to}:${first.die}`;
    options.set(singleKey, { to: first.to, kind: 'die', moves: [first] });

    const second = sequence[1];
    if (second && first.to !== 'off' && second.from === first.to) {
      const sumKey = `sum:${second.to}:${first.die}+${second.die}`;
      options.set(sumKey, { to: second.to, kind: 'sum', moves: [first, second] });
    }
  }
  return Array.from(options.values()).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'die' ? -1 : 1;
    return a.moves[0].die - b.moves[0].die;
  });
}

export function turnCtx(state: GameState): TurnCtx {
  return {
    color: state.turn,
    headLimit: variantConfig(state.variant).movement === 'long' ? headLimit(state.dice, state.turnsPlayed[state.turn] === 0) : Number.MAX_SAFE_INTEGER,
    variant: state.variant,
  };
}

export function legalMoves(state: GameState): Move[] {
  if (state.phase !== 'moving' || state.remaining.length === 0) return [];
  return analyzeTurn(state.board, state.remaining, state.headMoves, turnCtx(state)).firstMoves;
}

// ---------------------------------------------------------------- reducer

export function createGame(variant: Variant = 'long'): GameState {
  return {
    variant,
    board: createBoard(variant),
    turn: 'white',
    phase: 'opening',
    dice: null,
    remaining: [],
    headMoves: 0,
    turnsPlayed: { white: 0, black: 0 },
    opening: { white: null, black: null },
    turnStartBoard: null,
    turnMoves: [],
    winner: null,
    winType: null,
    history: [],
  };
}

export function rollDie(): number {
  return 1 + Math.floor(Math.random() * 6);
}

const isDie = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6;

/** Compact fingerprint of everything that matters for replication (history excluded). */
export function stateHash(s: GameState): string {
  return [
    s.variant,
    boardHash(s.board),
    s.turn,
    s.phase,
    s.dice ? s.dice.join('') : '-',
    s.remaining.join(''),
    s.headMoves,
    `${s.opening.white ?? '-'}${s.opening.black ?? '-'}`,
    s.winner ?? '-',
    s.winType ?? '-',
  ].join('|');
}

export function reduce(state: GameState, action: GameAction): GameState {
  const next = reduceInner(state, action);
  if (next === state) return state;
  return { ...next, history: [...state.history, action] };
}

function finishTurn(s: GameState): GameState {
  return {
    ...s,
    turn: opponent(s.turn),
    phase: 'rolling',
    dice: null,
    remaining: [],
    headMoves: 0,
    turnsPlayed: { ...s.turnsPlayed, [s.turn]: s.turnsPlayed[s.turn] + 1 },
    turnStartBoard: null,
    turnMoves: [],
  };
}

function reduceInner(s: GameState, a: GameAction): GameState {
  switch (a.type) {
    case 'OPENING_ROLL': {
      // each side rolls once per round; values must be real die faces (network input)
      if (s.phase !== 'opening' || s.opening[a.color] !== null || !isDie(a.value)) return s;
      const opening = { ...s.opening, [a.color]: a.value };
      if (opening.white !== null && opening.black !== null) {
        if (opening.white === opening.black) {
          return { ...s, opening: { white: null, black: null } };
        }
        const starter: Color = opening.white > opening.black ? 'white' : 'black';
        return { ...s, opening, turn: starter, phase: 'rolling' };
      }
      return { ...s, opening };
    }
    case 'ROLL': {
      if (s.phase !== 'rolling' || !Array.isArray(a.dice) || !isDie(a.dice[0]) || !isDie(a.dice[1])) return s;
      const [d1, d2] = a.dice;
      const remaining = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
      return {
        ...s,
        phase: 'moving',
        dice: a.dice,
        remaining,
        headMoves: 0,
        turnStartBoard: s.board,
        turnMoves: [],
      };
    }
    case 'MOVE': {
      if (s.phase !== 'moving') return s;
      const m = a.move;
      const legal = legalMoves(s).some((x) => x.from === m.from && x.to === m.to && x.die === m.die);
      if (!legal) return s;
      const board = applyMoveToBoard(s.board, m, s.turn);
      const idx = s.remaining.indexOf(m.die);
      const remaining = s.remaining.slice();
      remaining.splice(idx, 1);
      const headMoves = s.headMoves + (m.from === HEAD[s.turn] ? 1 : 0);
      const ns: GameState = { ...s, board, remaining, headMoves, turnMoves: [...s.turnMoves, m] };
      if (board.off[s.turn].length === variantConfig(s.variant).piecesCount) {
        return {
          ...ns,
          phase: 'finished',
          winner: s.turn,
          winType: winTypeFor(board, s.turn, s.variant),
          remaining: [],
        };
      }
      return ns;
    }
    case 'UNDO_TURN': {
      if (s.phase !== 'moving' || !s.turnStartBoard || !s.dice) return s;
      const [d1, d2] = s.dice;
      return {
        ...s,
        board: s.turnStartBoard,
        remaining: d1 === d2 ? [d1, d1, d1, d1] : [d1, d2],
        headMoves: 0,
        turnMoves: [],
      };
    }
    case 'END_TURN': {
      if (s.phase !== 'moving' || legalMoves(s).length > 0) return s;
      return finishTurn(s);
    }
    case 'RESIGN': {
      if (s.phase === 'finished') return s;
      return { ...s, phase: 'finished', winner: opponent(a.color), winType: 'oin', remaining: [] };
    }
  }
  return s;
}
