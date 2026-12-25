'use server';

// Visa Bulletin admin actions (spec 2026-12-01 §6). The client sends bulletin
// TEXT (PDFs are turned into text in the browser), the server parses it again
// and never trusts parsed data from the client.

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Chart } from '@/lib/visa-bulletin/categories';
import { parseBulletin } from '@/lib/visa-bulletin/parse';
import { diffCutoffs, type CutoffChange } from '@/lib/visa-bulletin/diff';
import { parseCorrections, summarize, type Summary } from '@/lib/visa-bulletin/preview';
import {
  getPreviousPublished, listBulletins, officialSourceUrl, saveBulletin, setUscisCharts,
  type BulletinRow,
} from '@/lib/visa-bulletin/store';

const MAX_TEXT = 400_000;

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

export type PreviewResult =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      month: string;
      summary: Summary;
      previousMonth: string | null;
      changes: CutoffChange[];
      existing: Pick<BulletinRow, 'status' | 'uscis_family_chart' | 'uscis_employment_chart' | 'source_url'> | null;
      suggestedSourceUrl: string;
    };

function parseInput(text: string, correctionsText: string) {
  if (!text.trim()) return { ok: false as const, errors: ['Chưa có nội dung bulletin.'] };
  if (text.length > MAX_TEXT) return { ok: false as const, errors: ['Nội dung quá dài, có thể không phải một bulletin.'] };
  const corr = parseCorrections(correctionsText);
  if (!corr.ok) return { ok: false as const, errors: [corr.error] };
  return parseBulletin(text, { corrections: corr.corrections });
}

export async function previewBulletin(text: string, correctionsText: string): Promise<PreviewResult> {
  const db = await getAdminSupabase();
  if (!db) return { ok: false, errors: ['Bạn cần đăng nhập bằng tài khoản admin.'] };
  const parsed = parseInput(text, correctionsText);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const { month, cutoffs } = parsed.bulletin;
  const [prev, all] = await Promise.all([getPreviousPublished(db, month), listBulletins(db)]);
  const existing = all.find((b) => b.month === month) ?? null;
  return {
    ok: true,
    month,
    summary: summarize(cutoffs),
    previousMonth: prev?.bulletin.month ?? null,
    changes: prev ? diffCutoffs(prev.cutoffs, cutoffs) : [],
    existing: existing && {
      status: existing.status, uscis_family_chart: existing.uscis_family_chart,
      uscis_employment_chart: existing.uscis_employment_chart, source_url: existing.source_url,
    },
    suggestedSourceUrl: officialSourceUrl(month),
  };
}

const CHARTS: Chart[] = ['final_action', 'dates_for_filing'];
const asChart = (v: string): Chart | null => (CHARTS as string[]).includes(v) ? (v as Chart) : null;

export interface PublishInput {
  text: string;
  correctionsText: string;
  sourceUrl: string;
  uscisFamilyChart: string;
  uscisEmploymentChart: string;
}

export async function publishBulletin(input: PublishInput): Promise<{ ok: true; month: string } | { ok: false; error: string }> {
  const db = await getAdminSupabase();
  if (!db) return { ok: false, error: 'Bạn cần đăng nhập bằng tài khoản admin.' };
  const parsed = parseInput(input.text, input.correctionsText);
  if (!parsed.ok) return { ok: false, error: parsed.errors.join(' · ') };
  const sourceUrl = input.sourceUrl.trim() || officialSourceUrl(parsed.bulletin.month);
  if (!/^https:\/\//.test(sourceUrl)) return { ok: false, error: 'Link nguồn phải bắt đầu bằng https://' };
  try {
    await saveBulletin(db, {
      month: parsed.bulletin.month,
      cutoffs: parsed.bulletin.cutoffs,
      sourceUrl,
      rawSource: input.text,
      uscisFamilyChart: asChart(input.uscisFamilyChart),
      uscisEmploymentChart: asChart(input.uscisEmploymentChart),
      publish: true,
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Lưu không thành công.' };
  }
  revalidatePath('/[locale]/visa-bulletin', 'layout');
  revalidatePath('/[locale]/services/immigration/eb3', 'page'); // its timeline uses these numbers
  return { ok: true, month: parsed.bulletin.month };
}

export async function updateUscisCharts(month: string, formData: FormData): Promise<void> {
  const db = await getAdminSupabase();
  if (!db) throw new Error('Forbidden');
  await setUscisCharts(db, month, asChart(String(formData.get('family') ?? '')), asChart(String(formData.get('employment') ?? '')));
  revalidatePath('/[locale]/visa-bulletin', 'layout');
  revalidatePath('/[locale]/services/immigration/eb3', 'page'); // its timeline uses these numbers
}
