// EB-3 job list admin (spec 2026-12-25): what the public EB-3 page shows.
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { EB3_JOB_COLUMNS, sortJobs, type Eb3JobRow } from '@/lib/services/eb3-jobs';
import JobsPanel from './JobsPanel';

export const revalidate = 0;

async function getJobs(): Promise<{ rows: Eb3JobRow[]; error: string | null }> {
  const cookieStore = await cookies();
  const db = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
  );
  const { data, error } = await db.from('eb3_jobs').select(EB3_JOB_COLUMNS).order('sort_order', { ascending: true });
  return { rows: sortJobs((data ?? []) as Eb3JobRow[]), error: error?.message ?? null };
}

export default async function Eb3JobsAdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { rows, error } = await getJobs();

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-charcoal mb-2">Công việc EB-3</h1>
      <p className="text-sm text-muted-foreground mb-6 max-w-3xl">
        Danh sách này hiện trên{' '}
        <a href={`/${locale}/services/immigration/eb3`} target="_blank" rel="noreferrer" className="text-primary hover:underline">trang EB-3</a>.
        Tên và logo chủ lao động hiện công khai, nên chỉ nhập công ty đã đồng ý cho dùng tên. Việc hết chỗ thì chuyển sang &quot;Đã đóng&quot;.
      </p>
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Không đọc được danh sách: {error}. Nếu mới triển khai, hãy chạy migration website_06_eb3_jobs trong Supabase.
        </p>
      ) : (
        <JobsPanel rows={rows} />
      )}
    </div>
  );
}
