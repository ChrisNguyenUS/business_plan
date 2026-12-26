'use server';

// EB-3 job list admin actions (spec 2026-12-25). Writes run in the admin's own
// session, so RLS (is_admin) guards them as well as the check here.

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseStageTimes } from '@/lib/services/eb3-timing';
import { EB3_JOB_STATUSES, parseJobInput, type Eb3JobStatus } from '@/lib/services/eb3-jobs';

export type ActionResult = { ok: true } | { ok: false; errors: string[] };

const NOT_ADMIN: ActionResult = { ok: false, errors: ['Bạn cần đăng nhập bằng tài khoản admin.'] };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function getAdminSupabase(): Promise<SupabaseClient | null> {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? supabase : null;
}

function finish(error: { message: string } | null, changed: number): ActionResult {
  if (error) return { ok: false, errors: [error.message] };
  if (changed === 0) return { ok: false, errors: ['Không tìm thấy dữ liệu cần sửa. Hãy tải lại trang.'] };
  revalidatePath('/[locale]/services/immigration/eb3', 'page');
  revalidatePath('/[locale]/admin/eb3-jobs', 'page');
  return { ok: true };
}

export async function saveEb3Job(id: string | null, raw: Record<string, unknown>): Promise<ActionResult> {
  const db = await getAdminSupabase();
  if (!db) return NOT_ADMIN;
  if (id !== null && !UUID.test(id)) return { ok: false, errors: ['Mã công việc không hợp lệ.'] };
  const parsed = parseJobInput(raw, `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/eb3-jobs/`);
  if (!parsed.ok) return parsed;
  const query = id
    ? db.from('eb3_jobs').update(parsed.value).eq('id', id)
    : db.from('eb3_jobs').insert(parsed.value);
  const { data, error } = await query.select('id');
  return finish(error, data?.length ?? 0);
}

export async function setEb3JobStatus(id: string, status: Eb3JobStatus): Promise<ActionResult> {
  const db = await getAdminSupabase();
  if (!db) return NOT_ADMIN;
  if (!UUID.test(id) || !EB3_JOB_STATUSES.includes(status)) return { ok: false, errors: ['Trạng thái không hợp lệ.'] };
  const { data, error } = await db.from('eb3_jobs').update({ status }).eq('id', id).select('id');
  return finish(error, data?.length ?? 0);
}

export async function saveStageTimes(raw: Record<string, unknown>): Promise<ActionResult> {
  const db = await getAdminSupabase();
  if (!db) return NOT_ADMIN;
  const parsed = parseStageTimes(raw);
  if (!parsed.ok) return parsed;
  const { data, error } = await db.from('eb3_stage_times').update(parsed.value).eq('id', true).select('id');
  return finish(error, data?.length ?? 0);
}

export async function deleteEb3Job(id: string): Promise<ActionResult> {
  const db = await getAdminSupabase();
  if (!db) return NOT_ADMIN;
  if (!UUID.test(id)) return { ok: false, errors: ['Mã công việc không hợp lệ.'] };
  const { data, error } = await db.from('eb3_jobs').delete().eq('id', id).select('id');
  return finish(error, data?.length ?? 0);
}
