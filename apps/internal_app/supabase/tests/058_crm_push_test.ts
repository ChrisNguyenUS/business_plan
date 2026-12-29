// Behaviour of migration 058 on an in-memory Postgres (PGlite). Only what 058 touches is stubbed.
// Run from the repo root (the flags keep Deno from rewriting the root package.json):
// DENO_NO_PACKAGE_JSON=1 deno test --no-config --no-lock --node-modules-dir=none --allow-read --allow-env --allow-net apps/internal_app/supabase/tests/
import { PGlite } from 'npm:@electric-sql/pglite@0.3.14'
import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1'

const SQL = await Deno.readTextFile(new URL('../migrations/058_crm_push_notifications.sql', import.meta.url))

const ADMIN = 'a0000000-0000-4000-8000-000000000001'
const SALE = 'a0000000-0000-4000-8000-000000000002'
const SALE2 = 'a0000000-0000-4000-8000-000000000003'
const STAFF = 'a0000000-0000-4000-8000-000000000004'
const P1 = 'b0000000-0000-4000-8000-000000000001'

const STUBS = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, banned_until timestamptz);
CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid, not_after timestamptz);
CREATE TABLE vault.secrets (name text, secret text);
CREATE VIEW vault.decrypted_secrets AS SELECT name, secret AS decrypted_secret FROM vault.secrets;
CREATE FUNCTION vault.create_secret(s text, n text, d text) RETURNS void LANGUAGE sql AS $$ INSERT INTO vault.secrets VALUES (n, s) $$;
CREATE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql AS $$ SELECT decode(repeat('ab', n), 'hex') $$;
CREATE TABLE net.calls (url text, headers jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, headers); SELECT 1::bigint $$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, timezone text NOT NULL DEFAULT 'America/Chicago');
CREATE FUNCTION public.is_crm_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin','sales')) $$;
CREATE TABLE public.crm_prospects (
  id uuid PRIMARY KEY, full_name text NOT NULL, stage text NOT NULL DEFAULT 'new', owner_id uuid,
  appointment_at timestamptz, last_inbound_at timestamptz, last_human_reply_at timestamptz,
  stage_changed_at timestamptz NOT NULL DEFAULT now() - interval '1 day');
CREATE TABLE public.crm_follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), prospect_id uuid NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL, assigned_to uuid, status text NOT NULL DEFAULT 'open');
`

const KEY = 'B'.repeat(87)
const SECRET = 'A'.repeat(22)
const ep = (n: string) => `https://web.push.apple.com/${n}`
/** The sign-in (auth.sessions row) each person has after setup(). */
const sid = (uid: string) => uid.replace(/^a/, 'c')

/** Chicago's quiet hours are daytime in Vietnam and the other way round, so one of the two is always awake. */
async function awakeZone(db: PGlite) {
  const { rows } = await db.query<{ q: boolean }>(`SELECT public.crm_push_after_quiet(now(), 'America/Chicago') > now() AS q`)
  return rows[0].q ? 'Asia/Ho_Chi_Minh' : 'America/Chicago'
}

async function setup(devices: string[] = [ADMIN, SALE, SALE2]) {
  const db = new PGlite()
  await db.exec(STUBS)
  await db.exec(SQL)
  const tz = await awakeZone(db)
  for (const [id, role] of [[ADMIN, 'admin'], [SALE, 'sales'], [SALE2, 'sales'], [STAFF, 'staff']]) {
    await db.query(`INSERT INTO auth.users (id) VALUES ($1)`, [id])
    await db.query(`INSERT INTO public.profiles VALUES ($1, $2, $3)`, [id, role, tz])
    await db.query(`INSERT INTO auth.sessions (id, user_id) VALUES ($1, $2)`, [sid(id), id])
  }
  for (const u of devices) await addDevice(db, u, ep(u), sid(u))
  return db
}
const addDevice = (db: PGlite, user: string, endpoint: string, session: string) =>
  db.query(`INSERT INTO public.crm_push_subscriptions (user_id, endpoint, p256dh, auth, session_id) VALUES ($1, $2, $3, $4, $5)`, [user, endpoint, KEY, SECRET, session])
const prospect = (db: PGlite, extra: string, id = P1) =>
  db.exec(`INSERT INTO public.crm_prospects (id, full_name) VALUES ('${id}', 'Khách Thử'); UPDATE public.crm_prospects SET ${extra} WHERE id = '${id}'`)
const collect = async (db: PGlite) => (await db.query<{ n: number }>(`SELECT public.crm_push_collect() AS n`)).rows[0].n
type Claimed = { id: string; user_id: string; kind: string; full_name: string | null; devices: { endpoint: string }[] }
const claim = async (db: PGlite) => (await db.query<Claimed>(`SELECT * FROM public.crm_push_claim()`)).rows
const statuses = async (db: PGlite) => (await db.query<{ status: string }>(`SELECT status FROM public.crm_push_queue ORDER BY created_at`)).rows.map((r) => r.status)
async function as(db: PGlite, role: string, uid: string | null, sql: string, session: string | null = uid && sid(uid)) {
  const claims = JSON.stringify(session ? { session_id: session } : {})
  await db.exec(`SET test.uid = '${uid ?? ''}'; SET request.jwt.claims = '${claims}'; SET ROLE ${role}`)
  try { return await db.query(sql) } finally { await db.exec(`RESET ROLE; SET test.uid = ''; SET request.jwt.claims = ''`) }
}
const WAITING = `last_inbound_at = now() - interval '2 minutes'`

Deno.test('chat: the owner is told once, and repeated collects add nothing', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(db), 1)
  assertEquals(await collect(db), 0)
  const rows = await claim(db)
  assertEquals(rows.map((r) => [r.user_id, r.kind, r.full_name, r.devices.length]), [[SALE, 'chat', 'Khách Thử', 1]])
  assertEquals((await claim(db)).length, 0)
})

Deno.test('nobody owns the customer: only admins are told, for all three kinds', async () => {
  const db = await setup()
  await prospect(db, `stage = 'appointment', appointment_at = now() + interval '20 minutes', ${WAITING}`)
  await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at) VALUES ('${P1}', now() - interval '1 minute')`)
  assertEquals(await collect(db), 3)
  const rows = await claim(db)
  assertEquals(new Set(rows.map((r) => r.user_id)), new Set([ADMIN]))
  assertEquals(rows.map((r) => r.kind).sort(), ['appointment', 'chat', 'follow_up'])
})

Deno.test('claimed by a sale before sending: the admin row is skipped', async () => {
  const db = await setup()
  await prospect(db, WAITING)
  await collect(db)
  await db.exec(`UPDATE public.crm_prospects SET owner_id = '${SALE}'`)
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['skipped'])
})

Deno.test('chat: not told when answered, old, or signed; told again when a lost customer returns', async () => {
  for (const [extra, n] of [
    [`${WAITING}, last_human_reply_at = now()`, 0],
    [`last_inbound_at = now() - interval '61 minutes'`, 0],
    [`stage = 'signed', ${WAITING}`, 0],
    [`stage = 'lost', stage_changed_at = now(), ${WAITING}`, 0],
    [`stage = 'lost', ${WAITING}`, 1],
  ] as const) {
    const db = await setup()
    await prospect(db, `owner_id = '${SALE}', ${extra}`)
    assertEquals(await collect(db), n, extra)
  }
})

Deno.test('chat: answered between collect and claim is skipped', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  await db.exec(`UPDATE public.crm_prospects SET last_human_reply_at = now()`)
  assertEquals((await claim(db)).length, 0)
})

Deno.test('chat: at most one per customer per 15 minutes, then the newer message is told', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  const [row] = await claim(db)
  await db.query(`SELECT public.crm_push_finish(ARRAY[$1::uuid], 'sent')`, [row.id])
  await db.exec(`UPDATE public.crm_prospects SET last_inbound_at = now()`)
  assertEquals(await collect(db), 0)
  await db.exec(`UPDATE public.crm_push_queue SET sent_at = now() - interval '16 minutes'`)
  assertEquals(await collect(db), 1)
})

Deno.test('quiet hours: 21:00-08:00 in each zone, and a held row is not claimed', async () => {
  const db = await setup()
  const at = async (t: string, tz: string) =>
    (await db.query<{ r: Date }>(`SELECT public.crm_push_after_quiet($1::timestamptz, $2) AS r`, [t, tz])).rows[0].r.toISOString()
  assertEquals(await at('2027-01-05T20:59:00-06:00', 'America/Chicago'), '2027-01-06T02:59:00.000Z')
  assertEquals(await at('2027-01-05T21:00:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-06T07:59:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-06T08:00:00-06:00', 'America/Chicago'), '2027-01-06T14:00:00.000Z')
  assertEquals(await at('2027-01-05T23:00:00+07:00', 'Asia/Ho_Chi_Minh'), '2027-01-06T01:00:00.000Z')
  // Clocks go forward at 02:00 on 2027-03-14: 08:00 is CDT (13:00Z), not CST.
  assertEquals(await at('2027-03-13T22:00:00-06:00', 'America/Chicago'), '2027-03-14T13:00:00.000Z')

  const other = (await awakeZone(db)) === 'America/Chicago' ? 'Asia/Ho_Chi_Minh' : 'America/Chicago'
  await db.exec(`UPDATE public.profiles SET timezone = '${other}'`)
  const asleep = (await db.query<{ q: boolean }>(`SELECT public.crm_push_after_quiet(now(), '${other}') > now() AS q`)).rows[0].q
  if (asleep) { // two hours a day both zones are awake; the fixed times above still cover the rule
    await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
    await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES ('${P1}', now(), '${SALE}')`)
    assertEquals(await collect(db), 2)
    assertEquals((await claim(db)).map((r) => r.kind), ['follow_up'])
  }
})

Deno.test('follow-up: told to the assignee, not when closed, moved, future or older than an hour', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}'`)
  await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES
    ('${P1}', now() - interval '1 minute', '${SALE2}'),
    ('${P1}', now() + interval '5 minutes', '${SALE2}'),
    ('${P1}', now() - interval '61 minutes', '${SALE2}')`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_follow_ups SET status = 'rescheduled'`)
  assertEquals((await claim(db)).length, 0)

  const db2 = await setup()
  await prospect(db2, `owner_id = '${SALE}'`)
  await db2.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES ('${P1}', now(), '${SALE2}')`)
  await collect(db2)
  assertEquals((await claim(db2)).map((r) => r.user_id), [SALE2])
})

Deno.test('appointment: 30 minutes ahead; a changed time replaces the old row', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', stage = 'appointment', appointment_at = now() + interval '31 minutes'`)
  assertEquals(await collect(db), 0)
  await db.exec(`UPDATE public.crm_prospects SET appointment_at = now() + interval '29 minutes'`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_prospects SET appointment_at = now() + interval '25 minutes'`)
  assertEquals(await collect(db), 1)
  assertEquals((await claim(db)).length, 1)
  assertEquals((await statuses(db)).sort(), ['sending', 'skipped'])
})

Deno.test('a locked account, a removed role and a user without a device get nothing', async () => {
  for (const change of [
    `UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = '${SALE}'`,
    `UPDATE public.profiles SET role = 'client' WHERE id = '${SALE}'`,
    `DELETE FROM public.crm_push_subscriptions WHERE user_id = '${SALE}'`,
  ]) {
    const db = await setup()
    await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
    await collect(db)
    await db.exec(change)
    assertEquals((await claim(db)).length, 0, change)
  }
  const none = await setup([ADMIN])
  await prospect(none, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(none), 0)
})

Deno.test('retry goes back to pending twice, then fails; a stuck row is taken again', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  for (const expected of ['pending', 'pending', 'failed']) {
    await db.exec(`UPDATE public.crm_push_queue SET send_after = now()`)
    const [row] = await claim(db)
    await db.query(`SELECT public.crm_push_finish(ARRAY[$1::uuid], 'retry', 'http 503')`, [row.id])
    assertEquals(await statuses(db), [expected])
  }
  await db.exec(`UPDATE public.crm_push_queue SET status = 'sending', attempts = 1, claimed_at = now() - interval '6 minutes'`)
  assertEquals((await claim(db)).length, 1)
  await db.exec(`UPDATE public.crm_push_queue SET attempts = 3, claimed_at = now() - interval '6 minutes'`)
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['failed'])
})

Deno.test('tick calls the Edge Function only when something is ready', async () => {
  const db = await setup()
  const calls = async () => (await db.query<{ headers: Record<string, string> }>(`SELECT headers FROM net.calls`)).rows
  await db.exec(`SELECT public.crm_push_tick()`)
  assertEquals((await calls()).length, 0)
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await db.exec(`SELECT public.crm_push_tick()`)
  assertEquals((await calls()).map((c) => c.headers['x-push-secret']), ['ab'.repeat(32)])
})

Deno.test('save: moves a device to the signed-in user, keeps 10, refuses unknown hosts', async () => {
  const db = await setup([])
  const save = (uid: string, e: string) => as(db, 'authenticated', uid, `SELECT public.crm_push_save('${e}', '${KEY}', '${SECRET}')`)
  await save(SALE, ep('phone'))
  await save(SALE2, ep('phone'))
  assertEquals((await db.query<{ user_id: string }>(`SELECT user_id FROM public.crm_push_subscriptions`)).rows.map((r) => r.user_id), [SALE2])
  for (let i = 0; i < 12; i++) await save(SALE, ep(`d${i}`))
  const kept = (await db.query<{ endpoint: string }>(`SELECT endpoint FROM public.crm_push_subscriptions WHERE user_id = '${SALE}'`)).rows.map((r) => r.endpoint)
  assertEquals(kept.length, 10)
  assert(kept.includes(ep('d11')) && !kept.includes(ep('d0')))
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.com/x', 'https://web.push.apple.com.evil.com/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com@evil.com/x', 'https://fcm.googleapis.com:8443/x', 'https://169.254.169.254/x'])
    await assertRejects(() => save(SALE, bad), Error, undefined, bad)
  for (const good of ['https://fcm.googleapis.com/fcm/send/abc:def', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x'])
    await save(SALE, good)
})

Deno.test('remove only touches my own device; test needs a device and one per minute', async () => {
  const db = await setup([SALE])
  await as(db, 'authenticated', SALE2, `SELECT public.crm_push_remove('${ep(SALE)}')`)
  assertEquals((await db.query(`SELECT 1 FROM public.crm_push_subscriptions`)).rows.length, 1)
  await assertRejects(() => as(db, 'authenticated', SALE2, `SELECT public.crm_push_test()`), Error, 'crm_push_no_device')
  await as(db, 'authenticated', SALE, `SELECT public.crm_push_test()`)
  assertEquals((await claim(db)).map((r) => [r.kind, r.full_name]), [['test', null]])
  await as(db, 'authenticated', SALE, `SELECT public.crm_push_remove('${ep(SALE)}')`)
  assertEquals((await db.query(`SELECT 1 FROM public.crm_push_subscriptions`)).rows.length, 0)
})

Deno.test('access: tables closed to every app role; functions only for whom they are meant', async () => {
  const db = await setup()
  for (const [role, uid] of [['anon', null], ['authenticated', ADMIN], ['authenticated', SALE], ['authenticated', STAFF]] as const) {
    for (const t of ['crm_push_subscriptions', 'crm_push_queue'])
      await assertRejects(() => as(db, role, uid, `SELECT * FROM public.${t}`), Error, 'permission denied')
    for (const f of [`crm_push_collect()`, `crm_push_devices('${ADMIN}')`, `crm_push_claim()`, `crm_push_tick()`, `crm_push_forget('x')`, `crm_push_authorized('x')`, `crm_push_finish('{}', 'sent')`])
      await assertRejects(() => as(db, role, uid, `SELECT public.${f}`), Error, 'permission denied')
  }
  for (const f of [`crm_push_save('${ep('x')}', '${KEY}', '${SECRET}')`, `crm_push_remove('x')`, `crm_push_test()`])
    await assertRejects(() => as(db, 'anon', null, `SELECT public.${f}`), Error, 'permission denied')
  for (const f of [`crm_push_save('${ep('x')}', '${KEY}', '${SECRET}')`, `crm_push_test()`])
    await assertRejects(() => as(db, 'authenticated', STAFF, `SELECT public.${f}`), Error, 'not_allowed')
  const ok = async (s: string) => ((await as(db, 'service_role', null, `SELECT public.crm_push_authorized('${s}') AS ok`)).rows[0] as { ok: boolean }).ok
  assertEquals([await ok('ab'.repeat(32)), await ok('wrong'), await ok('')], [true, false, false])
  await as(db, 'service_role', null, `SELECT * FROM public.crm_push_claim()`)
})

Deno.test('a row ready for more than 60 minutes is skipped; a chat held overnight is still sent', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}'`)
  await db.exec(`INSERT INTO public.crm_follow_ups (prospect_id, due_at, assigned_to) VALUES ('${P1}', now(), '${SALE}')`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_push_queue SET send_after = now() - interval '61 minutes'`)
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['skipped'])

  const db2 = await setup()
  await prospect(db2, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db2)
  await db2.exec(`UPDATE public.crm_push_queue SET created_at = now() - interval '9 hours', send_after = now() - interval '1 minute'`)
  assertEquals((await claim(db2)).map((r) => r.kind), ['chat'])
})

Deno.test('chat: a message already covered by a sent notification is not told again', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(db), 1)
  await db.exec(`UPDATE public.crm_prospects SET last_inbound_at = now() - interval '1 minute'`) // B, while A is held
  assertEquals(await collect(db), 0)
  const [row] = await claim(db)
  await db.query(`SELECT public.crm_push_finish(ARRAY[$1::uuid], 'sent')`, [row.id])
  await db.exec(`UPDATE public.crm_push_queue SET sent_at = now() - interval '16 minutes'`)
  assertEquals(await collect(db), 0)
  await db.exec(`UPDATE public.crm_prospects SET last_inbound_at = now()`) // C, really new
  assertEquals(await collect(db), 1)
})

const PHONE2 = 'c0000000-0000-4000-8000-0000000000ff'
const save = (db: PGlite, uid: string, endpoint: string, session: string | null = sid(uid)) =>
  as(db, 'authenticated', uid, `SELECT public.crm_push_save('${endpoint}', '${KEY}', '${SECRET}')`, session)
const endSession = (db: PGlite, id: string) => db.exec(`DELETE FROM auth.sessions WHERE id = '${id}'`)

Deno.test('sign-in ended on one phone: only the other one is sent to', async () => {
  const db = await setup()
  await db.exec(`INSERT INTO auth.sessions (id, user_id) VALUES ('${PHONE2}', '${SALE}')`)
  await save(db, SALE, ep('second'), PHONE2)
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  await collect(db)
  await endSession(db, sid(SALE))
  assertEquals((await claim(db)).map((r) => r.devices.map((d) => d.endpoint)), [[ep('second')]])
})

Deno.test('sign-in ended everywhere: the queued row is skipped, nothing more is queued, signing in again restores it', async () => {
  const db = await setup()
  await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
  assertEquals(await collect(db), 1)
  await endSession(db, sid(SALE))
  assertEquals((await claim(db)).length, 0)
  assertEquals(await statuses(db), ['skipped'])
  await db.exec(`UPDATE public.crm_prospects SET last_inbound_at = now()`)
  assertEquals(await collect(db), 0)

  await db.exec(`INSERT INTO auth.sessions (id, user_id) VALUES ('${PHONE2}', '${SALE}')`)
  await save(db, SALE, ep(SALE), PHONE2)
  assertEquals(await collect(db), 1)
  assertEquals((await claim(db)).map((r) => r.devices.map((d) => d.endpoint)), [[ep(SALE)]])
})

Deno.test('a sign-in counts only before not_after and only for its own person', async () => {
  for (const [change, n] of [
    [`UPDATE auth.sessions SET not_after = now() - interval '1 second' WHERE id = '${sid(SALE)}'`, 0],
    [`UPDATE auth.sessions SET not_after = now() + interval '1 hour' WHERE id = '${sid(SALE)}'`, 1],
    [`UPDATE public.crm_push_subscriptions SET session_id = '${sid(SALE2)}' WHERE user_id = '${SALE}'`, 0],
  ] as const) {
    const db = await setup()
    await prospect(db, `owner_id = '${SALE}', ${WAITING}`)
    await db.exec(change)
    assertEquals(await collect(db), n, change)
  }
})

Deno.test('test push: a device whose sign-in ended is no device', async () => {
  const db = await setup()
  await endSession(db, sid(SALE))
  await assertRejects(() => as(db, 'authenticated', SALE, `SELECT public.crm_push_test()`), Error, 'crm_push_no_device')
})

Deno.test('save: a token without a session_id is refused', async () => {
  const db = await setup([])
  await assertRejects(() => save(db, SALE, ep('phone'), null), Error, 'not_allowed')
  assertEquals((await db.query(`SELECT 1 FROM public.crm_push_subscriptions`)).rows.length, 0)
})
