import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { lastUpdated, recentActivity } from '@/lib/portal/case-info';
import { buildMilestones, pendingActions, progressCount } from '@/lib/portal/milestones';
import { documentActions, documentActivity, documentCounts, type PortalCaseDocuments } from '@/lib/portal/documents';
import { formatDay } from '@/lib/portal/model';
import type { MilestoneStatus, PortalData, PortalEb3 } from '@/lib/portal/types';
import { StatusBadge } from '@/components/portal/StatusBadge';
import { ExploreServices } from './ExploreServices';
import { NextActions } from './NextActions';
import { OtherServices } from './OtherServices';
import { ProgressCard } from './ProgressCard';
import { RecentActivity } from './RecentActivity';
import { StatCards } from './StatCards';

export function Overview({
  eb3,
  data,
  locale,
  calendlyUrl,
  documents = null,
}: {
  eb3: PortalEb3;
  data: PortalData;
  locale: PortalLocale;
  calendlyUrl: string;
  documents?: PortalCaseDocuments | null;
}) {
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;
  const milestones = buildMilestones(eb3);
  const { done, total } = progressCount(milestones);
  // A closed case asks nothing of the client, so a leftover action flag must not nag.
  const pending = eb3.stage === 'cancelled' ? [] : pendingActions(milestones);
  const docText = copy.documents;
  const docActions = documents && eb3.stage !== 'cancelled' ? documentActions(documents) : [];
  const activity = [
    ...recentActivity(eb3, text.activity, copy.eb3Stage, 50),
    ...(documents ? documentActivity(documents, docText.activity, locale) : []),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
  const name = data.clients[0]?.first_name;
  const updated = formatDay(lastUpdated(eb3), locale);
  const badge: { status: MilestoneStatus; label: string } =
    eb3.stage === 'cancelled' ? { status: 'not_applicable', label: text.badge.cancelled }
    : eb3.stage === 'on_hold' ? { status: 'on_hold', label: text.badge.hold }
    : total > 0 && done === total ? { status: 'completed', label: text.badge.completed }
    : { status: 'current', label: text.badge.active };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{name ? text.welcome(name) : text.eb3Application}</h1>
          <StatusBadge status={badge.status} label={badge.label} />
        </div>
        <p className="text-muted-foreground">{text.intro}</p>
        {updated && <p className="text-xs text-muted-foreground">{text.lastUpdated(updated)}</p>}
      </header>
      <ProgressCard eb3={eb3} milestones={milestones} text={text} stageLabels={copy.eb3Stage} />
      <StatCards
        eb3={eb3}
        pending={pending.length + docActions.length}
        text={text}
        stageLabels={copy.eb3Stage}
        documentsReceived={documents ? documentCounts(documents.requests).received : undefined}
        documentsLabel={docText.stat}
        familyHref={`/${locale}/portal/family`}
      />
      <NextActions
        items={pending}
        text={text}
        stageLabels={copy.eb3Stage}
        caseHref={`/${locale}/portal/case`}
        documents={docActions}
        documentsHref={`/${locale}/portal/documents`}
        docText={docText}
        locale={locale}
      />
      <RecentActivity items={activity} text={text} locale={locale} />
      <OtherServices data={data} copy={copy} locale={locale} />
      <ExploreServices data={data} copy={copy} text={text} locale={locale} calendlyUrl={calendlyUrl} />
    </div>
  );
}
