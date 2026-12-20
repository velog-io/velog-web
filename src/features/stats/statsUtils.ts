import type { DailyStat } from '@/lib/graphql/types';

export type StatsSummary = {
  total: number;
  today: number;
  yesterday: number;
};

export function summarizeStats(total: number, countByDay: DailyStat[]): StatsSummary {
  const sorted = [...countByDay].sort((a, b) => a.day.localeCompare(b.day));
  const today = sorted.length > 0 ? sorted[sorted.length - 1].count : 0;
  const yesterday = sorted.length > 1 ? sorted[sorted.length - 2].count : 0;
  return { total, today, yesterday };
}

export type ChartPoint = {
  x: number;
  y: number;
  day: string;
  count: number;
};

export function buildChartGeometry(
  data: DailyStat[],
  width = 700,
  height = 240,
  padding = 24,
  scaleToTicks = false,
): { points: ChartPoint[]; polyline: string; areaPath: string; maxCount: number } {
  const sorted = [...data].sort((a, b) => a.day.localeCompare(b.day));
  if (sorted.length === 0) {
    return { points: [], polyline: '', areaPath: '', maxCount: 0 };
  }

  const peak = Math.max(1, ...sorted.map((d) => d.count));
  const step = Math.max(1, 10 ** Math.floor(Math.log10(peak / 4)));
  const maxCount = scaleToTicks ? Math.ceil(peak / (4 * step)) * 4 * step : peak;
  const usableW = width - padding * 2;
  const usableH = height - padding * 2;

  const points: ChartPoint[] = sorted.map((d, idx) => {
    const x =
      sorted.length === 1
        ? padding + usableW / 2
        : padding + (idx / (sorted.length - 1)) * usableW;
    const y = padding + usableH - (d.count / maxCount) * usableH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), day: d.day, count: d.count };
  });

  const polyline = points.map((p) => p.x + ',' + p.y).join(' ');
  const baselineY = height - padding;
  const areaPath =
    'M ' +
    points[0].x +
    ' ' +
    baselineY +
    ' ' +
    points.map((p) => 'L ' + p.x + ' ' + p.y).join(' ') +
    ' L ' +
    points[points.length - 1].x +
    ' ' +
    baselineY +
    ' Z';

  return { points, polyline, areaPath, maxCount };
}
