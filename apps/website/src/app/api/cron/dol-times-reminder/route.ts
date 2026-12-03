import { timingSafeEqual } from 'node:crypto';
import { createServerSupabaseClient } from '@/lib/supabase';
import { getLatestPublished } from '@/lib/dol-times/store';
import { needsReminder } from '@/lib/dol-times/reminder';
import { SITE_URL } from '@/lib/seo/site';

export const dynamic = 'force-dynamic';

const RECIPIENT = 'Chris@mannaos.com';
const DOL_URL = 'https://flag.dol.gov/processingtimes';

/**
 * Monthly reminder (spec 2026-12-02 §7), Vercel Cron on days 9, 12, 15. DOL blocks automated
 * reads (403), so this never fetches DOL: it only emails the owner while the previous month's
 * numbers are missing. At most 3 emails a month; stops as soon as a snapshot is published.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron/dol-times-reminder] CRON_SECRET is not set');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('[cron/dol-times-reminder] Supabase service env missing');
    return Response.json({ error: 'not configured' }, { status: 500 });
  }

  let latest: string | null;
  try {
    latest = (await getLatestPublished(createServerSupabaseClient()))?.perm_as_of ?? null;
  } catch (err) {
    console.error('[cron/dol-times-reminder] read failed:', err);
    return Response.json({ error: 'db read failed' }, { status: 500 });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (!needsReminder(today, latest)) return Response.json({ remind: false, latest });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('[cron/dol-times-reminder] RESEND_API_KEY missing, no email sent');
    return Response.json({ remind: true, emailed: false });
  }
  try {
    const { Resend } = await import('resend');
    await new Resend(apiKey).emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'MannaOS <notifications@mannaos.com>',
      to: [RECIPIENT],
      subject: 'Số liệu DOL (PERM + PWD) tháng mới: cần dán vào trang',
      html: [
        `<p>Trang Thời gian xử lý DOL đang dùng số liệu tới ${latest ?? '(chưa có)'}. DOL thường đăng số mới trong tuần làm việc đầu tiên của tháng.</p>`,
        `<p>1. Mở <a href="${DOL_URL}">${DOL_URL}</a></p>`,
        `<p>2. Cmd+A, Cmd+C, rồi dán vào <a href="${SITE_URL}/vi/admin/dol-processing-times">${SITE_URL}/vi/admin/dol-processing-times</a>, bấm Xem trước rồi Đăng.</p>`,
        '<p>Nếu DOL chưa đăng số mới, bỏ qua email này; mình nhắc lại vào ngày 12 và 15.</p>',
      ].join('\n'),
    });
    return Response.json({ remind: true, emailed: true });
  } catch (err) {
    console.error('[cron/dol-times-reminder] email failed:', err);
    return Response.json({ remind: true, emailed: false });
  }
}
