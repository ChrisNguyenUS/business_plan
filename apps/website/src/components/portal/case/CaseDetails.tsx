'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { buildMilestones } from '@/lib/portal/milestones';
import type { PortalEb3 } from '@/lib/portal/types';
import { CaseInfoPanel } from './CaseInfoPanel';
import { CaseSummary } from './CaseSummary';
import { EmploymentPanel } from './EmploymentPanel';
import { MilestoneTimeline } from './MilestoneTimeline';

const TABS = ['progress', 'employment', 'info'] as const;
type Tab = (typeof TABS)[number];

export function CaseDetails({ eb3, locale }: { eb3: PortalEb3; locale: PortalLocale }) {
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;
  const [tab, setTab] = useState<Tab>('progress');
  const milestones = buildMilestones(eb3);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.navCase} – EB-3</h1>
      <div role="tablist" aria-label={text.tabs.label} className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`case-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={tab === key ? `case-panel-${key}` : undefined}
            onClick={() => setTab(key)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-charcoal'}`}
          >
            {text.tabs[key]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`case-panel-${tab}`} aria-labelledby={`case-tab-${tab}`}>
        {tab === 'progress' && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <MilestoneTimeline milestones={milestones} text={text} stageLabels={copy.eb3Stage} locale={locale} />
            <CaseSummary eb3={eb3} text={text} locale={locale} />
          </div>
        )}
        {tab === 'employment' && <EmploymentPanel eb3={eb3} text={text} locale={locale} />}
        {tab === 'info' && <CaseInfoPanel eb3={eb3} text={text} locale={locale} />}
      </div>
    </div>
  );
}
