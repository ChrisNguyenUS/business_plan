'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { fetchDocuments, fetchFamily, fetchPortal, type DocumentsState, type FamilyState, type PortalState } from '@/lib/portal/fetch';
import { loadProfile, type ProfileState } from '@/lib/portal/profile';
import { loadJobUnread, loadUnread } from '@/lib/portal/messages';
import { loadJobDocsDue } from '@/lib/portal/job-documents';
import type { PortalCaseDocuments } from '@/lib/portal/documents';
import type { PortalCaseFamily } from '@/lib/portal/family';
import type { PortalEb3 } from '@/lib/portal/types';

export interface PortalContextValue {
  state: PortalState;
  retry: () => void;
  eb3List: PortalEb3[];
  selected: PortalEb3 | null;
  selectCase: (id: string) => void;
  documents: DocumentsState;
  selectedDocuments: PortalCaseDocuments | null;
  reloadDocuments: () => void;
  family: FamilyState;
  selectedFamily: PortalCaseFamily | null;
  reloadFamily: () => void;
  unread: Record<string, number>;
  jobUnread: Record<string, number>;
  reloadUnread: () => void;
  jobDocsDue: Record<string, number>;
  reloadJobDocsDue: () => void;
  profile: ProfileState;
  reloadProfile: () => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

/** One read of the portal (and, for EB-3 clients, of their documents) for every page under it; the picked EB-3 case lives here, not in the URL. */
export function PortalDataProvider({
  children,
  loader = fetchPortal,
  documentsLoader = fetchDocuments,
  familyLoader = fetchFamily,
  unreadLoader = loadUnread,
  jobUnreadLoader = loadJobUnread,
  jobDocsLoader = loadJobDocsDue,
  profileLoader = loadProfile,
}: {
  children: ReactNode;
  loader?: () => Promise<PortalState>;
  documentsLoader?: () => Promise<DocumentsState>;
  familyLoader?: () => Promise<FamilyState>;
  unreadLoader?: () => Promise<Record<string, number> | null>;
  jobUnreadLoader?: () => Promise<Record<string, number> | null>;
  jobDocsLoader?: () => Promise<Record<string, number> | null>;
  profileLoader?: () => Promise<ProfileState>;
}) {
  const { user } = useAuth();
  const [state, setState] = useState<PortalState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [documents, setDocuments] = useState<DocumentsState>({ status: 'idle' });
  const [docAttempt, setDocAttempt] = useState(0);
  const [family, setFamily] = useState<FamilyState>({ status: 'idle' });
  const [familyAttempt, setFamilyAttempt] = useState(0);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [jobUnread, setJobUnread] = useState<Record<string, number>>({});
  const [jobDocsDue, setJobDocsDue] = useState<Record<string, number>>({});
  const [jobDocsAttempt, setJobDocsAttempt] = useState(0);
  const [unreadAttempt, setUnreadAttempt] = useState(0);
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' });
  const [profileAttempt, setProfileAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    profileLoader().then((next) => {
      if (alive) setProfile((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [user, profileLoader, profileAttempt]);

  const reloadProfile = useCallback(() => {
    setProfile((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    setProfileAttempt((n) => n + 1);
  }, []);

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

  const eb3List = useMemo(() => (state.status === 'ready' ? state.data.eb3 : []), [state]);
  const hasEb3 = eb3List.length > 0;
  const hasJobs = state.status === 'ready' && state.data.jobs.length > 0;

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    documentsLoader().then((next) => {
      if (alive) setDocuments((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, documentsLoader, docAttempt]);

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    familyLoader().then((next) => {
      if (alive) setFamily((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, familyLoader, familyAttempt]);

  useEffect(() => {
    if (!hasEb3) return;
    let alive = true;
    unreadLoader().then((next) => {
      if (alive && next) setUnread(next);
    });
    return () => {
      alive = false;
    };
  }, [hasEb3, unreadLoader, unreadAttempt]);

  useEffect(() => {
    if (!hasJobs) return;
    let alive = true;
    jobUnreadLoader().then((next) => {
      if (alive && next) setJobUnread(next);
    });
    return () => {
      alive = false;
    };
  }, [hasJobs, jobUnreadLoader, unreadAttempt]);

  useEffect(() => {
    if (!hasJobs) return;
    let alive = true;
    jobDocsLoader().then((next) => {
      if (alive && next) setJobDocsDue(next);
    });
    return () => {
      alive = false;
    };
  }, [hasJobs, jobDocsLoader, jobDocsAttempt]);

  const reloadJobDocsDue = useCallback(() => setJobDocsAttempt((n) => n + 1), []);

  const reloadUnread = useCallback(() => setUnreadAttempt((n) => n + 1), []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const reloadDocuments = useCallback(() => {
    setDocuments((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    setDocAttempt((n) => n + 1);
  }, []);

  const reloadFamily = useCallback(() => {
    setFamily((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    setFamilyAttempt((n) => n + 1);
  }, []);

  const selected = eb3List.find((e) => e.id === selectedId) ?? eb3List[0] ?? null;
  const selectedDocuments =
    documents.status === 'ready' && selected ? documents.cases.find((c) => c.eb3_case_id === selected.id) ?? null : null;
  const selectedFamily =
    family.status === 'ready' && selected ? family.cases.find((c) => c.eb3_case_id === selected.id) ?? null : null;
  const value = useMemo<PortalContextValue>(
    () => ({ state, retry, eb3List, selected, selectCase: setSelectedId, documents, selectedDocuments, reloadDocuments, family, selectedFamily, reloadFamily, unread, jobUnread, reloadUnread, jobDocsDue, reloadJobDocsDue, profile, reloadProfile }),
    [state, retry, eb3List, selected, documents, selectedDocuments, reloadDocuments, family, selectedFamily, reloadFamily, unread, jobUnread, reloadUnread, jobDocsDue, reloadJobDocsDue, profile, reloadProfile],
  );
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortalData(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortalData must be used inside PortalDataProvider');
  return ctx;
}
