// apps/website/src/lib/portal/messages.ts
import { supabase } from '@/lib/supabase';
import type { PortalLocale } from './copy';
import { milestoneStages } from './milestones';
import { formatDay } from './model';
import { EB3_STAGES, type Eb3Path, type Eb3Stage } from './types';

export const MESSAGE_MAX = 4000;
export const MESSAGES_PAGE = 100;
export const ACTIVITY_PAGE = 50;

export interface PortalMessage {
  id: string;
  sender: 'client' | 'staff';
  /** Staff first name; null on the client's own messages. */
  author_name: string | null;
  body: string;
  created_at: string;
  /** The other side has read it. */
  read: boolean;
}

export type ThreadKind = 'eb3' | 'job';

export interface PortalConversation { id: string; unread: number; messages: PortalMessage[] }

export const ACTIVITY_KINDS = [
  'stage', 'note', 'milestone', 'document_requested', 'document_shared', 'document_uploaded', 'document_reviewed', 'family_resolved', 'message',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type ActivityLink = 'case' | 'documents' | 'family' | 'messages';
const LINKS: readonly ActivityLink[] = ['case', 'documents', 'family', 'messages'];

export interface PortalActivity {
  id: string;
  kind: ActivityKind;
  at: string;
  stage: Eb3Stage | null;
  title_en: string | null;
  title_vi: string | null;
  person: string | null;
  status: 'approved' | 'action_required' | null;
  detail: string | null;
  link: ActivityLink;
}

export type Loaded<T> = { ok: true; value: T } | { ok: false };
export type SendFailure = 'closed' | 'rate' | 'invalid' | 'failed';

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const isStage = (v: unknown): v is Eb3Stage => typeof v === 'string' && (EB3_STAGES as readonly string[]).includes(v);

function parseMessage(raw: unknown): PortalMessage | null {
  const o = obj(raw);
  if (!o) return null;
  const id = str(o.id);
  const created_at = str(o.created_at);
  if (!id || !created_at || typeof o.body !== 'string' || (o.sender !== 'client' && o.sender !== 'staff')) return null;
  return {
    id,
    sender: o.sender,
    author_name: o.sender === 'staff' ? str(o.author_name) ?? 'Manna' : null,
    body: o.body,
    created_at,
    read: o.read === true,
  };
}

export function parseConversation(raw: unknown, id: string): PortalConversation {
  const o = obj(raw) ?? {};
  const messages = Array.isArray(o.messages) ? o.messages.map(parseMessage).filter((m): m is PortalMessage => m !== null) : [];
  return { id: str(o.eb3_case_id) ?? str(o.job_id) ?? id, unread: count(o.unread), messages };
}

export function parseUnread(raw: unknown, key: 'eb3_case_id' | 'job_id' = 'eb3_case_id'): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(raw)) return out;
  for (const row of raw) {
    const o = obj(row);
    const id = o ? str(o[key]) : null;
    if (o && id) out[id] = count(o.unread);
  }
  return out;
}

function parseItem(raw: unknown): PortalActivity | null {
  const o = obj(raw);
  if (!o) return null;
  const id = str(o.id);
  const at = str(o.at);
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(o.kind as string) ? (o.kind as ActivityKind) : null;
  const link = LINKS.includes(o.link as ActivityLink) ? (o.link as ActivityLink) : null;
  if (!id || !at || !kind || !link) return null;
  const stage = isStage(o.stage) ? o.stage : null;
  if ((kind === 'stage' || kind === 'milestone') && !stage) return null;
  return {
    id, kind, at, stage, link,
    title_en: str(o.title_en),
    title_vi: str(o.title_vi),
    person: str(o.person),
    status: o.status === 'approved' || o.status === 'action_required' ? o.status : null,
    detail: str(o.detail),
  };
}

export function parseActivity(raw: unknown): PortalActivity[] {
  return Array.isArray(raw) ? raw.map(parseItem).filter((i): i is PortalActivity => i !== null) : [];
}

// ── server calls (never throw) ──────────────────────────────────────────
async function loadThread(fn: string, args: Record<string, unknown>, id: string): Promise<Loaded<PortalConversation>> {
  try {
    const res = await supabase.rpc(fn, args);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return { ok: false };
    }
    return { ok: true, value: parseConversation(res.data, id) };
  } catch (error) {
    console.error(`${fn} failed`, error);
    return { ok: false };
  }
}

async function loadCounts(fn: string, key: 'eb3_case_id' | 'job_id'): Promise<Record<string, number> | null> {
  try {
    const res = await supabase.rpc(fn);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return null;
    }
    return parseUnread(res.data, key);
  } catch (error) {
    console.error(`${fn} failed`, error);
    return null;
  }
}

type SendResult = { ok: true; id: string } | { ok: false; reason: SendFailure | 'empty' | 'tooLong' };

/** `closedOnDenied`: an EB-3 case refuses new messages once cancelled (42501); a job never closes, so 42501 there is a plain failure. */
async function sendTo(fn: string, args: Record<string, unknown>, body: string, closedOnDenied: boolean): Promise<SendResult> {
  const text = body.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if ([...text].length > MESSAGE_MAX) return { ok: false, reason: 'tooLong' };
  try {
    const res = await supabase.rpc(fn, { ...args, p_body: text });
    if (res.error || typeof res.data !== 'string') {
      if (res.error) console.error(`${fn} failed`, res.error);
      const code = res.error?.code;
      const message = res.error?.message ?? '';
      if (code === '42501') return { ok: false, reason: closedOnDenied ? 'closed' : 'failed' };
      // 029/032 raise exactly 'Too many messages. Please wait a little.' for the rate limit.
      if (code === '22023') return { ok: false, reason: message.startsWith('Too many messages') ? 'rate' : 'invalid' };
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, id: res.data };
  } catch (error) {
    console.error(`${fn} failed`, error);
    return { ok: false, reason: 'failed' };
  }
}

async function markRead(fn: string, args: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await supabase.rpc(fn, args);
    if (res.error) {
      console.error(`${fn} failed`, res.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`${fn} failed`, error);
    return false;
  }
}

export const loadConversation = (caseId: string, before: string | null = null) =>
  loadThread('portal_my_messages', { p_eb3_case_id: caseId, p_before: before }, caseId);
export const loadJobConversation = (jobId: string, before: string | null = null) =>
  loadThread('portal_my_job_messages', { p_job_id: jobId, p_before: before }, jobId);
export const loadUnread = () => loadCounts('portal_unread_messages', 'eb3_case_id');
export const loadJobUnread = () => loadCounts('portal_unread_job_messages', 'job_id');
export const sendMessage = (caseId: string, body: string) => sendTo('portal_send_message', { p_eb3_case_id: caseId }, body, true);
export const sendJobMessage = (jobId: string, body: string) => sendTo('portal_send_job_message', { p_job_id: jobId }, body, false);
export const markMessagesRead = (caseId: string) => markRead('portal_mark_messages_read', { p_eb3_case_id: caseId });
export const markJobMessagesRead = (jobId: string) => markRead('portal_mark_job_messages_read', { p_job_id: jobId });

export async function loadActivity(caseId: string, before: string | null = null): Promise<Loaded<PortalActivity[]>> {
  try {
    const res = await supabase.rpc('portal_my_activity', { p_eb3_case_id: caseId, p_before: before });
    if (res.error) {
      console.error('portal_my_activity failed', res.error);
      return { ok: false };
    }
    return { ok: true, value: parseActivity(res.data) };
  } catch (error) {
    console.error('portal_my_activity failed', error);
    return { ok: false };
  }
}

// ── pure helpers ────────────────────────────────────────────────────────
export function mergeMessages(a: PortalMessage[], b: PortalMessage[]): PortalMessage[] {
  const byId = new Map<string, PortalMessage>();
  for (const m of [...a, ...b]) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at) || x.id.localeCompare(y.id));
}

export function mergeActivity(a: PortalActivity[], b: PortalActivity[]): PortalActivity[] {
  const byId = new Map<string, PortalActivity>();
  for (const i of [...a, ...b]) byId.set(i.id, i);
  return [...byId.values()].sort((x, y) => Date.parse(y.at) - Date.parse(x.at) || y.id.localeCompare(x.id));
}

export function lastClientMessage(list: PortalMessage[]): PortalMessage | null {
  for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].sender === 'client') return list[i];
  return null;
}

/** Day and time in the reader's own zone (tests pass one). */
export function formatMessageTime(iso: string, locale: PortalLocale, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
}

/** Milestone notes are validated against the path only when staff save them, so a path switch can leave stale ones. */
export function visibleActivity(items: PortalActivity[], path: Eb3Path): PortalActivity[] {
  const stages = milestoneStages(path);
  return items.filter((i) => i.kind !== 'milestone' || (i.stage !== null && stages.includes(i.stage)));
}

export function groupByDay(items: PortalActivity[], locale: PortalLocale): { day: string; items: PortalActivity[] }[] {
  const groups: { day: string; items: PortalActivity[] }[] = [];
  for (const i of items) {
    const day = formatDay(i.at, locale) ?? '';
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(i);
    else groups.push({ day, items: [i] });
  }
  return groups;
}

export const activityHref = (link: ActivityLink, locale: PortalLocale) => `/${locale}/portal/${link}`;

export interface ActivityLineCopy {
  stage: (label: string) => string;
  note: string;
  milestone: (label: string) => string;
  documentRequested: (title: string) => string;
  documentShared: (title: string) => string;
  documentUploaded: (title: string) => string;
  documentApproved: (title: string) => string;
  documentActionRequired: (title: string) => string;
  familyResolved: (name: string) => string;
  message: string;
}

export function activityLine(
  item: PortalActivity,
  copy: ActivityLineCopy,
  stageLabels: Record<Eb3Stage, string>,
  locale: PortalLocale,
): { title: string; detail: string | null } {
  const title = (locale === 'vi' ? item.title_vi ?? item.title_en : item.title_en ?? item.title_vi) ?? '';
  const doc = item.person ? `${title} (${item.person})` : title;
  const stage = item.stage ? stageLabels[item.stage] ?? item.stage : '';
  switch (item.kind) {
    case 'stage': return { title: copy.stage(stage), detail: null };
    case 'note': return { title: copy.note, detail: item.detail };
    case 'milestone': return { title: copy.milestone(stage), detail: item.detail };
    case 'document_requested': return { title: copy.documentRequested(doc), detail: null };
    case 'document_shared': return { title: copy.documentShared(doc), detail: null };
    case 'document_uploaded': return { title: copy.documentUploaded(doc), detail: null };
    case 'document_reviewed':
      return item.status === 'action_required'
        ? { title: copy.documentActionRequired(doc), detail: item.detail }
        : { title: copy.documentApproved(doc), detail: null };
    case 'family_resolved': return { title: copy.familyResolved(title), detail: item.detail };
    case 'message': return { title: copy.message, detail: null };
  }
}
