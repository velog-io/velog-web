import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowUpRight, ChevronRight } from 'lucide-react';
import { Header } from '@/components/common/Header';
import { useViewer } from '@/lib/currentViewer';
import { PeriodPicker } from './PeriodPicker';
import { seoulToday, type PeriodSearch, type Counts, type StatsResponse, type StatsSearch } from './model';
import { ChartCursor } from './ChartCursor';
import { PostRankings } from './PostRankings';
import { buildChartGeometry } from './statsUtils';
import styles from './PostStatsView.module.css';

const updatedTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
const format = new Intl.NumberFormat('ko-KR').format;
const shortDate = (day: string) => day.slice(5).replace('-', '.');
const metrics = { views: '조회수', users: '방문자 수' };

function StatsLoading({ compact = false }: { compact?: boolean }) {
  const [phase, setPhase] = useState<'hidden' | 'visible' | 'slow'>('hidden');
  useEffect(() => {
    const show = window.setTimeout(() => setPhase('visible'), 500);
    const slow = window.setTimeout(() => setPhase('slow'), 8000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(slow);
    };
  }, []);
  if (phase === 'hidden') return null;
  if (compact) return <div className={styles.empty} role="status">상세 통계를 불러오고 있어요.</div>;
  return (
    <div className={styles.loading} role="status">
      <div aria-hidden="true" className={styles.loadingBars}>
        {[16, 29, 21, 38, 30].map((height, i) => (
          <i key={height} style={{ height, animationDelay: i * .13 + 's' }} />
        ))}
      </div>
      <strong>통계가 만들어지고 있어요</strong>
      <span>{phase === 'slow' ? '집계가 조금 길어지고 있어요. 완료되면 바로 보여드릴게요.' : '첫 조회에는 시간이 조금 걸릴 수 있어요.'}</span>
    </div>
  );
}

function Trend({ report }: { report: StatsResponse }) {
  const [metric, setMetric] = useState<keyof Counts>('views');
  const { daily, totals } = report;
  const { areaPath, polyline, maxCount } = buildChartGeometry(
    daily.map(d => ({ day: d.day, count: d[metric] })), 800, 200, 0, true,
  );
  const last = daily.length - 1;
  return (
    <section className={styles.panel} aria-label="일별 통계">
      {last === 0 ? (
        <div className={styles.metrics}>
          <div>조회수<strong>{format(totals.views)}</strong></div>
          <div>방문자 수<strong>{format(totals.users)}</strong></div>
        </div>
      ) : <>
      <div className={styles.metrics}>
        {(['views', 'users'] as const).map(key => (
          <button type="button" key={key} aria-pressed={key === metric} onClick={() => setMetric(key)}>
            {metrics[key]}<strong>{format(totals[key])}</strong>
          </button>
        ))}
        <div>일평균 조회수<strong>{format(Math.round(totals.views / daily.length))}</strong></div>
      </div>
      {totals[metric] === 0 ? <p className={styles.empty}>이 기간에는 방문 기록이 없습니다.</p> : (
        <div className={styles.chart}>
          <div className={styles.axis}>
            {[1, .75, .5, .25, 0].map(tick => (
              <span key={tick}>{format(tick * maxCount)}</span>
            ))}
          </div>
          <div className={styles.plot}>
            <svg viewBox="0 0 800 200" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="trend" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--primary1)" stopOpacity=".23" />
                  <stop offset="1" stopColor="var(--primary1)" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill="url(#trend)" />
              <polyline points={polyline} stroke="var(--primary1)" strokeWidth="2.5" fill="none"
                strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            <ChartCursor label={'일별 ' + metrics[metric]} dates={daily.map(d => d.day)} max={maxCount}
              series={[{ label: metrics[metric], values: daily.map(d => d[metric]), color: 'var(--primary1)' }]} />
            <div className={styles.dates}>
              {Array.from({ length: Math.min(5, daily.length) }, (_, i) => (
                <span key={i}>{shortDate(daily[Math.round(last * i / Math.min(4, last))].day)}</span>
              ))}
            </div>
          </div>
        </div>
      )}
      </>}
    </section>
  );
}

function Rankings({ report, period }: { report: StatsResponse; period: PeriodSearch }) {
  const { pages, sources, post } = report;
  return (
    <div className={post ? styles.single : styles.columns}>
      {!post && <section className={styles.panel}>
        <h2>인기 포스트<span>조회수</span></h2>
        {!pages.length && <p className={styles.empty}>아직 조회된 포스트가 없습니다.</p>}
        {pages.map(({ slug, views }, i) => (
          <Link className={styles.row} key={slug} to="/stats" search={{ slug, ...period }}>
            <span className={styles.rank}>{i + 1}</span>
            <span className={styles.name} title={slug}>{slug.replaceAll('-', ' ')}</span>
            <strong>{format(views)}</strong><ChevronRight size={16} />
          </Link>
        ))}
        <Link className={styles.more} to="/stats" search={{ view: 'posts', ...period }}>포스트 전체 보기 <ChevronRight size={16} /></Link>
      </section>}
      <section className={styles.panel}>
        <h2>유입 경로<span>조회수</span></h2>
        {!sources.length && <p className={styles.empty}>아직 집계된 유입 경로가 없습니다.</p>}
        {sources.map(({ name, views }) => (
          <div className={styles.row} key={name}>
            {/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(name) ? (
              <a className={styles.domain} href={'https://' + name + '/'} target="_blank"
                rel="noopener noreferrer nofollow" title={name} aria-label={name + ' (새 탭에서 열기)'}>{name}</a>
            ) : <span className={styles.domain}>{name}</span>}
            <div className={styles.bar}><div style={{ width: 100 * views / Math.max(1, sources[0].views) + '%' }} /></div>
            <strong>{format(views)}</strong>
          </div>
        ))}
      </section>
    </div>
  );
}

type Props = StatsSearch & { postId?: string };

function useStats({ postId, slug, days, startDate, endDate }: Props, view: 'summary' | 'rankings' | 'posts', enabled = true) {
  const viewer = useViewer();
  return useQuery({
    queryKey: ['stats', viewer?.id, postId, slug, days, startDate, endDate, view],
    enabled: enabled && !!viewer && typeof window !== 'undefined',
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ view });
      if (startDate && endDate) {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      } else {
        params.set('days', String(days ?? 30));
      }
      if (postId) params.set('postId', postId);
      if (slug) params.set('slug', slug);
      const result = await fetch('/api/stats?' + params, { signal, cache: 'no-store' });
      if (!result.ok) throw new Error(String(result.status));
      const report: StatsResponse = await result.json();
      if (report.viewerId !== viewer?.id) throw new Error('401');
      return report;
    },
  });
}

export function PostStatsView({ postId, slug, days, startDate, endDate, view }: Props) {
  const viewer = useViewer();
  const detail = Boolean(postId || slug);
  const allPosts = view === 'posts' && !detail;
  const period = startDate && endDate ? { startDate, endDate } : { days: days ?? 30 };
  const scope = { postId, slug, ...period };
  const { data, error, refetch } = useStats(scope, allPosts ? 'posts' : 'summary');
  const rankings = useStats(scope, 'rankings', !allPosts);
  const login = viewer === null || error?.message === '401';
  const missing = error?.message === '404';
  const report = viewer && !error ? data : null;
  const loadingKey = JSON.stringify([viewer?.id, postId, slug, days, startDate, endDate, view]);
  return (
    <>
      <Header />
      <main className={styles.main}>
        {detail && <div className={styles.breadcrumb}>
          <Link to="/stats" search={period} className={styles.back}><ArrowLeft size={16} />내 통계</Link>
          <Link to="/stats" search={{ ...period, view: 'posts' }} className={styles.back}>포스트별 통계<ChevronRight size={14} /></Link>
        </div>}
        <div className={styles.header}>
          <div>
            <h1>{report?.post ? (
              <Link to="/$username/$urlSlug" params={{ username: '@' + viewer?.username, urlSlug: report.post.slug }}>
                {report.post.title}<ArrowUpRight size={22} />
              </Link>
            ) : detail ? '포스트 통계' : '내 통계'}</h1>
            {viewer && <p>{report && <>
              {report.daily[0].day.replaceAll('-', '.')}
              {report.daily.length > 1 && ' – ' + report.daily.at(-1)!.day.replaceAll('-', '.')}
            </>}</p>}
          </div>
          {viewer && <PeriodPicker {...scope} view={view} />}
        </div>
        {!detail && viewer && <nav className={styles.tabs} aria-label="통계 보기">
          <Link to="/stats" search={period} activeOptions={{ exact: true }} aria-current={!allPosts ? 'page' : undefined}>전체</Link>
          <Link to="/stats" search={{ ...period, view: 'posts' }} aria-current={allPosts ? 'page' : undefined}>포스트별</Link>
        </nav>}
        {report ? <>
          {allPosts ? <PostRankings key={loadingKey} report={report} period={period} /> : <>
            <Trend report={report} key={loadingKey} />
            {rankings.error ? (
              <div className={styles.empty} role="status">
                상세 통계를 불러오지 못했어요.
                <button type="button" onClick={() => void rankings.refetch()}>다시 시도</button>
              </div>
            ) : rankings.data ? <Rankings report={rankings.data} period={period} /> : <StatsLoading compact key={loadingKey} />}
          </>}
          <p className={styles.note}>{updatedTime.format(report.updatedAt)} 조회 · 한국 시간 기준{(!endDate || endDate === seoulToday()) && ' · 오늘 통계는 집계 중입니다.'}</p>
        </> : !login && !error ? <StatsLoading key={loadingKey} /> : (
          <div className={styles.empty} role="status">
            {login ? '로그인하면 내 통계를 볼 수 있어요.' : missing ? '포스트를 찾을 수 없거나 내 글이 아닙니다.'
              : '통계를 불러오지 못했어요.'}
            {error && !login && !missing && <button type="button" onClick={() => void refetch()}>다시 시도</button>}
          </div>
        )}
      </main>
    </>
  );
}
