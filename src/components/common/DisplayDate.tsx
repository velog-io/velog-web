import { createContext, useContext } from 'react';
import { formatDate } from '@/lib/utils/formatDate';

export const RenderTime = createContext<number | null>(null);

export function DisplayDate({ value }: { value: string }) {
  const renderedAt = useContext(RenderTime);
  return formatDate(value, new Date(renderedAt ?? Date.now()));
}
