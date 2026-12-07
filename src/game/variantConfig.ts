import type { Color, Variant } from './types';

export interface VariantConfig {
  piecesCount: number;
  movement: 'long' | 'short';
  /** Point numbers are the short-nardy notation: absolute index + 1. */
  initialPlacement: Record<Color, ReadonlyArray<readonly [point: number, count: number]>>;
}

export const VARIANTS: Record<Variant, VariantConfig> = {
  long: {
    piecesCount: 15,
    movement: 'long',
    // The long-nardy heads remain where they were in the existing layout.
    initialPlacement: { white: [[12, 15]], black: [[24, 15]] },
  },
  short: {
    piecesCount: 15,
    movement: 'short',
    initialPlacement: {
      white: [[24, 2], [13, 5], [8, 3], [6, 5]],
      black: [[1, 2], [12, 5], [17, 3], [19, 5]],
    },
  },
  sprint: {
    piecesCount: 3,
    movement: 'short',
    // Mirrored opposing home boards: White 24/23/22, Black 1/2/3.
    initialPlacement: {
      white: [[24, 1], [23, 1], [22, 1]],
      black: [[1, 1], [2, 1], [3, 1]],
    },
  },
};

export const variantConfig = (variant: Variant): VariantConfig => VARIANTS[variant];