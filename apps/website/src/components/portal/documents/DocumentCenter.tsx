'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { documentCounts, receivedItems, todayIso, toSubmitGroups, type PortalCaseDocuments, type PortalDocRequest } from '@/lib/portal/documents';
import { DocumentSummary } from './DocumentSummary';
import { ReceivedList } from './ReceivedList';
import { ToSubmitList } from './ToSubmitList';
import { UploadDialog } from './UploadDialog';

type Tab = 'submit' | 'received';

export function DocumentCenter({
  doc,
  locale,
  onChanged,
  today = todayIso(),
}: {
  doc: PortalCaseDocuments;
  locale: PortalLocale;
  onChanged: () => void;
  today?: string;
}) {
  const text = PORTAL_COPY[locale].documents;
  const [tab, setTab] = useState<Tab>('submit');
  const [dialog, setDialog] = useState<{ request: PortalDocRequest | null } | null>(null);
  const tabs: { key: Tab; label: string }[] = [
    { key: 'submit', label: text.tabs.toSubmit },
    { key: 'received', label: text.tabs.received },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">{text.title}</h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </header>
      <DocumentSummary counts={documentCounts(doc.requests)} text={text} />
      {doc.requests.length === 0 && <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyAll}</p>}
      <div role="tablist" aria-label={text.tabs.label} className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`documents-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={tab === t.key ? `documents-panel-${t.key}` : undefined}
            onClick={() => setTab(t.key)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? 'border-primary text-primary' : 'border-transparent text-charcoal hover:text-primary'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`documents-panel-${tab}`} aria-labelledby={`documents-tab-${tab}`} className="space-y-4">
        {tab === 'submit' ? (
          <ToSubmitList groups={toSubmitGroups(doc)} text={text} locale={locale} today={today} onUpload={(request) => setDialog({ request })} />
        ) : (
          <ReceivedList items={receivedItems(doc)} text={text} locale={locale} onUpload={(request) => setDialog({ request })} />
        )}
        <button
          type="button"
          onClick={() => setDialog({ request: null })}
          className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-primary hover:bg-teal-light"
        >
          {text.uploadOther}
        </button>
      </div>
      {dialog && (
        <UploadDialog
          target={{ kind: 'eb3', caseId: doc.eb3_case_id, people: doc.people }}
          request={dialog.request}
          locale={locale}
          onClose={() => setDialog(null)}
          onUploaded={onChanged}
        />
      )}
    </div>
  );
}
