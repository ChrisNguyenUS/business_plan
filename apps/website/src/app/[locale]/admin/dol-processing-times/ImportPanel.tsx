'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { previewDolTimes, publishDolTimes, type DolPreview } from './actions';
import { dateLabel, monthLabel } from '@/lib/dol-times/format';
import type { DolChange } from '@/lib/dol-times/diff';

const fmtMonth = (ym: string | null) => (ym ? monthLabel(ym, 'vi') : '—');

function changeText(c: DolChange): string {
  const v = (x: DolChange['from']) => (x === null ? '—' : typeof x === 'number' ? `${x} ngày` : fmtMonth(x));
  return `${c.key}: ${v(c.from)} → ${v(c.to)}`;
}

export default function ImportPanel() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<DolPreview | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function runPreview() {
    setMessage(null);
    startTransition(async () => setPreview(await previewDolTimes(text)));
  }

  function runPublish() {
    startTransition(async () => {
      const r = await publishDolTimes(text);
      if (r.ok) {
        setMessage({ ok: true, text: `Đã đăng số liệu tới ${dateLabel(r.permAsOf, 'vi')}.` });
        setPreview(null);
        setText('');
        router.refresh();
      } else {
        setMessage({ ok: false, text: r.error });
      }
    });
  }

  return (
    <section className="rounded-xl border border-border bg-white p-5">
      <h2 className="text-base font-semibold text-charcoal mb-4">Dán số liệu DOL</h2>

      <label className="block text-sm font-medium text-charcoal mb-1" htmlFor="dol-text">Chữ của trang processingtimes</label>
      <textarea id="dol-text" value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }}
        rows={8} spellCheck={false}
        className="w-full rounded-lg border border-border px-3 py-2 font-mono text-xs"
        placeholder="Processing Times Update Schedule …" />

      <button type="button" onClick={runPreview} disabled={pending || !text.trim()}
        className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {pending && !preview ? 'Đang đọc…' : 'Xem trước'}
      </button>

      {preview && !preview.ok && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium mb-1">Không đọc được, chưa lưu gì:</p>
          <ul className="list-disc pl-5 space-y-0.5">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {preview?.ok && (
        <div className="mt-5 border-t border-border pt-5 text-sm">
          <p>
            Số liệu PERM tới <strong className="font-mono">{dateLabel(preview.snapshot.permAsOf, 'vi')}</strong>
            {' · '}PWD tới <strong className="font-mono">{dateLabel(preview.snapshot.pwdAsOf, 'vi')}</strong>
            {preview.replaces && (
              <span className="ml-2 text-amber-700">
                (bản {preview.replaces === 'published' ? 'đã đăng' : 'nháp'} cùng ngày sẽ bị thay)
              </span>
            )}
          </p>
          <p className="mt-2">
            PERM trung bình: <span className="font-mono">{preview.snapshot.permDays.d30}</span> ngày (30 ngày) ·{' '}
            <span className="font-mono">{preview.snapshot.permDays.d90}</span> (90) ·{' '}
            <span className="font-mono">{preview.snapshot.permDays.d180}</span> (180)
          </p>

          <table className="mt-3 w-full max-w-md text-xs">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-1">PWD</th><th className="py-1">OEWS</th><th className="py-1">Không OEWS</th></tr>
            </thead>
            <tbody>
              {preview.snapshot.pwdQueues.map((q) => (
                <tr key={q.queue} className="border-t border-border">
                  <td className="py-1 font-mono">{q.queue}</td>
                  <td className="py-1">{fmtMonth(q.oews)}</td>
                  <td className="py-1">{fmtMonth(q.nonOews)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="mt-3 text-xs text-muted-foreground">
            PWD loại PERM còn tồn:{' '}
            {(preview.snapshot.pwdBacklog.PERM ?? []).map((r) => `${fmtMonth(r.month)} ${r.remaining.toLocaleString('vi-VN')}`).join(' · ')}
          </p>

          <h3 className="mt-4 mb-1 font-semibold text-charcoal">
            {preview.previousAsOf
              ? `Thay đổi so với bản ${dateLabel(preview.previousAsOf, 'vi')}: ${preview.changes.length}`
              : 'Chưa có bản trước để so sánh'}
          </h3>
          {preview.changes.length > 0 && (
            <ul className="font-mono text-xs space-y-0.5">{preview.changes.map((c) => <li key={c.key}>{changeText(c)}</li>)}</ul>
          )}

          <button type="button" onClick={runPublish} disabled={pending}
            className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {pending ? 'Đang lưu…' : 'Đăng'}
          </button>
        </div>
      )}

      {message && (
        <p role="status" className={`mt-4 text-sm ${message.ok ? 'text-primary' : 'text-red-700'}`}>{message.text}</p>
      )}
    </section>
  );
}
