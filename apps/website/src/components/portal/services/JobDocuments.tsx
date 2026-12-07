'use client';

import { useEffect, useState } from 'react';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { canUpload, docTitle, fileTypeLabel, formatFileSize, isOverdue, todayIso } from '@/lib/portal/documents';
import { jobDocsDone, jobDocsFromManna, jobDocsToSubmit, loadJobDocuments, type PortalJobDocRequest, type PortalJobDocuments } from '@/lib/portal/job-documents';
import { formatDay } from '@/lib/portal/model';
import { DocStatusBadge } from '../documents/DocStatusBadge';
import { FileActions } from '../documents/ReceivedList';
import { UploadDialog } from '../documents/UploadDialog';

type State = { status: 'loading' } | { status: 'ready'; doc: PortalJobDocuments } | { status: 'error' };
type Dialog = { request: PortalJobDocRequest | null } | null;

/** One service's documents: what the client owes, what is done, and what Manna sent. Loads itself, like Conversation. */
export function JobDocuments({ jobId, locale, copy, onChanged }: { jobId: string; locale: PortalLocale; copy: PortalCopy; onChanged: () => void }) {
  const text = copy.documents;
  const page = copy.servicesPage;
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [openError, setOpenError] = useState(false);
  const today = todayIso();

  useEffect(() => {
    let alive = true;
    loadJobDocuments(jobId).then((doc) => {
      if (!alive) return;
      setState((prev) => (doc ? { status: 'ready', doc } : prev.status === 'ready' ? prev : { status: 'error' }));
    });
    return () => {
      alive = false;
    };
  }, [jobId, tick]);

  function changed() {
    setTick((n) => n + 1);
    onChanged();
  }

  const meta = (f: PortalJobDocRequest['files'][number]) =>
    [fileTypeLabel(f.mime_type), formatFileSize(f.size_bytes), text.uploadedOn(formatDay(f.created_at, locale) ?? f.created_at), f.uploaded_by_staff ? text.byManna : text.byYou].join(' · ');

  const row = (r: PortalJobDocRequest, upload: boolean) => {
    const title = docTitle(r, locale);
    const due = r.due_on ? formatDay(r.due_on, locale) : null;
    const late = isOverdue(r.due_on, today);
    const info = r.files[0] ? meta(r.files[0]) : null;
    return (
      <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-charcoal">{title}</p>
            {r.direction === 'from_manna' ? (
              <DocStatusBadge status="uploaded" label={text.sentByManna} />
            ) : (
              <DocStatusBadge status={r.status} label={text.status[r.status]} />
            )}
          </div>
          {due && r.direction === 'to_client' && upload && (
            <p className={`text-xs ${late ? 'font-medium text-red-600' : 'text-muted-foreground'}`}>{late ? text.overdue(due) : text.dueOn(due)}</p>
          )}
          {r.review_note && r.status === 'action_required' && (
            <p className="whitespace-pre-line rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
              <span className="font-medium">{text.fixReason}: </span>
              {r.review_note}
            </p>
          )}
          {r.instructions && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">
              <span className="font-medium text-charcoal">{text.instructions}: </span>
              {r.instructions}
            </p>
          )}
          {info && <p className="text-xs text-muted-foreground">{info}</p>}
          {r.files.length > 1 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">{text.olderVersions(r.files.length - 1)}</summary>
              <ul className="mt-1 space-y-1">
                {r.files.slice(1).map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2">
                    <span>{meta(f)}</span>
                    <FileActions file={f} title={title} text={text} onError={() => setOpenError(true)} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.files[0] && <FileActions file={r.files[0]} title={title} text={text} onError={() => setOpenError(true)} />}
          {upload && canUpload(r) && (
            <button
              type="button"
              onClick={() => setDialog({ request: r })}
              aria-label={`${r.files.length > 0 ? text.uploadNew : text.upload}: ${title}`}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
            >
              {r.files.length > 0 ? text.uploadNew : text.upload}
            </button>
          )}
        </div>
      </li>
    );
  };

  const group = (label: string, items: PortalJobDocRequest[], upload: boolean) =>
    items.length === 0 ? null : (
      <section aria-label={label} className="space-y-1">
        <h3 className="text-sm font-semibold text-charcoal">{label}</h3>
        <ul className="divide-y divide-border">{items.map((r) => row(r, upload))}</ul>
      </section>
    );

  return (
    <div className="space-y-4">
      {state.status === 'loading' && <p role="status" className="text-sm text-muted-foreground">{page.docsLoading}</p>}
      {state.status === 'error' && (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          {text.loadError}{' '}
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' });
              setTick((n) => n + 1);
            }}
            className="font-semibold underline"
          >
            {text.retry}
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          {openError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{text.openError}</p>}
          {state.doc.requests.length === 0 && <p className="text-sm text-muted-foreground">{page.docsEmpty}</p>}
          {group(page.docsToSubmit, jobDocsToSubmit(state.doc), true)}
          {group(page.docsDone, jobDocsDone(state.doc), false)}
          {group(page.docsFromManna, jobDocsFromManna(state.doc), false)}
          <button type="button" onClick={() => setDialog({ request: null })} className="text-sm font-semibold text-primary">
            {page.addDocument}
          </button>
        </>
      )}
      {dialog && (
        <UploadDialog
          target={{ kind: 'job', jobId }}
          request={dialog.request}
          locale={locale}
          onClose={() => {
            setDialog(null);
            setTick((n) => n + 1);
          }}
          onUploaded={changed}
        />
      )}
    </div>
  );
}
