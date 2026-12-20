import { createContext, useContext } from 'react';
import { formatDate } from '@/lib/utils/formatDate';

export const RenderTime = createContext<number | null>(null);

export function DisplayDate({ value, renderedAt }: { value: string; renderedAt?: string }) {
  const contextTime = useContext(RenderTime);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const now = new Date(renderedAt ?? contextTime ?? Date.now());
  return <time dateTime={date.toISOString()}>{formatDate(date, now)}</time>;
}
