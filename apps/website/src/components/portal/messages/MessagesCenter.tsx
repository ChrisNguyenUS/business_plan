// apps/website/src/components/portal/messages/MessagesCenter.tsx
'use client';

import Link from 'next/link';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import type { Eb3Path } from '@/lib/portal/types';
import { ActivityList } from './ActivityList';
import { Conversation } from './Conversation';

export function MessagesCenter({
  caseId, path, closed, tab, locale, onRead,
}: { caseId: string; path: Eb3Path; closed: boolean; tab: 'conversation' | 'activity'; locale: PortalLocale; onRead: () => void }) {
  const copy = PORTAL_COPY[locale];
  const text = copy.messages;
  const base = `/${locale}/portal/messages`;
  const tabClass = (active: boolean) =>
    `-mb-px border-b-2 px-3 py-2 text-sm font-medium ${active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-charcoal'}`;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.title}</h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </header>
      <nav aria-label={text.tabsLabel} className="flex gap-1 border-b border-border">
        <Link href={base} aria-current={tab === 'conversation' ? 'page' : undefined} className={tabClass(tab === 'conversation')}>
          {text.tabConversation}
        </Link>
        <Link href={`${base}?tab=activity`} aria-current={tab === 'activity' ? 'page' : undefined} className={tabClass(tab === 'activity')}>
          {text.tabActivity}
        </Link>
      </nav>
      {tab === 'conversation' ? (
        <Conversation key={caseId} threadId={caseId} kind="eb3" closed={closed} locale={locale} text={text} onRead={onRead} />
      ) : (
        <ActivityList caseId={caseId} path={path} locale={locale} text={text} stageLabels={copy.eb3Stage} />
      )}
    </div>
  );
}
