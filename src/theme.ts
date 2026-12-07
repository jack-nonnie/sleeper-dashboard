import type { Source } from './data/model';

/** Validated dark-surface categorical palette, in fixed slot order (never cycled). */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

export const SURFACE = '#191919';
export const TEXT = '#efefef';
export const TEXT_2 = '#9c9c9c';
export const GRID = '#2d2d2d';
export const MUTED = '#4a4a4a';

/** One color per acquisition source; slots follow the palette order. */
export const SOURCE_COLOR: Record<Source, string> = {
  draft: SERIES[0],
  initial_draft: SERIES[0],
  rookie_draft: SERIES[5],
  waiver: SERIES[1],
  free_agent: SERIES[2],
  trade: SERIES[3],
  keeper: SERIES[4],
  commissioner: SERIES[6],
  carried: MUTED,
};

export const POS_COLOR: Record<string, string> = {
  QB: SERIES[0], RB: SERIES[1], WR: SERIES[2], TE: SERIES[3], K: SERIES[4], DEF: SERIES[6],
  DL: SERIES[5], LB: SERIES[7], DB: MUTED,
};

/** Sequential blue ramp, light -> dark steps used on the dark surface (dim -> bright). */
export const SEQ = ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'];
/** Diverging blue <-> red with a gray midpoint. */
export const DIV = ['#eb6263', '#a94a4b', '#5b3f40', '#383838', '#3a4a60', '#2f6bb0', '#338ced'];

/** Bad -> good, red to green through a neutral gray midpoint (the numbers are always printed too). */
export const RED_GREEN = ['#eb6263', '#a94a4b', '#5b3f40', '#383838', '#3b5a3f', '#1f7a30', '#0aac23'];

export const GOOD = '#0aac23';
export const BAD = '#eb6263';
