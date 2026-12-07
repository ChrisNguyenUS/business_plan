// apps/website/src/components/portal/messages/Conversation.tsx
'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import {
  MESSAGE_MAX, MESSAGES_PAGE, formatMessageTime, lastClientMessage, loadConversation, markMessagesRead, mergeMessages, sendMessage,
  loadJobConversation, markJobMessagesRead, sendJobMessage,
  type PortalMessage, type ThreadKind,
} from '@/lib/portal/messages';

type Status = 'loading' | 'ready' | 'error';

/** The server calls for one kind of conversation (imported functions, so tests can replace them). */
const callsFor = (kind: ThreadKind) =>
  kind === 'job'
    ? { load: loadJobConversation, send: sendJobMessage, markRead: markJobMessagesRead }
    : { load: loadConversation, send: sendMessage, markRead: markMessagesRead };

/** One conversation per case or per service. Reloads on window focus and after sending; no live push. */
export function Conversation({
  threadId, kind, closed, locale, text, onRead,
}: { threadId: string; kind: ThreadKind; closed: boolean; locale: PortalLocale; text: MessagesCopy; onRead: () => void }) {
  const [messages, setMessages] = useState<PortalMessage[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [hasOlder, setHasOlder] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const onReadRef = useRef(onRead);
  const exhausted = useRef(false); // the start of history was reached; later reloads must not offer "Load older" again
  const scrolledToEnd = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const keepPosition = useRef<{ height: number; top: number } | null>(null);

  useEffect(() => {
    onReadRef.current = onRead;
  });

  useEffect(() => {
    let alive = true;
    const calls = callsFor(kind);
    calls.load(threadId).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setStatus((prev) => (prev === 'ready' ? prev : 'error'));
        return;
      }
      setMessages((prev) => mergeMessages(prev, res.value.messages));
      setHasOlder((prev) => !exhausted.current && (prev || res.value.messages.length >= MESSAGES_PAGE));
      setStatus('ready');
      if (res.value.unread > 0) {
        calls.markRead(threadId).then((ok) => {
          // reloadUnread is provider-level, so it is safe even if this view was left meanwhile.
          if (ok) onReadRef.current();
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [threadId, kind, tick]);

  useEffect(() => {
    if (status !== 'ready' || scrolledToEnd.current) return;
    scrolledToEnd.current = true;
    // Only the chat-only Messages page jumps to the end; a service page keeps its title and steps in view.
    if (kind === 'eb3') endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [status, kind]);

  // After older messages were added on top, put the reader back where they were.
  useLayoutEffect(() => {
    const saved = keepPosition.current;
    if (!saved) return;
    keepPosition.current = null;
    const root = document.documentElement;
    window.scrollTo(0, saved.top + (root.scrollHeight - saved.height));
  }, [messages]);

  useEffect(() => {
    const onFocus = () => setTick((n) => n + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function loadOlder() {
    if (olderBusy || messages.length === 0) return;
    setOlderBusy(true);
    const res = await callsFor(kind).load(threadId, messages[0].created_at);
    setOlderBusy(false);
    if (!res.ok) {
      setError(text.loadError);
      return;
    }
    // Measure after the request, so a scroll made while it was loading is kept.
    const root = document.documentElement;
    keepPosition.current = { height: root.scrollHeight, top: root.scrollTop };
    exhausted.current = res.value.messages.length < MESSAGES_PAGE;
    setMessages((prev) => mergeMessages(prev, res.value.messages));
    setHasOlder(!exhausted.current);
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const body = draft.trim();
    if (body === '') {
      setError(text.errors.empty);
      return;
    }
    if ([...body].length > MESSAGE_MAX) {
      setError(text.errors.tooLong);
      return;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await callsFor(kind).send(threadId, body);
    sending.current = false;
    setBusy(false);
    if (!res.ok) {
      setError(text.errors[res.reason]);
      return;
    }
    setDraft('');
    setTick((n) => n + 1);
  }

  const mine = lastClientMessage(messages);

  return (
    <div className="flex flex-col gap-4">
      {status === 'loading' && <p role="status" className="text-sm text-muted-foreground">{text.loading}</p>}
      {status === 'error' && (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          {text.loadError}{' '}
          <button
            type="button"
            onClick={() => {
              setStatus('loading');
              setTick((n) => n + 1);
            }}
            className="font-semibold underline"
          >
            {text.retry}
          </button>
        </div>
      )}
      {status === 'ready' && (
        <>
          {hasOlder && (
            <button type="button" onClick={loadOlder} disabled={olderBusy} className="self-center text-sm font-semibold text-primary disabled:opacity-50">
              {olderBusy ? text.loadingOlder : text.loadOlder}
            </button>
          )}
          {messages.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{text.empty}</p>
          ) : (
            <ol aria-label={text.conversationLabel} className="space-y-3">
              {messages.map((m) => {
                const client = m.sender === 'client';
                return (
                  <li key={m.id} className={`flex flex-col ${client ? 'items-end' : 'items-start'}`}>
                    {!client && <p className="mb-1 text-xs font-medium text-muted-foreground">{text.staffName(m.author_name ?? text.manna)}</p>}
                    <p
                      className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${client ? 'bg-primary text-white' : 'border border-border bg-white text-charcoal'}`}
                    >
                      {m.body}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatMessageTime(m.created_at, locale)}
                      {m.id === mine?.id && m.read ? ` · ${text.seen}` : ''}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
      {error && status !== 'error' && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {closed ? (
        <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">{text.closed}</p>
      ) : (
        <form onSubmit={send} className="space-y-2 rounded-2xl border border-border bg-white p-3">
          <label htmlFor="portal-message" className="sr-only">{text.composerLabel}</label>
          <textarea
            id="portal-message"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            maxLength={MESSAGE_MAX}
            rows={3}
            placeholder={text.placeholder}
            className="w-full resize-y rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
          />
          {draft.length > MESSAGE_MAX - 200 && <p className="text-xs text-muted-foreground">{text.charsLeft(MESSAGE_MAX - draft.length)}</p>}
          <div className={`flex flex-wrap items-center gap-2 ${kind === 'eb3' ? 'justify-between' : 'justify-end'}`}>
            {kind === 'eb3' && (
              <p className="text-xs text-muted-foreground">
                {text.docsHint}{' '}
                <Link href={`/${locale}/portal/documents`} className="font-semibold text-primary">{text.docsLink}</Link>
              </p>
            )}
            <button
              type="submit"
              disabled={busy || draft.trim() === ''}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? text.sending : text.send}
            </button>
          </div>
        </form>
      )}
      <div ref={endRef} />
    </div>
  );
}
