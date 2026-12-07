// apps/website/src/app/[locale]/portal/(main)/messages/page.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MessagesPage from './page';
import type { PortalContextValue } from '@/components/portal/PortalDataProvider';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

let ctx: PortalContextValue;
let search = '';
vi.mock('@/components/portal/PortalDataProvider', () => ({ usePortalData: () => ctx }));
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), useSearchParams: () => new URLSearchParams(search) }));
vi.mock('@/components/portal/messages/MessagesCenter', () => ({
  MessagesCenter: (p: { caseId: string; tab: string; closed: boolean }) => <p>{`center ${p.caseId} ${p.tab} closed=${p.closed}`}</p>,
}));
afterEach(() => {
  cleanup();
  search = '';
});

const context = (over: Partial<PortalContextValue> = {}): PortalContextValue => {
  const eb3List = [eb3Case({ id: 'e1', stage: 'nvc' })];
  return {
    state: { status: 'ready', data: { ...EMPTY_PORTAL, eb3: eb3List }, notice: null }, retry: () => {}, eb3List, selected: eb3List[0], selectCase: () => {},
    documents: { status: 'idle' }, selectedDocuments: null, reloadDocuments: () => {}, family: { status: 'idle' }, selectedFamily: null, reloadFamily: () => {},
    unread: {}, jobUnread: {}, reloadUnread: () => {}, jobDocsDue: {}, reloadJobDocsDue: () => {}, profile: { status: 'loading' }, reloadProfile: () => {}, ...over,
  };
};

describe('MessagesPage', () => {
  it('opens the conversation for the selected case', async () => {
    ctx = context();
    render(<MessagesPage />);
    expect(await screen.findByText('center e1 conversation closed=false')).toBeTruthy();
  });

  it('opens Activity from ?tab=activity and marks a cancelled case closed', async () => {
    search = 'tab=activity';
    const cancelled = eb3Case({ id: 'e2', stage: 'cancelled' });
    ctx = context({ eb3List: [cancelled], selected: cancelled });
    render(<MessagesPage />);
    expect(await screen.findByText('center e2 activity closed=true')).toBeTruthy();
  });

  it('shows the load error with retry', async () => {
    ctx = context({ state: { status: 'error' }, selected: null, eb3List: [] });
    render(<MessagesPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
  });
});
