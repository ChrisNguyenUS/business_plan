'use server';

// DOL processing times admin actions (spec 2026-12-02 §6). The client sends the pasted
// TEXT; the server parses it again on publish and never trusts numbers from the browser.

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseDolTimes } from '@/lib/dol-times/parse';
import { diffSnapshots, type DolChange } from '@/lib/dol-times/diff';
import { fromRow, getLatestPublished, listSnapshots, publishSnapshot } from '@/lib/dol-times/store';
import type { DolSnapshot, ParseResult } from '@/lib/dol-times/types';

const MAX_TEXT = 200_000;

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

export type DolPreview =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      snapshot: DolSnapshot;
      /** perm_as_of of the published snapshot the changes compare against */
      previousAsOf: string | null;
      changes: DolChange[];
      /** a snapshot with the same perm_as_of exists and will be replaced */
      replaces: 'draft' | 'published' | null;
    };

function parseInput(text: string): ParseResult {
  if (text.length > MAX_TEXT) return { ok: false, errors: ['Nội dung quá dài, có thể không phải trang DOL.'] };
  return parseDolTimes(text);
}

export async function previewDolTimes(text: string): Promise<DolPreview> {
  const db = await getAdminSupabase();
  if (!db) return { ok: false, errors: ['Bạn cần đăng nhập bằng tài khoản admin.'] };
  const parsed = parseInput(text);
  if (!parsed.ok) return parsed;
  try {
    const [latest, all] = await Promise.all([getLatestPublished(db), listSnapshots(db)]);
    const same = all.find((r) => r.perm_as_of === parsed.snapshot.permAsOf) ?? null;
    const prev = latest && latest.perm_as_of !== parsed.snapshot.permAsOf ? latest : null;
    return {
      ok: true,
      snapshot: parsed.snapshot,
      previousAsOf: prev?.perm_as_of ?? null,
      changes: prev ? diffSnapshots(fromRow(prev), parsed.snapshot) : [],
      replaces: same?.status ?? null,
    };
  } catch (e) {
    return { ok: false, errors: [`Không đọc được dữ liệu cũ: ${e instanceof Error ? e.message : 'lỗi không rõ'}`] };
  }
}

export async function publishDolTimes(text: string): Promise<{ ok: true; permAsOf: string } | { ok: false; error: string }> {
  const db = await getAdminSupabase();
  if (!db) return { ok: false, error: 'Bạn cần đăng nhập bằng tài khoản admin.' };
  const parsed = parseInput(text);
  if (!parsed.ok) return { ok: false, error: parsed.errors.join(' · ') };
  try {
    await publishSnapshot(db, parsed.snapshot, text);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Lưu không thành công.' };
  }
  revalidatePath('/[locale]/dol-processing-times', 'layout');
  revalidatePath('/[locale]/services/immigration/eb3', 'page'); // its timeline uses these numbers
  revalidatePath('/sitemap.xml');
  return { ok: true, permAsOf: parsed.snapshot.permAsOf };
}
