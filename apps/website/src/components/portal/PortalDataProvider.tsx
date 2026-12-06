'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { fetchPortal, type PortalState } from '@/lib/portal/fetch';
import type { PortalEb3 } from '@/lib/portal/types';

export interface PortalContextValue {
  state: PortalState;
  retry: () => void;
  eb3List: PortalEb3[];
  selected: PortalEb3 | null;
  selectCase: (id: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

/** One read of the portal for every page under it; the picked EB-3 case lives here, not in the URL. */
export function PortalDataProvider({ children, loader = fetchPortal }: { children: ReactNode; loader?: () => Promise<PortalState> }) {
  const { user } = useAuth();
  const [state, setState] = useState<PortalState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    loader().then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, [user, loader, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const eb3List = useMemo(() => (state.status === 'ready' ? state.data.eb3 : []), [state]);
  const selected = eb3List.find((e) => e.id === selectedId) ?? eb3List[0] ?? null;
  const value = useMemo<PortalContextValue>(
    () => ({ state, retry, eb3List, selected, selectCase: setSelectedId }),
    [state, retry, eb3List, selected],
  );
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortalData(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortalData must be used inside PortalDataProvider');
  return ctx;
}
