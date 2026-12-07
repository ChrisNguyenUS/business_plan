'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { ACCEPT_FILES, checkUpload, docTitle, type PortalDocRequest, type PortalPerson } from '@/lib/portal/documents';
import { addOtherDocument, addOtherJobDocument, uploadDocument, uploadJobDocument } from '@/lib/portal/document-upload';
import { supabase } from '@/lib/supabase';

export type UploadTarget = { kind: 'eb3'; caseId: string; people: PortalPerson[] } | { kind: 'job'; jobId: string };

/** request === null: the client adds an "Other" document, then uploads into it. */
export function UploadDialog({
  target,
  request,
  locale,
  onClose,
  onUploaded,
}: {
  target: UploadTarget;
  request: Pick<PortalDocRequest, 'id' | 'title_en' | 'title_vi'> | null;
  locale: PortalLocale;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const text = PORTAL_COPY[locale].documents;
  const t = text.dialog;
  const ids = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const title = request ? t.title(docTitle(request, locale)) : t.otherTitle;

  function close() {
    if (busy) return;
    if (createdId && !done) onUploaded();
    onClose();
  }

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  function pick(next: File | undefined) {
    if (!next) return;
    const checked = checkUpload(next);
    setDone(false);
    if (!checked.ok) {
      setFile(null);
      setError(t.errors[checked.reason]);
      return;
    }
    setError(null);
    setFile(next);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (!file) return setError(t.errors.nofile);
    let requestId = request?.id ?? createdId;
    let name = '';
    let person = '';
    if (!requestId) {
      name = String(form.get('name') ?? '').trim();
      if (name === '') return setError(t.errors.name);
      person = target.kind === 'eb3' ? String(form.get('person') ?? '') : '';
    }
    setBusy(true);
    setError(null);
    let step: 'add' | 'upload' = 'upload';
    try {
      if (!requestId) {
        step = 'add';
        requestId =
          target.kind === 'eb3'
            ? await addOtherDocument(supabase, { caseId: target.caseId, dependentId: person === '' ? null : person, title: name })
            : await addOtherJobDocument(supabase, { jobId: target.jobId, title: name });
        if (!requestId) return setError(t.errors.add);
        setCreatedId(requestId);
        step = 'upload';
      }
      const comment = String(form.get('comment') ?? '');
      const result =
        target.kind === 'eb3'
          ? await uploadDocument(supabase, { caseId: target.caseId, requestId, file, comment })
          : await uploadJobDocument(supabase, { jobId: target.jobId, requestId, file, comment });
      if (!result.ok) return setError(t.errors[result.reason]);
      setDone(true);
      setFile(null);
      onUploaded();
    } catch {
      setError(step === 'add' ? t.errors.add : t.errors.upload);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-4 sm:items-center" onClick={close}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        className="w-full max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl outline-none"
      >
        <h2 id={`${ids}-title`} className="text-lg font-semibold text-charcoal">{title}</h2>
        <form onSubmit={submit} className="mt-4 space-y-4">
          {!request && !createdId && (
            <>
              <div className="space-y-1">
                <label htmlFor={`${ids}-name`} className="text-sm font-medium text-charcoal">{t.name}</label>
                <input id={`${ids}-name`} name="name" maxLength={200} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
              </div>
              {target.kind === 'eb3' && (
              <div className="space-y-1">
                <label htmlFor={`${ids}-person`} className="text-sm font-medium text-charcoal">{t.person}</label>
                <select id={`${ids}-person`} name="person" className="w-full rounded-lg border border-border px-3 py-2 text-sm">
                  {target.people.map((p) => (
                    <option key={p.id ?? 'principal'} value={p.id ?? ''}>{p.name || text.relation[p.relation]}</option>
                  ))}
                </select>
              </div>
              )}
            </>
          )}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
            className="rounded-xl border border-dashed border-border p-4 text-center text-sm"
          >
            <label className="cursor-pointer font-semibold text-primary">
              {t.choose}
              <input type="file" accept={ACCEPT_FILES} className="sr-only" aria-label={t.choose} onChange={(e) => pick(e.target.files?.[0])} />
            </label>{' '}
            <span className="text-muted-foreground">{t.drop}</span>
            <p className="mt-1 text-xs text-muted-foreground">{t.rules}</p>
            {file && <p className="mt-2 truncate font-medium text-charcoal">{file.name}</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor={`${ids}-comment`} className="text-sm font-medium text-charcoal">{t.comment}</label>
            <textarea id={`${ids}-comment`} name="comment" rows={2} maxLength={1000} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          {done && <p role="status" className="rounded-lg bg-green-50 p-2 text-sm text-green-700">{t.success}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} disabled={busy} className="rounded-lg px-3 py-2 text-sm font-medium text-charcoal hover:bg-muted">{t.cancel}</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
              {busy ? t.uploading : t.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
