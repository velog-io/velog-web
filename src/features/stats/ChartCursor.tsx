import { useState, type PointerEvent } from 'react';
import styles from './PostStatsView.module.css';

type Series = { label: string; values: number[]; color: string };
const format = new Intl.NumberFormat('ko-KR').format;

export function ChartCursor({ dates, series, max, label }: {
  dates: string[]; series: Series[]; max: number; label: string;
}) {
  const [cursor, setCursor] = useState<{ index: number; y?: number } | null>(null);
  const last = dates.length - 1;
  const index = cursor?.index ?? last;
  const x = 100 * index / last;
  const rows = series.map(line => ({
    ...line, count: format(line.values[index]), y: 100 * (1 - line.values[index] / max),
  }));
  const y = rows.length === 1 ? rows[0].y : cursor?.y ?? 50;
  const move = (event: PointerEvent<HTMLInputElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const position = Math.round(last * (event.clientX - rect.left) / rect.width);
    setCursor({ index: Math.max(0, Math.min(last, position)), y: 100 * (event.clientY - rect.top) / rect.height });
  };
  const height = 42 + rows.length * 22;
  const width = rows.length === 1 ? 136 : 226;
  return (
    <>
      {cursor && <>
        <div className={styles.marker} style={{ left: x + '%' }}>
          {rows.map(row => <i key={row.label} style={{ top: row.y + '%', background: row.color }} />)}
        </div>
        <div className={styles.tooltip} role="tooltip" style={{
          width, top: `clamp(0px, calc(${y}% - ${height / 2}px), 100% - ${height}px)`,
          left: `clamp(0px, calc(${x}% + ${x > 50 ? -width - 12 : 12}px), 100% - ${width}px)`,
        }}>
          <time>{dates[index]}</time>
          {rows.map(row => <div key={row.label}>
            <i style={{ background: row.color }} />
            <span className={styles.name}>{row.label}</span>
            <strong>{row.count}</strong>
          </div>)}
        </div>
      </>}
      <input type="range" aria-label={label} min={0} max={last} value={index}
        aria-valuetext={[dates[index], ...rows.map(row => row.label + ' ' + row.count)].join(', ')}
        onPointerMove={move} onPointerDown={move} onPointerCancel={() => setCursor(null)}
        onPointerLeave={e => { if (e.pointerType === 'mouse') setCursor(null); }}
        onChange={e => setCursor({ index: Number(e.target.value) })}
        onKeyDown={e => { if (e.key === 'Escape') setCursor(null); }}
        onFocus={() => setCursor(prev => prev ?? { index: last })} onBlur={() => setCursor(null)} />
    </>
  );
}
