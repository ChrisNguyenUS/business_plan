import { timingSafeEqual } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase';
import { monthTitle } from '@/lib/visa-bulletin/copy';
import { officialSourceUrl } from '@/lib/visa-bulletin/store';
import { parseUscisCharts, planWatch, USCIS_CHARTS_URL, type UscisChoice, type WatchRow } from '@/lib/visa-bulletin/watch';
import { SITE_URL } from '@/lib/seo/site';

export const dynamic = 'force-dynamic';

const RECIPIENT = 'Chris@mannaos.com';

/**
 * Daily Visa Bulletin watch (spec 2026-12-01 §7), called by Vercel Cron
 * (vercel.json) with `Authorization: Bearer $CRON_SECRET`. Records the chart
 * USCIS designates per month and emails the owner once when the next bulletin
 * is out, so it can be imported in /admin/visa-bulletin. travel.state.gov
 * blocks automated reads, so this never fetches the bulletin itself.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron/visa-bulletin-watch] CRON_SECRET is not set');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('[cron/visa-bulletin-watch] Supabase service env missing');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }

  // A failed USCIS read still lets the date-based reminder run.
  let found: UscisChoice[] = [];
  let uscisStatus: number | string = 'skipped';
  try {
    const res = await fetch(USCIS_CHARTS_URL, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    uscisStatus = res.status;
    if (res.ok) found = parseUscisCharts(await res.text());
  } catch (err) {
    uscisStatus = err instanceof Error ? err.name : 'error';
  }

  const db = createServerSupabaseClient();
  const { data, error } = await db.from('visa_bulletins')
    .select('month,status,uscis_family_chart,uscis_employment_chart,admin_notified_at');
  if (error) {
    console.error('[cron/visa-bulletin-watch] read failed:', error.message);
    return Response.json({ error: 'db read failed' }, { status: 500 });
  }
  const rows = (data ?? []) as WatchRow[];
  const plan = planWatch(new Date().toISOString().slice(0, 10), found, rows);

  for (const s of plan.setCharts) {
    const values = { uscis_family_chart: s.family, uscis_employment_chart: s.employment };
    const { error: e } = s.exists
      ? await db.from('visa_bulletins').update(values).eq('month', s.month)
      : await db.from('visa_bulletins').insert({ month: s.month, status: 'draft', source_url: officialSourceUrl(s.month), ...values });
    if (e) console.error('[cron/visa-bulletin-watch] chart save failed:', s.month, e.message);
  }
  if (plan.setCharts.some((s) => rows.find((r) => r.month === s.month)?.status === 'published')) {
    revalidatePath('/[locale]/visa-bulletin', 'layout');
    revalidatePath('/[locale]/services/immigration/eb3', 'page'); // its timeline uses these numbers
  }

  let emailed = false;
  if (plan.notify) {
    emailed = await notifyOwner(plan.notify.month, plan.notify.reason);
    if (emailed) {
      const { month } = plan.notify;
      const exists = rows.some((r) => r.month === month) || plan.setCharts.some((s) => s.month === month);
      const stamp = { admin_notified_at: new Date().toISOString() };
      const { error: e } = exists
        ? await db.from('visa_bulletins').update(stamp).eq('month', month)
        : await db.from('visa_bulletins').insert({ month, status: 'draft', source_url: officialSourceUrl(month), ...stamp });
      if (e) console.error('[cron/visa-bulletin-watch] notified stamp failed:', e.message);
    }
  }

  return Response.json({ uscis: uscisStatus, found: found.length, setCharts: plan.setCharts.length, notify: plan.notify, emailed });
}

async function notifyOwner(month: string, reason: 'uscis_announced' | 'reminder'): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('[cron/visa-bulletin-watch] RESEND_API_KEY missing, no email sent');
    return false;
  }
  const title = monthTitle(month, 'vi');
  const lead = reason === 'uscis_announced'
    ? `USCIS đã đăng bảng áp dụng cho ${title.toLowerCase()}, tức là Visa Bulletin ${title.toLowerCase()} đã ra.`
    : `Hôm nay là ngày nhắc: Visa Bulletin ${title.toLowerCase()} có thể đã ra nhưng trang mình chưa có.`;
  try {
    const { Resend } = await import('resend');
    await new Resend(apiKey).emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'MannaOS <notifications@mannaos.com>',
      to: [RECIPIENT],
      subject: `Visa Bulletin ${title}: cần nhập vào trang`,
      html: [
        `<p>${lead}</p>`,
        `<p>1. Mở bulletin gốc: <a href="${officialSourceUrl(month)}">${officialSourceUrl(month)}</a></p>`,
        `<p>2. Cmd+A, Cmd+C, rồi dán vào <a href="${SITE_URL}/vi/admin/visa-bulletin">${SITE_URL}/vi/admin/visa-bulletin</a>, bấm Xem trước rồi Đăng.</p>`,
        '<p>Email này chỉ gửi một lần cho mỗi tháng.</p>',
      ].join('\n'),
    });
    return true;
  } catch (err) {
    console.error('[cron/visa-bulletin-watch] email failed:', err);
    return false;
  }
}
