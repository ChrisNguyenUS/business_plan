// apps/website/src/components/portal/messages/Conversation.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Conversation } from './Conversation';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import type { PortalMessage } from '@/lib/portal/messages';

const loadConversation = vi.fn();
const sendMessage = vi.fn();
const markMessagesRead = vi.fn();
const loadJobConversation = vi.fn();
const sendJobMessage = vi.fn();
const markJobMessagesRead = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/portal/messages')>()),
  loadConversation: (...a: unknown[]) => loadConversation(...a),
  sendMessage: (...a: unknown[]) => sendMessage(...a),
  markMessagesRead: (...a: unknown[]) => markMessagesRead(...a),
  loadJobConversation: (...a: unknown[]) => loadJobConversation(...a),
  sendJobMessage: (...a: unknown[]) => sendJobMessage(...a),
  markJobMessagesRead: (...a: unknown[]) => markJobMessagesRead(...a),
}));

const text = MESSAGES_COPY.en;
const msg = (over: Partial<PortalMessage>): PortalMessage => ({ id: 'm', sender: 'client', author_name: null, body: 'Hi', created_at: '2026-12-06T10:00:00Z', read: false, ...over });
const ok = (messages: PortalMessage[], unread = 0) => ({ ok: true, value: { eb3_case_id: 'c1', unread, messages } });
const view = (over: Partial<Parameters<typeof Conversation>[0]> = {}) =>
  render(<Conversation threadId="c1" kind="eb3" closed={false} locale="en" text={text} onRead={() => {}} {...over} />);

beforeEach(() => {
  loadConversation.mockReset();
  sendMessage.mockReset();
  markMessagesRead.mockReset().mockResolvedValue(true);
  loadJobConversation.mockReset();
  sendJobMessage.mockReset();
  markJobMessagesRead.mockReset().mockResolvedValue(true);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(cleanup);

describe('Conversation', () => {
  it('shows the empty state and the documents hint', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    expect(await screen.findByText('Have a question? Message Manna here.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Documents' }).getAttribute('href')).toBe('/en/portal/documents');
  });

  it('shows both sides, the staff name and Seen under my latest read message', async () => {
    loadConversation.mockResolvedValue(ok([
      msg({ id: 'a', body: 'When?', read: true }),
      msg({ id: 'b', sender: 'staff', author_name: 'Chris', body: 'Soon', created_at: '2026-12-06T11:00:00Z' }),
    ]));
    view();
    expect(await screen.findByText('When?')).toBeTruthy();
    expect(screen.getByText('Chris · Manna')).toBeTruthy();
    expect(screen.getByText(/· Seen$/)).toBeTruthy();
  });

  it('renders markup as text and wraps long words', async () => {
    loadConversation.mockResolvedValue(ok([msg({ body: '<img src=x onerror=alert(1)>' + 'a'.repeat(300) })]));
    const { container } = view();
    const bubble = await screen.findByText(/^<img src=x/);
    expect(container.querySelector('img')).toBeNull();
    expect(bubble.className).toContain('break-words');
    expect(bubble.className).toContain('whitespace-pre-wrap');
  });

  it('marks messages read when Manna wrote something new, then tells the provider', async () => {
    const onRead = vi.fn();
    loadConversation.mockResolvedValue(ok([msg({ sender: 'staff', author_name: 'Chris' })], 1));
    view({ onRead });
    await waitFor(() => expect(markMessagesRead).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
  });

  it('tells the provider even if the window was left before the read call finished', async () => {
    const onRead = vi.fn();
    let done: (v: boolean) => void = () => {};
    markMessagesRead.mockReturnValue(new Promise<boolean>((r) => { done = r; }));
    loadConversation.mockResolvedValue(ok([msg({ sender: 'staff', author_name: 'Chris' })], 1));
    const { unmount } = view({ onRead });
    await waitFor(() => expect(markMessagesRead).toHaveBeenCalled());
    unmount();
    await act(async () => done(true));
    expect(onRead).toHaveBeenCalledTimes(1);
  });

  it('does not mark read when nothing is unread', async () => {
    loadConversation.mockResolvedValue(ok([msg({})], 0));
    view();
    await screen.findByText('Hi');
    expect(markMessagesRead).not.toHaveBeenCalled();
  });

  it('sends once on a double tap, clears the box and reloads', async () => {
    loadConversation.mockResolvedValue(ok([]));
    let resolve: (v: unknown) => void = () => {};
    sendMessage.mockReturnValue(new Promise((r) => { resolve = r; }));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    const box = screen.getByLabelText('Your message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Hello' } });
    const send = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: true, id: 'n1' }));
    await waitFor(() => expect(box.value).toBe(''));
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(2));
  });

  it('keeps the typed text and shows the rate-limit message on failure', async () => {
    loadConversation.mockResolvedValue(ok([]));
    sendMessage.mockResolvedValue({ ok: false, reason: 'rate' });
    view();
    await screen.findByText('Have a question? Message Manna here.');
    const box = screen.getByLabelText('Your message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Hello again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.errors.rate);
    expect(box.value).toBe('Hello again');
  });

  it('refuses a whitespace-only message without calling the server', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByLabelText('Your message').closest('form')!);
    expect(sendMessage).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toBe(text.errors.empty);
  });

  it('shows history but no composer on a closed case', async () => {
    loadConversation.mockResolvedValue(ok([msg({ body: 'Old' })]));
    view({ closed: true });
    expect(await screen.findByText('Old')).toBeTruthy();
    expect(screen.queryByLabelText('Your message')).toBeNull();
    expect(screen.getByText(text.closed)).toBeTruthy();
  });

  it('shows a retry when loading fails', async () => {
    loadConversation.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(ok([msg({ body: 'Back' })]));
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Back')).toBeTruthy();
  });

  it('loads older messages with the oldest time as the cursor', async () => {
    const page = Array.from({ length: 100 }, (_, i) => msg({ id: `m${i}`, created_at: `2026-12-06T10:${String(i % 60).padStart(2, '0')}:00Z`, body: `n${i}` }));
    loadConversation.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok([msg({ id: 'old', body: 'Very old', created_at: '2026-12-01T00:00:00Z' })]));
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Load older messages' }));
    expect(await screen.findByText('Very old')).toBeTruthy();
    expect(loadConversation).toHaveBeenLastCalledWith('c1', page.map((m) => m.created_at).sort()[0]);
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });

  it('does not offer older messages again once the start of history was reached', async () => {
    const page = Array.from({ length: 100 }, (_, i) => msg({ id: `m${i}`, created_at: `2026-12-06T10:${String(i % 60).padStart(2, '0')}:00Z`, body: `n${i}` }));
    loadConversation.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok([msg({ id: 'old', body: 'Very old', created_at: '2026-12-01T00:00:00Z' })])).mockResolvedValue(ok(page));
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Load older messages' }));
    await screen.findByText('Very old');
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(3));
    await screen.findByText('Very old');
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });

  it('scrolls the newest message into view on the first load only', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    loadConversation.mockResolvedValue(ok([msg({})]));
    view();
    await screen.findByText('Hi');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(2));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('keeps the reader in place when older messages are added on top', async () => {
    const page = Array.from({ length: 100 }, (_, i) => msg({ id: `m${i}`, created_at: `2026-12-06T10:${String(i % 60).padStart(2, '0')}:00Z`, body: `n${i}` }));
    loadConversation.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok([msg({ id: 'old', body: 'Very old', created_at: '2026-12-01T00:00:00Z' })]));
    const root = document.documentElement;
    // The page grows by 300px once the old message is rendered on top.
    Object.defineProperty(root, 'scrollHeight', {
      configurable: true,
      get: () => (document.body.textContent?.includes('Very old') ? 1300 : 1000),
    });
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    view();
    const button = await screen.findByRole('button', { name: 'Load older messages' });
    fireEvent.click(button);
    await screen.findByText('Very old');
    expect(scrollTo).toHaveBeenCalledWith(0, expect.any(Number));
    expect(scrollTo.mock.calls.at(-1)![1]).toBe(root.scrollTop + 300);
    delete (root as { scrollHeight?: unknown }).scrollHeight;
  });

  it('reloads when the window gets focus', async () => {
    loadConversation.mockResolvedValue(ok([]));
    view();
    await screen.findByText('Have a question? Message Manna here.');
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(loadConversation).toHaveBeenCalledTimes(2));
  });

  it('uses the job calls for a job thread and has no documents hint', async () => {
    loadJobConversation.mockResolvedValue({ ok: true, value: { id: 'j1', unread: 1, messages: [] } });
    sendJobMessage.mockResolvedValue({ ok: true, id: 'm9' });
    const onRead = vi.fn();
    render(<Conversation threadId="j1" kind="job" closed={false} locale="en" text={text} onRead={onRead} />);
    await waitFor(() => expect(loadJobConversation).toHaveBeenCalledWith('j1'));
    await waitFor(() => expect(markJobMessagesRead).toHaveBeenCalledWith('j1'));
    await waitFor(() => expect(onRead).toHaveBeenCalled());
    expect(loadConversation).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Go to Documents' })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText(text.placeholder), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(sendJobMessage).toHaveBeenCalledWith('j1', 'Hi'));
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('scrolls to the end on first load for an EB-3 thread but not for a job thread', async () => {
    const original = Element.prototype.scrollIntoView;
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy as unknown as typeof original;
    try {
      loadConversation.mockResolvedValue(ok([msg({})]));
      view();
      await screen.findByText('Hi');
      await waitFor(() => expect(spy).toHaveBeenCalled());
      cleanup();
      spy.mockClear();
      loadJobConversation.mockResolvedValue({ ok: true, value: { id: 'j1', unread: 0, messages: [msg({})] } });
      render(<Conversation threadId="j1" kind="job" closed={false} locale="en" text={text} onRead={() => {}} />);
      await screen.findByText('Hi');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
