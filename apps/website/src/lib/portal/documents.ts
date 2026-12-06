import type { ActivityItem } from './case-info';
import type { PortalLocale } from './copy';

// Client-safe EB-3 documents from portal_my_documents() (migration 027).
// Parsing copies known keys only: there is deliberately no internal_note here.

export const DOCUMENT_STATUSES = ['required', 'uploaded', 'under_review', 'approved', 'action_required', 'not_applicable'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const MAX_FILE_BYTES = 10_485_760;
export const FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
export type FileMime = keyof typeof FILE_TYPES;
export const ACCEPT_FILES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

export interface PortalPerson { id: string | null; name: string; relation: 'principal' | 'spouse' | 'child' }

export interface PortalDocFile {
  id: string;
  storage_path: string;
  file_name: string;
  mime_type: FileMime;
  size_bytes: number;
  uploaded_by_staff: boolean;
  comment: string | null;
  created_at: string;
}

export interface PortalDocRequest {
  id: string;
  dependent_id: string | null;
  category_en: string;
  category_vi: string;
  direction: 'to_client' | 'from_manna';
  source: 'staff' | 'client';
  title_en: string;
  title_vi: string | null;
  required: boolean;
  requested_on: string;
  due_on: string | null;
  instructions: string | null;
  status: DocumentStatus;
  review_note: string | null;
  client_updated_at: string;
  /** Newest first: files[0] is the current version. */
  files: PortalDocFile[];
}

export interface PortalCaseDocuments { eb3_case_id: string; people: PortalPerson[]; requests: PortalDocRequest[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const PRINCIPAL: PortalPerson = { id: null, name: '', relation: 'principal' };
const OPEN: DocumentStatus[] = ['required', 'uploaded', 'under_review', 'action_required'];

function parsePerson(v: unknown): PortalPerson[] {
  if (!isObj(v) || (v.relation !== 'principal' && v.relation !== 'spouse' && v.relation !== 'child')) return [];
  const name = str(v.name);
  if (name === null) return [];
  return [{ id: str(v.id), name, relation: v.relation }];
}

function parseFile(v: unknown): PortalDocFile[] {
  if (!isObj(v)) return [];
  const id = str(v.id), path = str(v.storage_path), name = str(v.file_name), mime = str(v.mime_type), at = str(v.created_at);
  if (!id || !path || !name || !mime || !Object.hasOwn(FILE_TYPES, mime) || !at || typeof v.size_bytes !== 'number') return [];
  return [{
    id, storage_path: path, file_name: name, mime_type: mime as FileMime, size_bytes: v.size_bytes,
    uploaded_by_staff: v.uploaded_by_staff === true, comment: str(v.comment), created_at: at,
  }];
}

function parseRequest(v: unknown): PortalDocRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id), title = str(v.title_en), status = str(v.status);
  if (!id || !title || !status || !(DOCUMENT_STATUSES as readonly string[]).includes(status)) return [];
  if (v.direction !== 'to_client' && v.direction !== 'from_manna') return [];
  return [{
    id,
    dependent_id: str(v.dependent_id),
    category_en: str(v.category_en) ?? '',
    category_vi: str(v.category_vi) ?? str(v.category_en) ?? '',
    direction: v.direction,
    source: v.source === 'client' ? 'client' : 'staff',
    title_en: title,
    title_vi: str(v.title_vi),
    required: v.required === true,
    requested_on: str(v.requested_on) ?? '',
    due_on: str(v.due_on),
    instructions: str(v.instructions),
    status: status as DocumentStatus,
    review_note: str(v.review_note),
    client_updated_at: str(v.client_updated_at) ?? '',
    files: list(v.files).flatMap(parseFile),
  }];
}

export function parsePortalDocuments(raw: unknown): PortalCaseDocuments[] {
  return list(raw).flatMap((v) => {
    if (!isObj(v)) return [];
    const caseId = str(v.eb3_case_id);
    if (!caseId) return [];
    const people = list(v.people).flatMap(parsePerson);
    return [{
      eb3_case_id: caseId,
      people: people.some((p) => p.relation === 'principal') ? people : [PRINCIPAL, ...people],
      requests: list(v.requests).flatMap(parseRequest),
    }];
  });
}

export const docTitle = (r: PortalDocRequest, locale: PortalLocale) => (locale === 'vi' ? r.title_vi ?? r.title_en : r.title_en);
export const categoryName = (r: PortalDocRequest, locale: PortalLocale) => (locale === 'vi' ? r.category_vi : r.category_en);

/** If the person is missing from `people`, show the document under the principal rather than dropping it. */
export function personFor(r: PortalDocRequest, people: PortalPerson[]): PortalPerson {
  return people.find((p) => p.id !== null && p.id === r.dependent_id) ?? people.find((p) => p.relation === 'principal') ?? PRINCIPAL;
}

export const canUpload = (r: PortalDocRequest) => r.direction === 'to_client' && OPEN.includes(r.status);

export interface DocumentCounts { toSubmit: number; received: number; underReview: number; approved: number; actionRequired: number }

export function documentCounts(requests: PortalDocRequest[]): DocumentCounts {
  const mine = requests.filter((r) => r.direction === 'to_client' && r.status !== 'not_applicable');
  const count = (statuses: DocumentStatus[]) => mine.filter((r) => statuses.includes(r.status)).length;
  return {
    toSubmit: count(['required', 'action_required']),
    received: mine.filter((r) => r.files.length > 0).length,
    underReview: count(['uploaded', 'under_review']),
    approved: count(['approved']),
    actionRequired: count(['action_required']),
  };
}

const byUrgency = (a: PortalDocRequest, b: PortalDocRequest) =>
  Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
  Number(b.required) - Number(a.required) ||
  (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
  a.title_en.localeCompare(b.title_en);

export interface PersonGroup { person: PortalPerson; requests: PortalDocRequest[] }

/** Requests the client still has to deal with, per person in family order. */
export function toSubmitGroups(doc: PortalCaseDocuments): PersonGroup[] {
  const open = doc.requests.filter((r) => r.direction === 'to_client' && r.status !== 'approved' && r.status !== 'not_applicable');
  return doc.people
    .map((person) => ({ person, requests: open.filter((r) => personFor(r, doc.people) === person).sort(byUrgency) }))
    .filter((g) => g.requests.length > 0);
}

export interface ReceivedItem { request: PortalDocRequest; person: PortalPerson; current: PortalDocFile; older: PortalDocFile[] }

export function receivedItems(doc: PortalCaseDocuments): ReceivedItem[] {
  return doc.requests
    .filter((r) => r.files.length > 0)
    .map((r) => ({ request: r, person: personFor(r, doc.people), current: r.files[0], older: r.files.slice(1) }))
    .sort((a, b) => b.current.created_at.localeCompare(a.current.created_at));
}

export interface DocumentAction { request: PortalDocRequest; person: PortalPerson }

/** Required documents the client still owes, soonest due first. */
export function documentActions(doc: PortalCaseDocuments): DocumentAction[] {
  return doc.requests
    .filter((r) => r.direction === 'to_client' && r.required && (r.status === 'required' || r.status === 'action_required'))
    .sort((a, b) =>
      (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
      Number(b.status === 'action_required') - Number(a.status === 'action_required') ||
      a.title_en.localeCompare(b.title_en))
    .map((request) => ({ request, person: personFor(request, doc.people) }));
}

export interface DocumentActivityCopy {
  approved: (title: string, person: string) => string;
  actionRequired: (title: string, person: string) => string;
  sent: (title: string) => string;
}

export function documentActivity(doc: PortalCaseDocuments, copy: DocumentActivityCopy, locale: PortalLocale): ActivityItem[] {
  return doc.requests.flatMap((r): ActivityItem[] => {
    const title = docTitle(r, locale);
    const person = personFor(r, doc.people).name;
    if (r.direction === 'from_manna') {
      return r.files.length > 0 ? [{ key: `d-${r.id}`, at: r.files[0].created_at, title: copy.sent(title), description: null }] : [];
    }
    if (r.status === 'approved') return [{ key: `d-${r.id}`, at: r.client_updated_at, title: copy.approved(title, person), description: null }];
    if (r.status === 'action_required') {
      return [{ key: `d-${r.id}`, at: r.client_updated_at, title: copy.actionRequired(title, person), description: r.review_note }];
    }
    return [];
  });
}

export function checkUpload(file: { type: string; size: number }): { ok: true; mime: FileMime } | { ok: false; reason: 'type' | 'size' | 'empty' } {
  if (!Object.hasOwn(FILE_TYPES, file.type)) return { ok: false, reason: 'type' };
  if (file.size <= 0) return { ok: false, reason: 'empty' };
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: 'size' };
  return { ok: true, mime: file.type as FileMime };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1_048_576) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export const fileTypeLabel = (mime: FileMime) => FILE_TYPES[mime].toUpperCase() as 'PDF' | 'JPG' | 'PNG';
export const isOverdue = (due: string | null, today: string) => due !== null && due < today;
/** The visitor's local calendar day, YYYY-MM-DD. */
export const todayIso = (now: Date = new Date()) => now.toLocaleDateString('en-CA');
