'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import { activityLine, loadActivity, visibleActivity, type PortalActivity } from '@/lib/portal/messages';
import { formatDay } from '@/lib/portal/model';
import type { Eb3Path, Eb3Stage } from '@/lib/portal/types';

type State = { status: 'loading' } | { status: 'ready'; items: PortalActivity[] } | { status: 'error' };

/** The newest five updates from the case activity feed; the Messages page has the full list. */
export function RecentActivity({
  caseId, path, locale, text, msg, stageLabels,
}: { caseId: string; path: Eb3Path; locale: PortalLocale; text: Eb3PortalCopy; msg: MessagesCopy; stageLabels: Record<Eb3Stage, string> }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    loadActivity(caseId)
      .then((res) => {
        if (alive) setState(res.ok ? { status: 'ready', items: res.value } : { status: 'error' });
      })
      .catch(() => {
        if (alive) setState({ status: 'error' });
      });
    return () => {
      alive = false;
    };
  }, [caseId]);

  const items = state.status === 'ready' ? visibleActivity(state.items, path).slice(0, 5) : [];

  return (
    <section aria-label={text.activity.title} aria-busy={state.status === 'loading'} className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-charcoal">{text.activity.title}</h2>
        <Link href={`/${locale}/portal/messages?tab=activity`} className="text-sm font-semibold text-primary">{msg.activity.seeAll}</Link>
      </div>
      {state.status === 'error' && <p className="mt-2 text-sm text-muted-foreground">{msg.activity.loadError}</p>}
      {state.status === 'ready' && items.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{text.activity.empty}</p>}
      {items.length > 0 && (
        <ul className="mt-3 space-y-3">
          {items.map((item) => {
            const line = activityLine(item, msg.activity, stageLabels, locale);
            return (
              <li key={item.id} className="text-sm">
                <p className="text-xs text-muted-foreground">{formatDay(item.at, locale)}</p>
                <p className="font-medium text-charcoal">{line.title}</p>
                {line.detail && <p className="whitespace-pre-line break-words text-muted-foreground">{line.detail}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
