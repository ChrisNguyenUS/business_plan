// apps/website/src/lib/portal/messages.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import {
  activityHref, activityLine, formatMessageTime, groupByDay, lastClientMessage, loadActivity, loadConversation, loadJobConversation, loadJobUnread, loadUnread,
  markJobMessagesRead, markMessagesRead, mergeActivity, mergeMessages, parseActivity, parseConversation, parseUnread, sendJobMessage, sendMessage, visibleActivity,
  type ActivityLineCopy, type PortalActivity, type PortalMessage,
} from './messages';

const message = (over: Partial<PortalMessage>): PortalMessage => ({ id: 'm', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: false, ...over });
const item = (over: Partial<PortalActivity>): PortalActivity => ({
  id: 'x', kind: 'message', at: '2026-12-06T10:00:00Z', stage: null, title_en: null, title_vi: null, person: null, status: null, detail: null, link: 'messages', ...over,
});

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('parseConversation', () => {
  it('keeps known fields, drops bad rows and unknown fields, and names staff', () => {
    const c = parseConversation({
      eb3_case_id: 'c1', stage: 'nvc', unread: 2, email_status: 'sent',
      messages: [
        { id: 'a', sender: 'client', author_name: 'X', body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: true, email_error: 'leak' },
        { id: 'b', sender: 'staff', author_name: null, body: 'Hello', created_at: '2026-12-06T11:00:00Z', read: false },
        { id: 'c', sender: 'robot', body: 'x', created_at: '2026-12-06T12:00:00Z' },
        { id: '', sender: 'staff', body: 'x', created_at: '2026-12-06T12:00:00Z' },
        null,
      ],
    }, 'c1');
    expect(c).toEqual({
      id: 'c1', unread: 2,
      messages: [
        { id: 'a', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: true },
        { id: 'b', sender: 'staff', author_name: 'Manna', body: 'Hello', created_at: '2026-12-06T11:00:00Z', read: false },
      ],
    });
  });

  it('tolerates junk', () => {
    expect(parseConversation(null, 'c9')).toEqual({ id: 'c9', unread: 0, messages: [] });
    expect(parseConversation({ unread: -3, messages: 'x' }, 'c9').unread).toBe(0);
  });
});

describe('parseUnread', () => {
  it('maps case ids to counts and ignores junk', () => {
    expect(parseUnread([{ eb3_case_id: 'a', unread: 3 }, { eb3_case_id: 'b', unread: 0 }, { unread: 2 }, 'x'])).toEqual({ a: 3, b: 0 });
    expect(parseUnread(null)).toEqual({});
  });
});

describe('parseActivity', () => {
  it('keeps valid items and drops unknown kinds, links and stages', () => {
    const raw = [
      { id: 'e-1', kind: 'stage', at: '2026-12-06T10:00:00Z', stage: 'nvc', link: 'case', internal_note: 'leak' },
      { id: 'e-2', kind: 'stage', at: '2026-12-06T10:00:00Z', stage: 'bogus', link: 'case' },
      { id: 'z', kind: 'secret', at: '2026-12-06T10:00:00Z', link: 'case' },
      { id: 'y', kind: 'note', at: '2026-12-06T10:00:00Z', link: 'admin' },
      { id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T10:00:00Z', title_en: 'Passport', title_vi: null, person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' },
    ];
    expect(parseActivity(raw)).toEqual([
      item({ id: 'e-1', kind: 'stage', stage: 'nvc', link: 'case' }),
      item({ id: 'rv-1', kind: 'document_reviewed', at: '2026-12-05T10:00:00Z', title_en: 'Passport', person: 'Bao Tran', status: 'action_required', detail: 'Blurry', link: 'documents' }),
    ]);
    expect(parseActivity('nope')).toEqual([]);
  });
});

describe('loaders', () => {
  it('loadConversation passes the cursor and parses', async () => {
    rpc.mockResolvedValue({ data: { eb3_case_id: 'c1', unread: 0, messages: [] }, error: null });
    expect(await loadConversation('c1', '2026-12-06T10:00:00Z')).toEqual({ ok: true, value: { id: 'c1', unread: 0, messages: [] } });
    expect(rpc).toHaveBeenCalledWith('portal_my_messages', { p_eb3_case_id: 'c1', p_before: '2026-12-06T10:00:00Z' });
  });

  it('loaders never throw', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    expect(await loadConversation('c1')).toEqual({ ok: false });
    expect(await loadActivity('c1')).toEqual({ ok: false });
    expect(await loadUnread()).toBeNull();
    expect(await markMessagesRead('c1')).toBe(false);
    expect((await sendMessage('c1', 'Hi'))).toEqual({ ok: false, reason: 'failed' });
  });

  it('loadActivity and loadUnread call their RPCs', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await loadActivity('c1')).toEqual({ ok: true, value: [] });
    expect(rpc).toHaveBeenLastCalledWith('portal_my_activity', { p_eb3_case_id: 'c1', p_before: null });
    rpc.mockResolvedValueOnce({ data: [{ eb3_case_id: 'c1', unread: 1 }], error: null });
    expect(await loadUnread()).toEqual({ c1: 1 });
    expect(rpc).toHaveBeenLastCalledWith('portal_unread_messages');
  });

  it('markMessagesRead reports success', async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    expect(await markMessagesRead('c1')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('portal_mark_messages_read', { p_eb3_case_id: 'c1' });
  });
});

describe('sendMessage', () => {
  it('refuses empty and too-long text without calling the server', async () => {
    expect(await sendMessage('c1', '  \n ')).toEqual({ ok: false, reason: 'empty' });
    expect(await sendMessage('c1', 'x'.repeat(4001))).toEqual({ ok: false, reason: 'tooLong' });
    expect(await sendMessage('c1', '😀'.repeat(4001))).toEqual({ ok: false, reason: 'tooLong' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('counts characters, not UTF-16 units: 4000 emoji are accepted', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null });
    expect(await sendMessage('c1', '😀'.repeat(4000))).toEqual({ ok: true, id: 'new-id' });
  });

  it('sends trimmed text and returns the id', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null });
    expect(await sendMessage('c1', '  Hello ')).toEqual({ ok: true, id: 'new-id' });
    expect(rpc).toHaveBeenCalledWith('portal_send_message', { p_eb3_case_id: 'c1', p_body: 'Hello' });
  });

  it('maps server errors to readable reasons', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Unknown case.' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'closed' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'Too many messages. Please wait a little.' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'rate' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'Write a message (1 to 4000 characters).' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'invalid' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '500', message: 'boom' } });
    expect(await sendMessage('c1', 'Hi')).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('helpers', () => {
  it('mergeMessages de-duplicates and sorts oldest first', () => {
    const a = message({ id: 'a', created_at: '2026-12-06T10:00:00Z' });
    const b = message({ id: 'b', created_at: '2026-12-06T11:00:00Z' });
    const bRead = { ...b, read: true };
    expect(mergeMessages([b], [a, bRead])).toEqual([a, bRead]);
  });

  it('sorts whole-second and fractional timestamps by time, not by text', () => {
    const whole = '2026-12-06T10:00:00+00:00';
    const frac = '2026-12-06T10:00:00.1+00:00';
    const a = message({ id: 'a', created_at: whole });
    const b = message({ id: 'b', created_at: frac });
    expect(mergeMessages([b], [a]).map((m) => m.id)).toEqual(['a', 'b']);
    expect(mergeActivity([item({ id: '1', at: whole })], [item({ id: '2', at: frac })]).map((i) => i.id)).toEqual(['2', '1']);
  });

  it('mergeActivity de-duplicates and sorts newest first', () => {
    expect(mergeActivity([item({ id: '1', at: '2026-12-01T00:00:00Z' })], [item({ id: '2', at: '2026-12-02T00:00:00Z' }), item({ id: '1', at: '2026-12-01T00:00:00Z' })]).map((i) => i.id)).toEqual(['2', '1']);
  });

  it('lastClientMessage finds the newest client message', () => {
    expect(lastClientMessage([message({ id: 'a' }), message({ id: 'b' }), message({ id: 'c', sender: 'staff' })])?.id).toBe('b');
    expect(lastClientMessage([message({ sender: 'staff' })])).toBeNull();
  });

  it('formatMessageTime shows day and time in the given zone', () => {
    expect(formatMessageTime('2026-12-06T10:05:00Z', 'en', 'UTC')).toMatch(/Dec 6.*10:05/);
    expect(formatMessageTime('2026-12-06T10:05:00Z', 'vi', 'UTC')).toContain('10:05');
    expect(formatMessageTime('not a date', 'en')).toBe('');
  });

  it('visibleActivity drops milestone notes for stages not on this path', () => {
    const items = [item({ id: 'm-nvc', kind: 'milestone', stage: 'nvc' }), item({ id: 'ms-1' })];
    expect(visibleActivity(items, 'us_aos').map((i) => i.id)).toEqual(['ms-1']);
    expect(visibleActivity(items, 'vn_consular').map((i) => i.id)).toEqual(['m-nvc', 'ms-1']);
  });

  it('groupByDay groups by the Texas day in order', () => {
    const groups = groupByDay([
      item({ id: '1', at: '2026-12-06T18:00:00Z' }),
      item({ id: '2', at: '2026-12-06T15:00:00Z' }),
      item({ id: '3', at: '2026-12-05T15:00:00Z' }),
      item({ id: '4', at: '2026-12-06T03:00:00Z' }),
    ], 'en');
    // 03:00 UTC on Dec 6 is still the evening of Dec 5 in Texas.
    expect(groups.map((g) => [g.day, g.items.map((i) => i.id)])).toEqual([['Dec 6, 2026', ['1', '2']], ['Dec 5, 2026', ['3', '4']]]);
  });

  it('activityHref points at the portal section', () => {
    expect(activityHref('case', 'vi')).toBe('/vi/portal/case');
    expect(activityHref('messages', 'en')).toBe('/en/portal/messages');
  });

  it('activityLine builds a title per kind, in the right language, with the person', () => {
    const copy: ActivityLineCopy = {
      stage: (l) => `Stage ${l}`, note: 'Note', milestone: (l) => `Milestone ${l}`,
      documentRequested: (t) => `Asked ${t}`, documentShared: (t) => `Shared ${t}`, documentUploaded: (t) => `Uploaded ${t}`,
      documentApproved: (t) => `Approved ${t}`, documentActionRequired: (t) => `Fix ${t}`, familyResolved: (n) => `Fixed ${n}`, message: 'Msg',
    };
    const labels = { nvc: 'NVC' } as Record<string, string> as Parameters<typeof activityLine>[2];
    expect(activityLine(item({ kind: 'stage', stage: 'nvc' }), copy, labels, 'en')).toEqual({ title: 'Stage NVC', detail: null });
    expect(activityLine(item({ kind: 'note', detail: 'Hi' }), copy, labels, 'en')).toEqual({ title: 'Note', detail: 'Hi' });
    expect(activityLine(item({ kind: 'document_requested', title_en: 'Passport', title_vi: 'Hộ chiếu', person: 'Bao Tran' }), copy, labels, 'vi').title).toBe('Asked Hộ chiếu (Bao Tran)');
    expect(activityLine(item({ kind: 'document_shared', title_en: 'Agreement', title_vi: null }), copy, labels, 'vi').title).toBe('Shared Agreement');
    expect(activityLine(item({ kind: 'document_reviewed', title_en: 'Passport', status: 'action_required', detail: 'Blurry' }), copy, labels, 'en')).toEqual({ title: 'Fix Passport', detail: 'Blurry' });
    expect(activityLine(item({ kind: 'document_reviewed', title_en: 'Passport', status: 'approved', detail: 'ignored' }), copy, labels, 'en')).toEqual({ title: 'Approved Passport', detail: null });
    expect(activityLine(item({ kind: 'family_resolved', title_en: 'Bao Tran', detail: 'Done' }), copy, labels, 'en')).toEqual({ title: 'Fixed Bao Tran', detail: 'Done' });
    expect(activityLine(item({ kind: 'message' }), copy, labels, 'en')).toEqual({ title: 'Msg', detail: null });
  });
});

describe('job threads', () => {
  it('parses a job conversation and job unread counts', () => {
    expect(parseConversation({ job_id: 'j1', unread: 1, messages: [] }, 'x')).toEqual({ id: 'j1', unread: 1, messages: [] });
    expect(parseUnread([{ job_id: 'j1', unread: 2 }, { eb3_case_id: 'e1', unread: 5 }, { job_id: 'j2', unread: 0 }], 'job_id')).toEqual({ j1: 2, j2: 0 });
  });

  it('calls the job functions', async () => {
    rpc.mockResolvedValue({ data: { job_id: 'j1', unread: 0, messages: [] }, error: null });
    expect(await loadJobConversation('j1', null)).toEqual({ ok: true, value: { id: 'j1', unread: 0, messages: [] } });
    expect(rpc).toHaveBeenCalledWith('portal_my_job_messages', { p_job_id: 'j1', p_before: null });

    rpc.mockResolvedValue({ data: 'm1', error: null });
    expect(await sendJobMessage('j1', '  Hi  ')).toEqual({ ok: true, id: 'm1' });
    expect(rpc).toHaveBeenCalledWith('portal_send_job_message', { p_job_id: 'j1', p_body: 'Hi' });

    rpc.mockResolvedValue({ data: 3, error: null });
    expect(await markJobMessagesRead('j1')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('portal_mark_job_messages_read', { p_job_id: 'j1' });

    rpc.mockResolvedValue({ data: [{ job_id: 'j1', unread: 4 }], error: null });
    expect(await loadJobUnread()).toEqual({ j1: 4 });
    expect(rpc).toHaveBeenCalledWith('portal_unread_job_messages');
  });

  it('maps job send errors: unknown service is a plain failure, never "closed"', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Unknown service.' } });
    expect(await sendJobMessage('j1', 'Hi')).toEqual({ ok: false, reason: 'failed' });
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Too many messages. Please wait a little.' } });
    expect(await sendJobMessage('j1', 'Hi')).toEqual({ ok: false, reason: 'rate' });
    expect(await sendJobMessage('j1', '   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('never throws and returns null/false on errors', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'down' } });
    expect(await loadJobConversation('j1')).toEqual({ ok: false });
    expect(await markJobMessagesRead('j1')).toBe(false);
    expect(await loadJobUnread()).toBeNull();
    rpc.mockRejectedValue(new Error('offline'));
    expect(await loadJobUnread()).toBeNull();
  });
});
