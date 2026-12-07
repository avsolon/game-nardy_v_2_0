/**
 * Shared domain types for Long, Short and Sprint Nardy.
 *
 * Board coordinates are ABSOLUTE indices 0..23.
 *  - White starts on point 1 (abs 11, bottom-left) and moves counter-clockwise.
 *  - Black starts on point 13 (abs 23, top-right) and moves counter-clockwise.
 * Long-nardy helpers convert absolute to player-relative coordinates (0..23).
 * Short and Sprint use the same 1..24 point numbering and opposite directions.
 *
 * Every state transition is a serializable `GameAction`, so the same reducer
 * can run on both peers of a future network match (lock‑step replication).
 */

export type Color = 'white' | 'black';
export type CheckerId = string; // "w0".."w14" | "b0".."b14"

export interface BoardState {
  /** 24 stacks of checker ids, bottom -> top */
  stacks: CheckerId[][];
  off: Record<Color, CheckerId[]>;
  /** Checkers on the bar (Short/Sprint only; always empty in Long Nardy). */
  bar: Record<Color, CheckerId[]>;
}

export type Variant = 'long' | 'short' | 'sprint';

export interface Move {
  from: number | 'bar'; // absolute point, or the bar (short nardy entry)
  to: number | 'off';
  die: number;
}

export type Phase =
  | 'opening' // both players roll one die to decide who starts
  | 'rolling' // current player must roll
  | 'moving' // current player must move
  | 'finished';

export type WinType = 'oin' | 'mars' | 'cox';

export interface GameState {
  variant: Variant;
  board: BoardState;
  turn: Color;
  phase: Phase;
  dice: [number, number] | null;
  remaining: number[];
  headMoves: number;
  turnsPlayed: Record<Color, number>;
  opening: Record<Color, number | null>;
  turnStartBoard: BoardState | null;
  turnMoves: Move[];
  winner: Color | null;
  winType: WinType | null;
  history: GameAction[];
}

export type GameAction =
  | { type: 'OPENING_ROLL'; color: Color; value: number }
  | { type: 'ROLL'; dice: [number, number] }
  | { type: 'MOVE'; move: Move }
  | { type: 'UNDO_TURN' }
  | { type: 'END_TURN' }
  | { type: 'RESIGN'; color: Color };

export type Difficulty = 'easy' | 'normal' | 'hard';
export type GameMode = 'ai' | 'hotseat' | 'online';
