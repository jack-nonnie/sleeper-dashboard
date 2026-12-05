import * as echarts from 'echarts/core';
import { BarChart, BoxplotChart, HeatmapChart, LineChart, RadarChart, ScatterChart } from 'echarts/charts';
import { AriaComponent, GridComponent, LegendComponent, MarkLineComponent, RadarComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';
import { GRID, SURFACE, TEXT, TEXT_2 } from '../theme';

echarts.use([
  BarChart, BoxplotChart, HeatmapChart, LineChart, RadarChart, ScatterChart,
  AriaComponent, GridComponent, LegendComponent, MarkLineComponent, RadarComponent, TooltipComponent, VisualMapComponent,
  LabelLayout, CanvasRenderer,
]);

type Option = echarts.EChartsCoreOption;

const base = {
  backgroundColor: 'transparent',
  textStyle: { color: TEXT_2, fontFamily: 'inherit' },
  animationDuration: 300,
  grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
  tooltip: {
    backgroundColor: SURFACE,
    borderColor: GRID,
    textStyle: { color: TEXT, fontSize: 12 },
    extraCssText: 'box-shadow:0 4px 16px rgba(0,0,0,.5);',
  },
  legend: { textStyle: { color: TEXT_2 }, top: 0, itemWidth: 12, itemHeight: 12, icon: 'roundRect' },
  aria: { enabled: true },
};

/** Standard axis styling: recessive grid, secondary-ink labels. */
export const axis = (extra: Record<string, unknown> = {}) => ({
  axisLine: { lineStyle: { color: GRID } },
  axisTick: { show: false },
  axisLabel: { color: TEXT_2 },
  splitLine: { lineStyle: { color: GRID, opacity: 0.6 } },
  nameTextStyle: { color: TEXT_2 },
  ...extra,
});

function merge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const cur = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)
      ? merge(cur as Record<string, unknown>, v as Record<string, unknown>)
      : v;
  }
  return out;
}

export function Chart({ option, height = 320, className = '' }: { option: Option; height?: number; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: 'canvas' });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(merge(base as unknown as Record<string, unknown>, option as Record<string, unknown>) as Option, true);
  }, [option]);

  return <div ref={el} className={className} style={{ height, width: '100%' }} />;
}
