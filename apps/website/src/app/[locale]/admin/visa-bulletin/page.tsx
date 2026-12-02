// Visa Bulletin admin: month list + import (spec 2026-12-01 §6).
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { listBulletins, type BulletinRow } from '@/lib/visa-bulletin/store';
import { addMonths, monthKey } from '@/lib/visa-bulletin/format';
import { updateUscisCharts } from './actions';
import ImportPanel from './ImportPanel';

export const revalidate = 0;

async function getBulletins(): Promise<BulletinRow[]> {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
  );
  try {
    return await listBulletins(supabase);
  } catch {
    return [];
  }
}

/** Months between the oldest and newest bulletin that have no row at all. */
function missingMonths(rows: BulletinRow[]): string[] {
  if (rows.length < 2) return [];
  const have = new Set(rows.map((r) => r.month));
  const out: string[] = [];
  for (let m = rows.at(-1)!.month; m < rows[0].month; m = addMonths(m, 1)) if (!have.has(m)) out.push(monthKey(m));
  return out;
}

function ChartSelect({ name, value }: { name: string; value: string | null }) {
  return (
    <select name={name} defaultValue={value ?? ''} className="border border-border rounded px-1.5 py-1 text-xs bg-white">
      <option value="">—</option>
      <option value="final_action">Final Action</option>
      <option value="dates_for_filing">Dates for Filing</option>
    </select>
  );
}

export default async function VisaBulletinAdminPage() {
  const rows = await getBulletins();
  const missing = missingMonths(rows);
  const published = rows.filter((r) => r.status === 'published').length;

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-baseline gap-3 mb-2">
        <h1 className="text-2xl font-bold text-charcoal">Visa Bulletin</h1>
        <span className="text-sm text-muted-foreground">{published} tháng đã đăng · {rows.length - published} nháp</span>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Mở bulletin trên travel.state.gov bằng trình duyệt, tải file PDF hoặc chép toàn bộ chữ (Cmd+A, Cmd+C) rồi dán vào đây.
        Hệ thống đọc lại bảng, cho xem các ô thay đổi so với tháng trước, rồi mới đăng.
      </p>

      <ImportPanel />

      {missing.length > 0 && (
        <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-medium text-amber-900 mb-1">Còn thiếu {missing.length} tháng</p>
          <p className="text-amber-800 font-mono">{missing.join(' · ')}</p>
        </div>
      )}

      <h2 className="mt-10 mb-3 text-lg font-semibold text-charcoal">Các tháng</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có bulletin nào.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Tháng</th>
                <th className="px-3 py-2">Trạng thái</th>
                <th className="px-3 py-2">USCIS: gia đình / việc làm</th>
                <th className="px-3 py-2">Nguồn</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border align-middle">
                  <td className="px-3 py-2 font-mono">{monthKey(r.month)}</td>
                  <td className="px-3 py-2">
                    <span className={r.status === 'published' ? 'text-primary' : 'text-amber-700'}>
                      {r.status === 'published' ? 'Đã đăng' : 'Nháp'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <form action={updateUscisCharts.bind(null, r.month)} className="flex items-center gap-1.5">
                      <ChartSelect name="family" value={r.uscis_family_chart} />
                      <ChartSelect name="employment" value={r.uscis_employment_chart} />
                      <button type="submit" className="text-xs text-primary hover:underline">Lưu</button>
                    </form>
                  </td>
                  <td className="px-3 py-2 max-w-[16rem] truncate">
                    {r.source_url ? (
                      <a href={r.source_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                        {r.source_url.replace(/^https:\/\//, '')}
                      </a>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
