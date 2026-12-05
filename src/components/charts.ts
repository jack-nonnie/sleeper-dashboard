import { axis } from './Chart';
import { GRID, SEQ, SURFACE, TEXT, TEXT_2 } from '../theme';

/** [x index, y index, value (null = no data), optional cell text] */
export type Cell = [number, number, number | null, string?];

/**
 * Heatmap with category axes. Gaps use a 2px surface-colored border.
 * The color scale reads dimension 2 (the value) explicitly: cells may carry a text label in slot 3.
 */
export function heatmap(opts: {
  xs: string[]; ys: string[]; cells: Cell[]; min: number; max: number; colors?: string[];
  label?: (v: number, c: Cell) => string; tip?: (c: Cell, x: string, y: string) => string; xLabelRotate?: number;
  showLabels?: boolean;
  /** Which normalized values (0..1 along the ramp) need dark label text. Default: the bright end of SEQ. */
  darkText?: (t: number) => boolean;
  /** Outline some cells (e.g. the diagonal). */
  outline?: (c: Cell) => boolean;
}) {
  const showLabels = opts.showLabels ?? true;
  const dark = opts.darkText ?? (opts.colors ? () => false : (t: number) => t > 0.62);
  const span = opts.max - opts.min || 1;
  return {
    grid: { left: 8, right: 16, top: 8, bottom: 56, containLabel: true },
    xAxis: { type: 'category' as const, data: opts.xs, position: 'top' as const, splitArea: { show: false },
      ...axis({ axisLabel: { color: TEXT_2, fontSize: 10, interval: 0, rotate: opts.xLabelRotate ?? 0 }, splitLine: { show: false } }) },
    yAxis: { type: 'category' as const, data: opts.ys, inverse: true, ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
    visualMap: {
      type: 'continuous' as const, dimension: 2, min: opts.min, max: opts.max, calculable: false, orient: 'horizontal' as const,
      left: 'center', bottom: 4, itemWidth: 12, itemHeight: 160, textStyle: { color: TEXT_2 },
      inRange: { color: opts.colors ?? SEQ }, outOfRange: { color: GRID },
    },
    tooltip: {
      formatter: (p: unknown) => {
        const c = (p as { value: Cell }).value;
        return opts.tip ? opts.tip(c, opts.xs[c[0]], opts.ys[c[1]]) : `${opts.ys[c[1]]} · ${opts.xs[c[0]]}<br/><b>${c[2]}</b>`;
      },
    },
    series: [{
      type: 'heatmap' as const,
      data: opts.cells.map((c) => {
        const t = c[2] == null ? 0 : (c[2] - opts.min) / span;
        return {
          value: c,
          ...(c[2] == null ? { itemStyle: { color: GRID } } : {}),
          ...(opts.outline?.(c) ? { itemStyle: { borderColor: TEXT, borderWidth: 2, borderRadius: 3 } } : {}),
          label: { color: dark(t) ? '#0b0b0b' : '#ffffff' },
        };
      }),
      itemStyle: { borderColor: SURFACE, borderWidth: 2, borderRadius: 3 },
      label: {
        show: showLabels, fontSize: 10,
        formatter: (p: unknown) => { const c = (p as { value: Cell }).value; return c[2] == null ? '' : c[3] ?? (opts.label ? opts.label(c[2], c) : String(c[2])); },
      },
      emphasis: { itemStyle: { borderColor: TEXT, borderWidth: 1 } },
    }],
  };
}
