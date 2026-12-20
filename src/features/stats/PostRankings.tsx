import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Search } from 'lucide-react';
import type { PeriodSearch, StatsResponse } from './model';
import { ChartCursor } from './ChartCursor';
import styles from './PostStatsView.module.css';

const colors = ['var(--primary1)', '#748ffc', '#f59f00', '#f06595', '#22b8cf'];
const format = new Intl.NumberFormat('ko-KR').format;
const label = (slug: string) => slug.replaceAll('-', ' ');

function Comparison({ pages, daily }: StatsResponse) {
  const top = pages.slice(0, 5).filter(page => page.trend?.length === daily.length);
  if (!top.length || daily.length < 2) return null;
  const max = Math.max(1, ...top.flatMap(page => page.trend!));
  const last = daily.length - 1;
  return (
    <section className={styles.panel}>
      <h2>상위 포스트 조회 추이<span>기간 합계</span></h2>
      <div className={styles.comparison}>
        <div>
          <div className={styles.plot}>
            <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
              {top.map(({ slug, trend }, i) => (
                <polyline key={slug} stroke={colors[i]} strokeWidth="2.25" strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke" fill="none"
                  points={trend!.map((n, j) => [600 * j / last, 160 * (1 - n / max)].join(',')).join(' ')} />
              ))}
            </svg>
            <ChartCursor label="상위 포스트 일별 조회수" dates={daily.map(d => d.day)} max={max}
              series={top.map(({ slug, trend }, i) => ({ label: label(slug), color: colors[i], values: trend! }))} />
          </div>
          <div className={styles.bounds}><span>{daily[0].day}</span><span>{daily[last].day}</span></div>
        </div>
        <ol>
          {top.map(({ slug, views }, i) => (
            <li key={slug}>
              <i style={{ background: colors[i] }} />
              <span className={styles.name} title={label(slug)}>{label(slug)}</span>
              <strong>{format(views)}</strong>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function PostRankings({ report, period }: { report: StatsResponse; period: PeriodSearch }) {
  const [keyword, setKeyword] = useState('');
  const [limit, setLimit] = useState(50);
  const [byUsers, setByUsers] = useState(false);
  const matches = report.pages.filter(page => label(page.slug).toLowerCase().includes(label(keyword.trim()).toLowerCase()));
  if (byUsers) matches.sort((a, b) => (b.users ?? -1) - (a.users ?? -1));
  return (
    <div className={styles.postList}>
      <Comparison {...report} />
      <section className={styles.panel}>
        <div className={styles.tools}>
          <h2>포스트별 통계<span>{format(matches.length)}개</span></h2>
          <label>
            <Search size={16} />
            <input type="search" value={keyword} placeholder="포스트 검색" aria-label="포스트 검색"
              onChange={e => { setKeyword(e.target.value); setLimit(50); }} />
          </label>
        </div>
        <div className={styles.tableHead}>
          <span>순위</span><span>포스트</span>
          <button type="button" aria-pressed={!byUsers} onClick={() => setByUsers(false)}>조회수{!byUsers && ' ↓'}</button>
          <button type="button" aria-pressed={byUsers} onClick={() => setByUsers(true)}>방문자{byUsers && ' ↓'}</button>
        </div>
        {matches.slice(0, limit).map(({ slug, views, users }, i) => (
          <Link className={styles.postRow} key={slug} to="/stats" search={{ slug, ...period, view: 'posts' }}>
            <span className={styles.rank}>{i + 1}</span>
            <span className={styles.name} title={label(slug)}>{label(slug)}</span>
            <strong>{format(views)}</strong>
            <span title={users === null ? '여러 URL로 집계된 글입니다' : undefined}>{users === null ? '—' : format(users)}</span>
            <ChevronRight size={16} />
          </Link>
        ))}
        {!matches.length && <p className={styles.empty}>{keyword ? '검색 결과가 없습니다.' : '조회된 포스트가 없습니다.'}</p>}
        {limit < matches.length && (
          <button type="button" className={styles.more} onClick={() => setLimit(limit + 50)}>
            더 보기 ({format(limit)} / {format(matches.length)})
          </button>
        )}
        {report.truncated && <p className={styles.note}>조회수가 높은 경로 10,000개를 기준으로 표시합니다.</p>}
      </section>
    </div>
  );
}
