// apps/website/src/components/portal/messages/ActivityList.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActivityList } from './ActivityList';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalActivity } from '@/lib/portal/messages';

const loadActivity = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadActivity: (...a: unknown[]) => loadActivity(...a),
}));

const item = (over: Partial<PortalActivity>): PortalActivity => ({
  id: 'x', kind: 'message', at: '2026-12-06T18:00:00Z', stage: null, title_en: null, title_vi: null, person: null, status: null, detail: null, link: 'messages', ...over,
});
const view = () => render(<ActivityList caseId="c1" path="vn_consular" locale="en" text={MESSAGES_COPY.en} stageLabels={PORTAL_COPY.en.eb3Stage} />);

beforeEach(() => loadActivity.mockReset());
afterEach(cleanup);

describe('ActivityList', () => {
  it('shows the empty state', async () => {
    loadActivity.mockResolvedValue({ ok: true, value: [] });
    view();
    expect(await screen.findByText('No updates yet.')).toBeTruthy();
  });

  it('groups by day with a title, detail and a link to the section', async () => {
    loadActivity.mockResolvedValue({ ok: true, value: [
      item({ id: 'ms-1' }),
      item({ id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T18:00:00Z', title_en: 'Passport', person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' }),
    ] });
    view();
    expect(await screen.findByText('Manna sent you a message')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dec 6, 2026' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dec 5, 2026' })).toBeTruthy();
    expect(screen.getByText('Passport (Bao Tran) needs changes')).toBeTruthy();
    expect(screen.getByText('Blurry')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: 'View' }).map((l) => l.getAttribute('href'));
    expect(links).toEqual(['/en/portal/messages', '/en/portal/documents']);
  });

  it('pages with Show more using the oldest time', async () => {
    const page = Array.from({ length: 50 }, (_, i) => item({ id: `i${i}`, at: `2026-12-06T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z` }));
    loadActivity.mockResolvedValueOnce({ ok: true, value: page }).mockResolvedValueOnce({ ok: true, value: [item({ id: 'old', kind: 'note', detail: 'Oldest note', at: '2026-11-01T18:00:00Z' })] });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Oldest note')).toBeTruthy();
    expect(loadActivity).toHaveBeenLastCalledWith('c1', page.map((i) => i.at).sort()[0]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('hides Show more when a full page only repeats items already shown', async () => {
    const page = Array.from({ length: 50 }, (_, i) => item({ id: `i${i}`, at: `2026-12-06T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z` }));
    loadActivity.mockResolvedValueOnce({ ok: true, value: page }).mockResolvedValueOnce({ ok: true, value: page });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(loadActivity).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
  });

  it('still offers Show more when every loaded item is hidden', async () => {
    const hidden = Array.from({ length: 50 }, (_, i) => item({ id: `h${i}`, kind: 'milestone', stage: 'nvc', at: `2026-12-06T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z` }));
    loadActivity.mockResolvedValueOnce({ ok: true, value: hidden }).mockResolvedValueOnce({ ok: true, value: [item({ id: 'old', kind: 'note', detail: 'Older note', at: '2026-11-01T18:00:00Z' })] });
    render(<ActivityList caseId="c1" path="us_aos" locale="en" text={MESSAGES_COPY.en} stageLabels={PORTAL_COPY.en.eb3Stage} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Older note')).toBeTruthy();
  });

  it('shows a retry when loading fails', async () => {
    loadActivity.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, value: [] });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No updates yet.')).toBeTruthy();
  });
});
