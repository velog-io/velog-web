export const periods = [7, 30, 90] as const;
export type Period = typeof periods[number];

export type StatsPeriod = { days: Period; startDate?: never; endDate?: never }
  | { days?: never; startDate: string; endDate: string };
export type PeriodSearch = { days?: Period; startDate?: string; endDate?: string };
export type StatsSearch = PeriodSearch & { slug?: string; view?: 'posts' };

const dayMs = 86400000;
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const seoulToday = (now = Date.now()) => isoDay(now + 9 * 3600000);
export const shiftDay = (day: string, offset: number) => isoDay(Date.parse(day) + offset * dayMs);
export const dayCount = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / dayMs + 1;

function validDay(date: unknown): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !date.startsWith('0000') && Number.isFinite(Date.parse(date)) && isoDay(Date.parse(date)) === date;
}

export function rangeError(start: unknown, end: unknown, today = seoulToday()) {
  if (!validDay(start) || !validDay(end)) return '시작일과 종료일을 입력해주세요.';
  if (end < start) return '종료일은 시작일과 같거나 이후여야 합니다.';
  if (end > today) return '오늘까지의 통계만 볼 수 있어요.';
  if (dayCount(start, end) > 731) return '한 번에 최대 731일까지 조회할 수 있어요.';
  return null;
}

export function parsePeriod(input: Record<string, unknown>): StatsPeriod | null {
  const { days, startDate, endDate } = input;
  if (startDate != null || endDate != null) {
    if (days != null || typeof startDate !== 'string' || typeof endDate !== 'string' || rangeError(startDate, endDate)) return null;
    return { startDate, endDate };
  }
  if (days == null) return { days: 30 };
  const preset = periods.find(d => d === days || String(d) === days);
  return preset ? { days: preset } : null;
}

export function periodSearch(input: Record<string, unknown>): PeriodSearch {
  return parsePeriod(input) ?? { days: 30 };
}

export function statsSearch(input: Record<string, unknown>): StatsSearch {
  return {
    ...periodSearch(input),
    view: input.view === 'posts' ? 'posts' : undefined,
    slug: typeof input.slug === 'string' && input.slug ? input.slug : undefined,
  };
}

export type Counts = { views: number; users: number };
export type StatsReport = {
  totals: Counts;
  daily: (Counts & { day: string })[];
  sources: { name: string; views: number }[];
  pages: { slug: string; views: number; users: number | null; trend?: number[] }[];
  truncated?: boolean;
};

export type StatsResponse = StatsReport & {
  viewerId: string;
  updatedAt: number;
  post: { title: string; slug: string } | null;
};
