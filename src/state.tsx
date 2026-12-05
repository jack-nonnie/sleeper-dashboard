import { createContext, useContext } from 'react';
import type { Analytics } from './analytics/store';

export type Scope = 'regular' | 'all';

export interface Dash {
  a: Analytics;
  scope: Scope;
}

export const DashCtx = createContext<Dash | null>(null);

export function useDash(): Dash {
  const v = useContext(DashCtx);
  if (!v) throw new Error('useDash outside provider');
  return v;
}

export const tn = (a: Analytics, id: number | null | undefined) =>
  id == null ? '–' : a.d.teamById.get(id)?.name ?? `Team ${id}`;
