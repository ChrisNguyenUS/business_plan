'use client';

import { useState } from 'react';
import type { PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { canUpload, categoryName, docTitle, fileTypeLabel, formatFileSize, type PortalDocFile, type PortalDocRequest, type ReceivedItem } from '@/lib/portal/documents';
import { signedDocumentUrl } from '@/lib/portal/document-upload';
import { formatDay } from '@/lib/portal/model';
import { supabase } from '@/lib/supabase';
import { DocStatusBadge } from './DocStatusBadge';

export function FileActions({ file, title, text, onError }: { file: PortalDocFile; title: string; text: DocumentsCopy; onError: () => void }) {
  async function view() {
    // Opened synchronously inside the click so iOS Safari does not block it as a popup.
    const w = window.open('', '_blank');
    try {
      const url = await signedDocumentUrl(supabase, file.storage_path, null);
      if (!url) throw new Error('no url');
      if (w) {
        w.opener = null;
        w.location.href = url;
      } else window.location.assign(url);
    } catch {
      w?.close();
      onError();
    }
  }
  async function download() {
    try {
      const url = await signedDocumentUrl(supabase, file.storage_path, file.file_name);
      if (url) window.location.assign(url);
      else onError();
    } catch {
      onError();
    }
  }
  const btn = 'rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-muted';
  return (
    <span className="flex gap-2">
      <button type="button" className={btn} onClick={view} aria-label={`${text.view}: ${title}`}>{text.view}</button>
      <button type="button" className={btn} onClick={download} aria-label={`${text.download}: ${title}`}>{text.download}</button>
    </span>
  );
}

export function ReceivedList({
  items,
  text,
  locale,
  onUpload,
}: {
  items: ReceivedItem[];
  text: DocumentsCopy;
  locale: PortalLocale;
  onUpload: (request: PortalDocRequest) => void;
}) {
  const [error, setError] = useState(false);
  if (items.length === 0) return <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyReceived}</p>;
  const meta = (f: PortalDocFile) =>
    [fileTypeLabel(f.mime_type), formatFileSize(f.size_bytes), text.uploadedOn(formatDay(f.created_at, locale) ?? f.created_at), f.uploaded_by_staff ? text.byManna : text.byYou].join(' · ');
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{text.openError}</p>}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
        {items.map(({ request, person, current, older }) => {
          const title = docTitle(request, locale);
          return (
            <li key={request.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-charcoal">{title}</p>
                    {request.direction === 'from_manna' ? (
                      <DocStatusBadge status="uploaded" label={text.sentByManna} />
                    ) : (
                      <DocStatusBadge status={request.status} label={text.status[request.status]} />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{[person.name || text.relation[person.relation], categoryName(request, locale)].filter(Boolean).join(' · ')}</p>
                  <p className="text-xs text-muted-foreground">{current ? meta(current) : text.noFileNeeded}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {current && <FileActions file={current} title={title} text={text} onError={() => setError(true)} />}
                  {current && canUpload(request) && (
                    <button
                      type="button"
                      onClick={() => onUpload(request)}
                      aria-label={`${text.uploadNew}: ${title}`}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-teal-light"
                    >
                      {text.uploadNew}
                    </button>
                  )}
                </div>
              </div>
              {older.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">{text.olderVersions(older.length)}</summary>
                  <ul className="mt-2 space-y-2">
                    {older.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{meta(f)}</span>
                        <FileActions file={f} title={title} text={text} onError={() => setError(true)} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
