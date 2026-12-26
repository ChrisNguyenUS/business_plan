// Read-only data for the public EB-3 page. Anon key: RLS returns published rows
// only. A failed read must not take the page down (it still sells the service
// without a job list), so every reader here falls back to "nothing to show".
import { createClient } from "@supabase/supabase-js";
import { getDolView } from "@/lib/dol-times/public";
import { getBulletinView } from "@/lib/visa-bulletin/public";
import { EB3_JOB_COLUMNS, sortJobs, toJobView, type Eb3JobRow, type Eb3JobView } from "./eb3-jobs";
import { eb3Timing, type Eb3StageTimes, type Eb3Timing } from "./eb3-timing";

export const STAGE_COLUMNS = "prep_min,prep_max,i140_min,i140_max,nvc_min,nvc_max,as_of";

function anonDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function getEb3Jobs(locale: "vi" | "en"): Promise<Eb3JobView[]> {
  const db = anonDb();
  if (!db) return [];
  const { data, error } = await db.from("eb3_jobs").select(EB3_JOB_COLUMNS)
    .eq("published", true).order("sort_order", { ascending: true });
  if (error) {
    console.error("eb3_jobs read failed:", error.message);
    return [];
  }
  return sortJobs((data ?? []) as Eb3JobRow[]).map((r) => toJobView(r, locale));
}

async function getStageTimes(): Promise<Eb3StageTimes | null> {
  const db = anonDb();
  if (!db) return null;
  const { data, error } = await db.from("eb3_stage_times").select(STAGE_COLUMNS).maybeSingle();
  if (error) console.error("eb3_stage_times read failed:", error.message);
  return (data as Eb3StageTimes | null) ?? null;
}

export async function getEb3Timing(): Promise<Eb3Timing> {
  const [stages, dol, bulletin] = await Promise.all([
    getStageTimes(),
    getDolView().catch(() => null),
    getBulletinView(null).catch(() => null),
  ]);
  return eb3Timing(dol?.latest ?? null, bulletin ? { month: bulletin.bulletin.month, cutoffs: bulletin.cutoffs } : null, stages);
}
