'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { previewBulletin, publishBulletin, type PreviewResult } from './actions';
import { CATEGORY_LABELS, COUNTRY_LABELS } from '@/lib/visa-bulletin/categories';
import { monthKey } from '@/lib/visa-bulletin/format';

const CHART_SHORT = { final_action: 'FA', dates_for_filing: 'DFF' } as const;
const MAX_CHANGES = 60;

export default function ImportPanel() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [corrections, setCorrections] = useState('');
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [family, setFamily] = useState('');
  const [employment, setEmployment] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileNote(`Đang đọc ${file.name}…`);
    try {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const { text: extracted } = await extractText(pdf, { mergePages: true });
      setText(extracted);
      setPreview(null);
      setFileNote(`Đã lấy chữ từ ${file.name} (${extracted.length.toLocaleString()} ký tự).`);
    } catch {
      setFileNote(`Không đọc được ${file.name}. Thử chép chữ từ trang bulletin rồi dán vào.`);
    }
  }

  function runPreview() {
    setMessage(null);
    startTransition(async () => {
      const r = await previewBulletin(text, corrections);
      setPreview(r);
      if (r.ok) {
        setSourceUrl(r.existing?.source_url ?? r.suggestedSourceUrl);
        setFamily(r.existing?.uscis_family_chart ?? '');
        setEmployment(r.existing?.uscis_employment_chart ?? '');
      }
    });
  }

  function runPublish() {
    startTransition(async () => {
      const r = await publishBulletin({ text, correctionsText: corrections, sourceUrl, uscisFamilyChart: family, uscisEmploymentChart: employment });
      if (r.ok) {
        setMessage({ ok: true, text: `Đã đăng bulletin tháng ${monthKey(r.month)}.` });
        setPreview(null);
        setText('');
        setCorrections('');
        setFileNote(null);
        router.refresh();
      } else {
        setMessage({ ok: false, text: r.error });
      }
    });
  }

  return (
    <section className="rounded-xl border border-border bg-white p-5">
      <h2 className="text-base font-semibold text-charcoal mb-4">Nhập bulletin</h2>

      <label className="block text-sm font-medium text-charcoal mb-1" htmlFor="vb-file">File PDF</label>
      <input id="vb-file" type="file" accept="application/pdf,.pdf" onChange={(e) => onFile(e.target.files?.[0])}
        className="block text-sm mb-1" />
      {fileNote && <p className="text-xs text-muted-foreground mb-3">{fileNote}</p>}

      <label className="block text-sm font-medium text-charcoal mt-3 mb-1" htmlFor="vb-text">Hoặc dán chữ của bulletin</label>
      <textarea id="vb-text" value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }}
        rows={6} spellCheck={false}
        className="w-full rounded-lg border border-border px-3 py-2 font-mono text-xs"
        placeholder="Visa Bulletin For January 2027 …" />

      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-muted-foreground">Sửa lỗi đánh máy trong bulletin (ít khi cần)</summary>
        <p className="text-xs text-muted-foreground mt-2 mb-1">
          Mỗi dòng một cặp SAI=ĐÚNG, ví dụ <code>15UL24=15JUL24</code>. Chỉ điền sau khi đã đối chiếu bản gốc.
        </p>
        <textarea value={corrections} onChange={(e) => { setCorrections(e.target.value); setPreview(null); }}
          rows={2} spellCheck={false} className="w-full rounded-lg border border-border px-3 py-2 font-mono text-xs" />
      </details>

      <button type="button" onClick={runPreview} disabled={pending || !text.trim()}
        className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {pending && !preview ? 'Đang đọc…' : 'Xem trước'}
      </button>

      {preview && !preview.ok && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium mb-1">Không đọc được bulletin, chưa lưu gì:</p>
          <ul className="list-disc pl-5 space-y-0.5">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {preview?.ok && (
        <div className="mt-5 border-t border-border pt-5">
          <p className="text-sm">
            Tháng <strong className="font-mono">{monthKey(preview.month)}</strong> · {preview.summary.cells} ô ·
            FA {preview.summary.final_action.family}+{preview.summary.final_action.employment} ·
            DFF {preview.summary.dates_for_filing.family}+{preview.summary.dates_for_filing.employment}
            {preview.existing && (
              <span className="ml-2 text-amber-700">
                (tháng này đã có, bản {preview.existing.status === 'published' ? 'đã đăng' : 'nháp'} sẽ bị thay)
              </span>
            )}
          </p>

          <h3 className="mt-4 mb-2 text-sm font-semibold text-charcoal">
            {preview.previousMonth
              ? `Thay đổi so với ${monthKey(preview.previousMonth)}: ${preview.changes.length} ô`
              : 'Chưa có tháng trước để so sánh'}
          </h3>
          {preview.changes.length > 0 && (
            <div className="max-h-72 overflow-auto rounded border border-border">
              <table className="w-full text-xs">
                <tbody>
                  {preview.changes.slice(0, MAX_CHANGES).map((c) => (
                    <tr key={`${c.chart}${c.category}${c.country}`} className="border-t border-border first:border-t-0">
                      <td className="px-2 py-1 font-mono">{CHART_SHORT[c.chart]}</td>
                      <td className="px-2 py-1">{CATEGORY_LABELS[c.category].code} {CATEGORY_LABELS[c.category].vi}</td>
                      <td className="px-2 py-1">{COUNTRY_LABELS[c.country].vi}</td>
                      <td className="px-2 py-1 font-mono">{c.from ?? '—'} → {c.to ?? '—'}</td>
                      <td className={`px-2 py-1 text-right ${c.direction === 'backward' || c.direction === 'from_current' ? 'text-red-700' : 'text-primary'}`}>
                        {c.days !== null ? `${c.days > 0 ? '+' : ''}${c.days} ngày` : c.direction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.changes.length > MAX_CHANGES && (
                <p className="px-2 py-1 text-xs text-muted-foreground">… và {preview.changes.length - MAX_CHANGES} ô khác</p>
              )}
            </div>
          )}

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="block font-medium text-charcoal mb-1">USCIS cho diện gia đình dùng bảng</span>
              <select value={family} onChange={(e) => setFamily(e.target.value)} className="w-full rounded border border-border px-2 py-1.5">
                <option value="">Chưa biết</option>
                <option value="final_action">Final Action</option>
                <option value="dates_for_filing">Dates for Filing</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="block font-medium text-charcoal mb-1">USCIS cho diện việc làm dùng bảng</span>
              <select value={employment} onChange={(e) => setEmployment(e.target.value)} className="w-full rounded border border-border px-2 py-1.5">
                <option value="">Chưa biết</option>
                <option value="final_action">Final Action</option>
                <option value="dates_for_filing">Dates for Filing</option>
              </select>
            </label>
            <label className="text-sm sm:col-span-2">
              <span className="block font-medium text-charcoal mb-1">Link bulletin gốc</span>
              <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className="w-full rounded border border-border px-2 py-1.5 font-mono text-xs" />
            </label>
          </div>

          <button type="button" onClick={runPublish} disabled={pending}
            className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {pending ? 'Đang lưu…' : `Đăng tháng ${monthKey(preview.month)}`}
          </button>
        </div>
      )}

      {message && (
        <p role="status" className={`mt-4 text-sm ${message.ok ? 'text-primary' : 'text-red-700'}`}>{message.text}</p>
      )}
    </section>
  );
}
