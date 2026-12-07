import { supabase } from '@/lib/supabase';
import { DOCUMENT_STATUSES, parseDocFile, type DocumentStatus, type PortalDocFile } from './documents';

// Client-safe documents of one service, from portal_my_job_documents() (migration 033).
// Parsing copies known keys only: there is deliberately no internal_note here.

export interface PortalJobDocRequest {
  id: string;
  direction: 'to_client' | 'from_manna';
  source: 'staff' | 'client';
  title_en: string;
  title_vi: string | null;
  instructions: string | null;
  due_on: string | null;
  status: DocumentStatus;
  review_note: string | null;
  updated_at: string;
  /** Newest first: files[0] is the current version. */
  files: PortalDocFile[];
}

export interface PortalJobDocuments { job_id: string; requests: PortalJobDocRequest[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function parseRequest(v: unknown): PortalJobDocRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id), title = str(v.title_en), status = str(v.status);
  if (!id || !title || !status || !(DOCUMENT_STATUSES as readonly string[]).includes(status)) return [];
  if (v.direction !== 'to_client' && v.direction !== 'from_manna') return [];
  return [{
    id,
    direction: v.direction,
    source: v.source === 'client' ? 'client' : 'staff',
    title_en: title,
    title_vi: str(v.title_vi),
    instructions: str(v.instructions),
    due_on: str(v.due_on),
    status: status as DocumentStatus,
    review_note: str(v.review_note),
    updated_at: str(v.updated_at) ?? '',
    files: list(v.files).flatMap(parseDocFile),
  }];
}

export function parseJobDocuments(raw: unknown): PortalJobDocuments | null {
  if (!isObj(raw)) return null;
  const jobId = str(raw.job_id);
  if (!jobId) return null;
  return { job_id: jobId, requests: list(raw.requests).flatMap(parseRequest) };
}

export function parseDocCounts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of list(raw)) {
    if (!isObj(row)) continue;
    const id = str(row.job_id);
    if (id) out[id] = typeof row.due === 'number' && Number.isFinite(row.due) ? row.due : 0;
  }
  return out;
}

/** One service's documents, or null on any failure (the section shows a retry). */
export async function loadJobDocuments(jobId: string): Promise<PortalJobDocuments | null> {
  try {
    const res = await supabase.rpc('portal_my_job_documents', { p_job_id: jobId });
    if (res.error) {
      console.error('portal_my_job_documents failed', res.error);
      return null;
    }
    return parseJobDocuments(res.data);
  } catch (error) {
    console.error('portal_my_job_documents failed', error);
    return null;
  }
}

/** Documents still to submit per job; null on failure so the caller keeps its last counts. */
export async function loadJobDocsDue(): Promise<Record<string, number> | null> {
  try {
    const res = await supabase.rpc('portal_job_document_counts');
    if (res.error) {
      console.error('portal_job_document_counts failed', res.error);
      return null;
    }
    return parseDocCounts(res.data);
  } catch (error) {
    console.error('portal_job_document_counts failed', error);
    return null;
  }
}

const byUrgency = (a: PortalJobDocRequest, b: PortalJobDocRequest) =>
  Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
  (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
  a.title_en.localeCompare(b.title_en);

/** Documents the client asked for and still has to deal with (incl. waiting for review). */
export function jobDocsToSubmit(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests
    .filter((r) => r.direction === 'to_client' && r.status !== 'approved' && r.status !== 'not_applicable')
    .sort(byUrgency);
}

/** Approved / closed client documents still worth showing (with files), after the open ones. */
export function jobDocsDone(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests.filter((r) => r.direction === 'to_client' && (r.status === 'approved' || r.status === 'not_applicable') && r.files.length > 0);
}

export function jobDocsFromManna(doc: PortalJobDocuments): PortalJobDocRequest[] {
  return doc.requests.filter((r) => r.direction === 'from_manna' && r.files.length > 0);
}
