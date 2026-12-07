// apps/website/src/components/portal/messages/ActivityList.tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CircleCheck, FileText, Flag, MessageSquare, StickyNote, Users, type LucideIcon } from 'lucide-react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import {
  ACTIVITY_PAGE, activityHref, activityLine, groupByDay, loadActivity, mergeActivity, visibleActivity,
  type ActivityKind, type PortalActivity,
} from '@/lib/portal/messages';
import type { Eb3Path, Eb3Stage } from '@/lib/portal/types';

const ICONS: Record<ActivityKind, LucideIcon> = {
  stage: Flag,
  note: StickyNote,
  milestone: CircleCheck,
  document_requested: FileText,
  document_shared: FileText,
  document_uploaded: FileText,
  document_reviewed: FileText,
  family_resolved: Users,
  message: MessageSquare,
};

export function ActivityList({
  caseId, path, locale, text, stageLabels,
}: { caseId: string; path: Eb3Path; locale: PortalLocale; text: MessagesCopy; stageLabels: Record<Eb3Stage, string> }) {
  const [items, setItems] = useState<PortalActivity[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    loadActivity(caseId).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setStatus('error');
        return;
      }
      setItems(mergeActivity([], res.value));
      setMore(res.value.length >= ACTIVITY_PAGE);
      setStatus('ready');
    });
    return () => {
      alive = false;
    };
  }, [caseId, tick]);

  async function showMore() {
    if (busy || items.length === 0) return;
    setBusy(true);
    setMoreError(false);
    const res = await loadActivity(caseId, items[items.length - 1].at);
    setBusy(false);
    if (!res.ok) {
      setMoreError(true);
      return;
    }
    // The server cursor is inclusive, so a full page may only repeat what is already shown.
    const merged = mergeActivity(items, res.value);
    setMore(res.value.length >= ACTIVITY_PAGE && merged.length > items.length);
    setItems(merged);
  }

  if (status === 'loading') return <p role="status" className="text-sm text-muted-foreground">{text.activity.loading}</p>;
  if (status === 'error') {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
        {text.activity.loadError}{' '}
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
    );
  }

  // Hidden items (other path's milestones) can fill a page, so "Show more" may be all there is.
  const groups = groupByDay(visibleActivity(items, path), locale);
  if (groups.length === 0 && !more) return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{text.activity.empty}</p>;

  return (
    <div aria-label={text.activity.label} className="space-y-5">
      {groups.map((group) => (
        <section key={group.day} aria-label={group.day} className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.day}</h3>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
            {group.items.map((item) => {
              const line = activityLine(item, text.activity, stageLabels, locale);
              const Icon = ICONS[item.kind];
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-charcoal">{line.title}</p>
                    {line.detail && <p className="whitespace-pre-line break-words text-muted-foreground">{line.detail}</p>}
                  </div>
                  <Link href={activityHref(item.link, locale)} className="shrink-0 text-xs font-semibold text-primary">{text.activity.open}</Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {moreError && <p role="alert" className="text-sm text-red-700">{text.activity.loadError}</p>}
      {more && (
        <button type="button" onClick={showMore} disabled={busy} className="text-sm font-semibold text-primary disabled:opacity-50">
          {busy ? text.loadingOlder : text.activity.showMore}
        </button>
      )}
    </div>
  );
}
