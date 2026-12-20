import { describe, expect, test } from 'bun:test';
import { buildChartGeometry, summarizeStats } from './statsUtils';

describe('statsUtils', () => {
  test('summarizes total, today, and yesterday counts sorted by day', () => {
    const summary = summarizeStats(1250, [
      { day: '2026-12-18', count: 40 },
      { day: '2026-12-20', count: 95 },
      { day: '2026-12-19', count: 60 },
    ]);
    expect(summary).toEqual({ total: 1250, today: 95, yesterday: 60 });
  });

  test('builds valid SVG polyline and area path geometry', () => {
    const geom = buildChartGeometry([
      { day: '2026-12-18', count: 10 },
      { day: '2026-12-19', count: 50 },
      { day: '2026-12-20', count: 25 },
    ]);
    expect(geom.points.length).toBe(3);
    expect(geom.maxCount).toBe(50);
    expect(geom.polyline.split(' ').length).toBe(3);
    expect(geom.areaPath.startsWith('M ')).toBe(true);
    expect(geom.areaPath.endsWith(' Z')).toBe(true);
  });

  test('handles empty daily stats cleanly', () => {
    const geom = buildChartGeometry([]);
    expect(geom).toEqual({ points: [], polyline: '', areaPath: '', maxCount: 0 });
  });
});

test('daily chart uses four integer intervals even for a single visit', () => {
  for (const count of [1, 13, 743, 21375]) {
    const { maxCount } = buildChartGeometry([{ day: '2026-01-01', count }], 800, 200, 0, true);
    expect(maxCount).toBeGreaterThanOrEqual(count);
    expect(maxCount % 4).toBe(0);
  }
});
