import { useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';
import { dayCount, periods, rangeError, seoulToday, shiftDay, type StatsSearch } from './model';
import styles from './PostStatsView.module.css';

export function PeriodPicker({ postId, slug, view, days, startDate, endDate }: StatsSearch & { postId?: string }) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const today = seoulToday();
  const error = rangeError(start, end, today);
  const open = () => {
    setStart(startDate ?? shiftDay(today, 1 - (days ?? 30)));
    setEnd(endDate ?? today);
    dialog.current?.showModal();
  };
  const apply = () => {
    if (error) return;
    const search = { startDate: start, endDate: end };
    dialog.current?.close();
    if (postId) void navigate({ to: '/post-stats/$postId', params: { postId }, search });
    else void navigate({ to: '/stats', search: { ...search, slug, view } });
  };
  return (
    <nav aria-label="통계 기간" className={styles.period}>
      {periods.map(d => postId
        ? <Link key={d} to="/post-stats/$postId" params={{ postId }} search={{ days: d }} data-selected={d === days}>최근 {d}일</Link>
        : <Link key={d} to="/stats" search={{ slug, days: d, view }} data-selected={d === days}>최근 {d}일</Link>)}
      <button type="button" className={styles.custom} data-selected={!!startDate}
        aria-haspopup="dialog" aria-pressed={!!startDate} onClick={open}>
        <CalendarDays size={16} aria-hidden="true" />직접 선택
      </button>
      <dialog ref={dialog} className={styles.picker} aria-labelledby="date-title" aria-describedby="date-help"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <form onSubmit={event => { event.preventDefault(); apply(); }}>
          <h2 id="date-title">조회 기간 선택</h2>
          <div className={styles.fields}>
            <label>시작일
              <input type="date" required max={today} value={start} onChange={e => setStart(e.target.value)} />
            </label>
            <label>종료일
              <input type="date" required min={start} max={today} value={end} onChange={e => setEnd(e.target.value)} />
            </label>
          </div>
          <p id="date-help" aria-live="polite" data-error={!!error}>
            {error ?? '한국 시간 기준 · 총 ' + dayCount(start, end) + '일'}
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={() => dialog.current?.close()}>취소</button>
            <button type="submit" disabled={!!error}>적용</button>
          </div>
        </form>
      </dialog>
    </nav>
  );
}
