'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Eb3StageTimes } from '@/lib/services/eb3-timing';
import { saveStageTimes } from './actions';

const STAGES = [
  { label: 'Mở hồ sơ', min: 'prep_min', max: 'prep_max' },
  { label: 'I-140', min: 'i140_min', max: 'i140_max' },
  { label: 'NVC và phỏng vấn', min: 'nvc_min', max: 'nvc_max' },
] as const;

export default function StageTimesForm({ times }: { times: Eb3StageTimes }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(times).map(([k, v]) => [k, String(v)])));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const field = (key: string, label: string, type = 'number') => (
    <Input type={type} min={0} max={120} aria-label={label} value={draft[key]} onChange={(e) => { setMessage(null); setDraft((d) => ({ ...d, [key]: e.target.value })); }} className="rounded-lg bg-white" />
  );

  return (
    <form
      className="mt-10 rounded-xl border border-border bg-white p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const res = await saveStageTimes(draft);
            setMessage(res.ok ? { ok: true, text: 'Đã lưu.' } : { ok: false, text: res.errors.join(' ') });
          } catch {
            setMessage({ ok: false, text: 'Lưu không thành công. Kiểm tra mạng rồi thử lại.' });
          }
        });
      }}
    >
      <h2 className="text-lg font-semibold text-charcoal">Thời gian từng giai đoạn (tháng)</h2>
      <p className="mb-4 mt-1 text-sm text-muted-foreground">PWD, PERM và hàng chờ visa tự lấy từ trang DOL và Visa Bulletin, không nhập ở đây.</p>
      <div className="grid gap-3">
        {STAGES.map((s) => (
          <div key={s.label} className="grid grid-cols-[minmax(0,1fr)_80px_auto_80px] items-center gap-3 text-sm sm:max-w-md">
            <span className="font-medium">{s.label}</span>
            {field(s.min, `${s.label}, ít nhất`)}
            <span>đến</span>
            {field(s.max, `${s.label}, nhiều nhất`)}
          </div>
        ))}
        <div className="grid grid-cols-[minmax(0,1fr)_180px] items-center gap-3 text-sm sm:max-w-md">
          <span className="font-medium">Ngày kiểm tra số liệu</span>
          {field('as_of', 'Ngày kiểm tra số liệu', 'date')}
        </div>
      </div>
      {message && <p role="status" className={`mt-4 text-sm ${message.ok ? 'text-primary' : 'text-red-800'}`}>{message.text}</p>}
      <Button type="submit" disabled={pending} className="mt-5 rounded-full bg-primary text-white hover:bg-teal-dark">{pending ? 'Đang lưu...' : 'Lưu thời gian'}</Button>
    </form>
  );
}
