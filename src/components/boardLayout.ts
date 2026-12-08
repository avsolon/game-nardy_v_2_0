import type { BoardState, Color, Variant } from '../game/types';

/** Landscape geometry; portrait is the same drawing rotated by 90°. */
export const BW = 1360;
export const BH = 800;
export const FRAME = 36;
export const TRAY_W = 70;
export const X0 = FRAME + TRAY_W + 14; // field left
export const X1 = BW - X0; // field right
export const Y0 = FRAME;
export const Y1 = BH - FRAME;
export const BAR = 60;
export const PW = (X1 - X0 - BAR) / 12; // point width
export const PH = 310; // point height
export const R = 40; // checker radius
export const MAX_STACK_LEN = (Y1 - Y0) / 2 - 18;

export interface PointGeo {
  abs: number;
  x: number; // center x
  side: 'top' | 'bottom';
  baseY: number; // y of the edge the triangle sits on
  tipY: number;
}

export function pointGeo(abs: number): PointGeo {
  const side: 'top' | 'bottom' = abs < 12 ? 'bottom' : 'top';
  const s = abs < 12 ? 11 - abs : abs - 12; // slot from the left, 0..11
  const x = X0 + s * PW + (s >= 6 ? BAR : 0) + PW / 2;
  return side === 'bottom'
    ? { abs, x, side, baseY: Y1, tipY: Y1 - PH }
    : { abs, x, side, baseY: Y0, tipY: Y0 + PH };
}

export function stackStep(count: number) {
  if (count <= 1) return R * 2;
  return Math.min(R * 1.9, (MAX_STACK_LEN - R * 2) / (count - 1) + 0);
}

/** Center of checker #index (0 = bottom) in a stack of `count` on point abs */
export function checkerPos(abs: number, index: number, count: number): { x: number; y: number } {
  const g = pointGeo(abs);
  const step = stackStep(count);
  const y = g.side === 'bottom' ? g.baseY - R - index * step : g.baseY + R + index * step;
  return { x: g.x, y };
}

/** Off-trays sit beside each player's home quarter (variant-aware). */
export function trayRect(color: Color, variant: Variant = 'long') {
  const h = (Y1 - Y0) / 2 - 10;
  if (variant !== 'long') {
    // white home = bottom-right (points 1-6), black home = top-right (points 19-24)
    if (color === 'white') return { x: BW - FRAME - TRAY_W, y: Y1 - h, w: TRAY_W, h };
    return { x: BW - FRAME - TRAY_W, y: Y0, w: TRAY_W, h };
  }
  if (color === 'white') return { x: BW - FRAME - TRAY_W, y: Y1 - h, w: TRAY_W, h };
  return { x: FRAME, y: Y0, w: TRAY_W, h };
}

export function offPos(color: Color, index: number, variant: Variant = 'long'): { x: number; y: number } {
  const t = trayRect(color, variant);
  const thickness = 14;
  const x = t.x + t.w / 2;
  if (color === 'white') return { x, y: t.y + 10 + index * thickness + thickness / 2 };
  return { x, y: t.y + t.h - 10 - index * thickness - thickness / 2 };
}

export function positionOfTop(board: BoardState, abs: number) {
  const n = board.stacks[abs].length;
  return checkerPos(abs, Math.max(0, n - 1), n);
}

/** Position of checker #index on the bar (short nardy). White stacks upward from the centre, black downward. */
export function barPos(color: Color, index: number, count: number): { x: number; y: number } {
  const cx = X0 + 6 * PW + BAR / 2;
  const cy = (Y0 + Y1) / 2;
  const halfHeight = (Y1 - Y0) / 2;
  const span = halfHeight - 2 * (R + 8);
  const step = count <= 1 ? 0 : Math.min(R * 1.8, span / (count - 1));
  const center = cy + (color === 'white' ? -halfHeight / 2 : halfHeight / 2);
  const offset = (index - (count - 1) / 2) * step;
  return { x: cx, y: center + (color === 'white' ? -offset : offset) };
}

/** Convert landscape coordinates to the rendered (possibly rotated) percentage position */
export function toScreenPct(x: number, y: number, portrait: boolean) {
  if (!portrait) return { left: (x / BW) * 100, top: (y / BH) * 100 };
  // portrait: (x, y) -> (BH - y, x) in a BH x BW viewBox
  return { left: ((BH - y) / BH) * 100, top: (x / BW) * 100 };
}
