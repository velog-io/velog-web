import type { PostStats } from '@/lib/graphql/types';
import { buildChartGeometry, summarizeStats } from './statsUtils';
import styles from './PostStatsView.module.css';

export type PostStatsViewProps = {
  postId: string;
  stats: PostStats | null;
};

export function PostStatsView({ postId, stats }: PostStatsViewProps) {
  const countByDay = stats?.count_by_day ?? [];
  const summary = summarizeStats(stats?.total ?? 0, countByDay);
  const { points, polyline, areaPath, maxCount } = buildChartGeometry(countByDay);

  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>포스트 통계</h1>
      <p className={styles.sub}>포스트 ID: {postId}</p>

      {!stats ? (
        <div className={styles.empty}>
          통계 정보를 불러올 수 없습니다. 본인 포스트로 로그인되어 있는지 확인해주세요.
        </div>
      ) : (
        <>
          <section className={styles.cards} aria-label="조회수 요약">
            <div className={styles.card}>
              <div className={styles.cardLabel}>전체 조회수</div>
              <div className={styles.cardValue}>{summary.total.toLocaleString()}</div>
            </div>
            <div className={styles.card}>
              <div className={styles.cardLabel}>오늘</div>
              <div className={styles.cardValue}>{summary.today.toLocaleString()}</div>
            </div>
            <div className={styles.card}>
              <div className={styles.cardLabel}>어제</div>
              <div className={styles.cardValue}>{summary.yesterday.toLocaleString()}</div>
            </div>
          </section>

          <section className={styles.chartBox} aria-label="일별 조회수 차트">
            <h2 className={styles.chartTitle}>일별 조회수 추이</h2>
            {points.length === 0 ? (
              <div className={styles.empty}>아직 집계된 일별 조회수가 없습니다.</div>
            ) : (
              <>
                <svg viewBox="0 0 700 240" className={styles.svg} role="img" aria-label="일별 조회수 그래프">
                  <defs>
                    <linearGradient id="velogStatsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#12b886" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#12b886" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <line x1="24" y1="24" x2="676" y2="24" stroke="var(--border4)" strokeDasharray="4 4" />
                  <line x1="24" y1="120" x2="676" y2="120" stroke="var(--border4)" strokeDasharray="4 4" />
                  <line x1="24" y1="216" x2="676" y2="216" stroke="var(--border3)" />
                  <text x="28" y="18" fill="var(--text3)" fontSize="11">
                    최대 {maxCount.toLocaleString()}
                  </text>
                  <path d={areaPath} fill="url(#velogStatsFill)" />
                  <polyline
                    fill="none"
                    stroke="#12b886"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polyline}
                  />
                  {points.map((p) => (
                    <circle key={p.day} cx={p.x} cy={p.y} r="3.5" fill="#12b886">
                      <title>{p.day}: {p.count.toLocaleString()}회</title>
                    </circle>
                  ))}
                </svg>
                <div className={styles.xLabels}>
                  <span>{points[0].day}</span>
                  <span>{points[Math.floor(points.length / 2)].day}</span>
                  <span>{points[points.length - 1].day}</span>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}
