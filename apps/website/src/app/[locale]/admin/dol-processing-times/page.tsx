// DOL processing times admin: snapshot list + paste import (spec 2026-12-02 §6).
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { listSnapshots, type SnapshotRow } from '@/lib/dol-times/store';
import { needsReminder } from '@/lib/dol-times/reminder';
import { dateLabel, monthLabel } from '@/lib/dol-times/format';
import ImportPanel from './ImportPanel';

export const revalidate = 0;

const DOL_URL = 'https://flag.dol.gov/processingtimes';

async function getSnapshots(): Promise<SnapshotRow[]> {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
  );
  try {
    return await listSnapshots(supabase);
  } catch {
    return [];
  }
}

export default async function DolTimesAdminPage() {
  const rows = await getSnapshots();
  const latestPublished = rows.find((r) => r.status === 'published') ?? null;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = Number(today.slice(8, 10)) >= 9 && needsReminder(today, latestPublished?.perm_as_of ?? null);

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-charcoal mb-2">Thời gian xử lý DOL</h1>
      <p className="text-sm text-muted-foreground mb-6">
        Mở <a href={DOL_URL} target="_blank" rel="noreferrer" className="text-primary hover:underline">flag.dol.gov/processingtimes</a> bằng
        trình duyệt, Cmd+A, Cmd+C, dán vào ô dưới. Hệ thống đọc phần PWD và PERM, cho xem thay đổi so với bản trước, rồi mới đăng.
        DOL cập nhật cuối tuần làm việc đầu tiên mỗi tháng.
      </p>

      {overdue && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Đã qua ngày 9 mà chưa có số liệu của tháng trước. Kiểm tra trang DOL xem đã có số mới chưa.
        </div>
      )}

      <ImportPanel />

      <h2 className="mt-10 mb-3 text-lg font-semibold text-charcoal">Các bản đã lưu</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có bản nào.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Số liệu tới</th>
                <th className="px-3 py-2">PERM 30 / 90 / 180 ngày</th>
                <th className="px-3 py-2">PWD PERM (OEWS)</th>
                <th className="px-3 py-2">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const perm = r.pwd_queues.find((q) => q.queue === 'PERM');
                return (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2 font-mono">{dateLabel(r.perm_as_of, 'vi')}</td>
                    <td className="px-3 py-2 font-mono">{r.perm_days_30} / {r.perm_days_90} / {r.perm_days_180}</td>
                    <td className="px-3 py-2">{perm?.oews ? monthLabel(perm.oews, 'vi') : '—'}</td>
                    <td className="px-3 py-2">
                      <span className={r.status === 'published' ? 'text-primary' : 'text-amber-700'}>
                        {r.status === 'published' ? 'Đã đăng' : 'Nháp'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
