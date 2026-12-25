'use client';

import { useState, useTransition } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { toJobView, type Eb3JobInput, type Eb3JobRow, type Eb3JobStatus } from '@/lib/services/eb3-jobs';
import { US_STATE_NAMES } from '@/lib/services/eb3-state-names';
import { deleteEb3Job, saveEb3Job, setEb3JobStatus, type ActionResult } from './actions';

const STATUS: Record<Eb3JobStatus, string> = { open: 'Đang tuyển', soon: 'Sắp mở', closed: 'Đã đóng' };
const INDUSTRY = {
  food: 'Chế biến thực phẩm', restaurant: 'Nhà hàng', hotel: 'Khách sạn', manufacturing: 'Nhà máy, sản xuất',
  warehouse: 'Kho hàng, vận chuyển', farm: 'Nông trại', care: 'Chăm sóc người cao tuổi', other: 'Khác',
};
const ENGLISH = { none: 'Không yêu cầu', basic: 'Cơ bản', conversational: 'Giao tiếp được' };
const HOUSING = { none: 'Tự túc', help: 'Hỗ trợ tìm nhà', provided: 'Có chỗ ở' };

const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

type Draft = Omit<Eb3JobInput, 'wage_hourly' | 'openings' | 'sort_order'> & {
  wage_hourly: string; openings: string; sort_order: string;
};

const EMPTY: Draft = {
  title_vi: '', title_en: '', employer_name: '', city: '', state: '', industry: 'food', wage_hourly: '', english: 'none',
  housing: 'none', openings: '', status: 'open', image_url: null, logo_url: null, sort_order: '0', published: false,
};

const toDraft = ({ id, ...r }: Eb3JobRow): Draft => {
  void id;
  return { ...r, wage_hourly: r.wage_hourly?.toString() ?? '', openings: r.openings?.toString() ?? '', sort_order: String(r.sort_order) };
};

const FIELD = 'block text-sm font-medium text-charcoal space-y-1.5';
const SELECT = 'flex h-9 w-full rounded-lg border border-input bg-white px-3 text-base md:text-sm font-normal focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function JobsPanel({ rows }: { rows: Eb3JobRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();

  const run = (action: () => Promise<ActionResult>, done?: () => void) =>
    start(async () => {
      try {
        const res = await action();
        if (!res.ok) return setErrors(res.errors);
        setErrors([]);
        done?.();
        router.refresh();
      } catch {
        setErrors(['Lưu không thành công. Kiểm tra mạng rồi thử lại.']);
      }
    });

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [key]: value } } : e));

  const upload = async (key: 'image_url' | 'logo_url', file: File | undefined) => {
    if (!file) return;
    const ext = EXT[file.type];
    if (!ext || file.size > MAX_BYTES) return setErrors(['Ảnh phải là JPG, PNG hoặc WebP và nhỏ hơn 2 MB.']);
    setUploading(true);
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('eb3-jobs').upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) return setErrors([`Tải ảnh lên không được: ${error.message}`]);
    setErrors([]);
    set(key, supabase.storage.from('eb3-jobs').getPublicUrl(path).data.publicUrl);
  };

  const open = (id: string | null, draft: Draft) => {
    setErrors([]);
    setEditing({ id, draft });
  };

  const errorBox = errors.length > 0 && (
    <ul role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {errors.map((e) => <li key={e}>{e}</li>)}
    </ul>
  );

  if (editing) {
    const { id, draft: d } = editing;
    const input = (key: 'title_vi' | 'title_en' | 'employer_name' | 'city' | 'wage_hourly' | 'openings' | 'sort_order', label: string, placeholder = '') => (
      <label className={FIELD}>
        <span>{label}</span>
        <Input value={d[key] ?? ''} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} className="rounded-lg bg-white font-normal" />
      </label>
    );
    const select = <K extends 'industry' | 'english' | 'housing' | 'status'>(key: K, label: string, options: Record<Draft[K], string>) => (
      <label className={FIELD}>
        <span>{label}</span>
        <select value={d[key]} onChange={(e) => set(key, e.target.value as Draft[K])} className={SELECT}>
          {Object.entries<string>(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    );
    const image = (key: 'image_url' | 'logo_url', label: string, hint: string) => (
      <div className={FIELD}>
        <label htmlFor={`eb3-${key}`}>{label}</label>
        {d[key] && (
          <div className="flex items-center gap-3">
            <Image src={d[key]} alt="" width={120} height={80} className="h-20 w-30 rounded-lg bg-white object-contain" />
            <button type="button" className="text-sm text-red-700 hover:underline" onClick={() => set(key, null)}>Bỏ ảnh</button>
          </div>
        )}
        <input id={`eb3-${key}`} type="file" accept={Object.keys(EXT).join(',')} onChange={(e) => upload(key, e.target.files?.[0])} className="block w-full text-sm font-normal" />
        <p className="text-xs font-normal text-muted-foreground">{hint}</p>
      </div>
    );
    return (
      <form
        className="rounded-xl border border-border bg-white p-5 sm:p-6"
        onSubmit={(e) => { e.preventDefault(); run(() => saveEb3Job(id, { ...d }), () => setEditing(null)); }}
      >
        <h2 className="mb-4 text-lg font-semibold text-charcoal">{id ? 'Sửa công việc' : 'Thêm công việc'}</h2>
        {errorBox}
        <div className="grid gap-4 sm:grid-cols-2">
          {input('title_vi', 'Tên việc (tiếng Việt)', 'Phụ bếp nhà hàng')}
          {input('title_en', 'Tên việc (tiếng Anh)', 'Kitchen helper')}
          {input('employer_name', 'Chủ lao động')}
          {select('industry', 'Ngành', INDUSTRY)}
          {input('city', 'Thành phố (không bắt buộc)')}
          <label className={FIELD}>
            <span>Tiểu bang</span>
            <select value={d.state} onChange={(e) => set('state', e.target.value)} className={SELECT}>
              <option value="">Chọn...</option>
              {Object.entries(US_STATE_NAMES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </label>
          {input('wage_hourly', 'Lương mỗi giờ, USD (để trống nếu chưa có)', '15.50')}
          {input('openings', 'Số người cần tuyển (để trống nếu chưa rõ)')}
          {select('english', 'Tiếng Anh', ENGLISH)}
          {select('housing', 'Chỗ ở', HOUSING)}
          {select('status', 'Trạng thái', STATUS)}
          {input('sort_order', 'Thứ tự (số nhỏ hiện trước)')}
          {image('image_url', 'Ảnh công việc', 'Bỏ trống thì dùng ảnh minh họa theo ngành. JPG, PNG, WebP, dưới 2 MB.')}
          {image('logo_url', 'Logo chủ lao động', 'Bỏ trống thì hiện tên công ty bằng chữ.')}
        </div>
        <label className="mt-5 flex items-center gap-2 text-sm font-medium text-charcoal">
          <input type="checkbox" checked={d.published} onChange={(e) => set('published', e.target.checked)} className="h-4 w-4 accent-primary" />
          Hiện trên website
        </label>
        <div className="mt-6 flex gap-3">
          <Button type="submit" disabled={pending || uploading} className="rounded-full bg-primary text-white hover:bg-teal-dark">
            {uploading ? 'Đang tải ảnh...' : pending ? 'Đang lưu...' : 'Lưu'}
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={() => { setErrors([]); setEditing(null); }}>Hủy</Button>
        </div>
      </form>
    );
  }

  return (
    <>
      {errorBox}
      <Button onClick={() => open(null, EMPTY)} className="mb-4 gap-2 rounded-full bg-primary text-white hover:bg-teal-dark">
        <Plus className="h-4 w-4" /> Thêm công việc
      </Button>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-border bg-white p-6 text-sm text-muted-foreground">
          Chưa có công việc nào. Trang EB-3 đang mời khách nhắn Messenger để hỏi danh sách việc.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-white">
          {rows.map((r) => {
            const v = toJobView(r, 'vi');
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-semibold text-charcoal">{v.title}</p>
                  <p className="text-sm text-muted-foreground">{v.employer}, {v.place}{v.wage ? `, ${v.wage}/giờ` : ''}</p>
                </div>
                <span className={`text-sm ${r.published ? 'text-primary' : 'text-amber-700'}`}>{r.published ? 'Đang hiện' : 'Chưa hiện'}</span>
                <select
                  aria-label={`Trạng thái của ${v.title}`}
                  value={r.status}
                  disabled={pending}
                  onChange={(e) => run(() => setEb3JobStatus(r.id, e.target.value as Eb3JobStatus))}
                  className={`${SELECT} w-36!`}
                >
                  {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <Button variant="outline" size="icon" aria-label={`Sửa ${v.title}`} onClick={() => open(r.id, toDraft(r))}><Pencil className="h-4 w-4" /></Button>
                <Button
                  variant="outline" size="icon" aria-label={`Xóa ${v.title}`} disabled={pending}
                  onClick={() => { if (window.confirm(`Xóa hẳn "${v.title}, ${v.employer}"? Không lấy lại được.`)) run(() => deleteEb3Job(r.id)); }}
                ><Trash2 className="h-4 w-4 text-red-700" /></Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
