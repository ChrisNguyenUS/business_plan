// Client-safe EB-3 family data from portal_my_family() (migration 028), plus the pure rules.
// The internal app keeps an identical copy of the rules (apps/internal_app/src/lib/eb3/family.ts)
// with the same test cases. Parsing copies known keys only: no internal note, no full passport number.

export type FamilyRelation = 'principal' | 'spouse' | 'child';
export type ApplicantStatus = 'principal' | 'included' | 'follow_to_join' | 'other';

export interface FamilyPerson {
  id: string | null;
  relation: FamilyRelation;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  date_of_birth: string | null;
  country_of_birth: string | null;
  citizenship_country: string | null;
  passport_last4: string | null;
  passport_expires_on: string | null;
  applicant_status: ApplicantStatus;
  client_note: string | null;
  client_updated_at: string | null;
}

export interface FamilyRequest {
  id: string;
  dependent_id: string | null;
  for_principal: boolean;
  person_label: string;
  message: string;
  status: 'open' | 'resolved';
  staff_reply: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface PortalCaseFamily { eb3_case_id: string; stage: string; people: FamilyPerson[]; requests: FamilyRequest[] }

export type MissingField = 'first_name' | 'last_name' | 'date_of_birth' | 'citizenship_country' | 'passport_number' | 'passport_expires_on';
export type PassportState = 'ok' | 'expiring' | 'expired' | 'missing';
export const MAX_REQUEST_LENGTH = 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATUSES: ApplicantStatus[] = ['principal', 'included', 'follow_to_join', 'other'];

function parsePerson(v: unknown): FamilyPerson[] {
  if (!isObj(v)) return [];
  const relation = v.relation;
  if (relation !== 'principal' && relation !== 'spouse' && relation !== 'child') return [];
  const first = str(v.first_name);
  const last = str(v.last_name);
  if (first === null || last === null) return [];
  const status = STATUSES.includes(v.applicant_status as ApplicantStatus) ? (v.applicant_status as ApplicantStatus) : relation === 'principal' ? 'principal' : 'other';
  return [{
    id: str(v.id),
    relation,
    first_name: first,
    middle_name: str(v.middle_name),
    last_name: last,
    date_of_birth: str(v.date_of_birth),
    country_of_birth: str(v.country_of_birth),
    citizenship_country: str(v.citizenship_country),
    passport_last4: str(v.passport_last4),
    passport_expires_on: str(v.passport_expires_on),
    applicant_status: status,
    client_note: str(v.client_note),
    client_updated_at: str(v.client_updated_at),
  }];
}

function parseRequest(v: unknown): FamilyRequest[] {
  if (!isObj(v)) return [];
  const id = str(v.id);
  const label = str(v.person_label);
  const message = str(v.message);
  const created = str(v.created_at);
  if (!id || label === null || message === null || !created || (v.status !== 'open' && v.status !== 'resolved')) return [];
  return [{
    id,
    dependent_id: str(v.dependent_id),
    for_principal: v.for_principal === true,
    person_label: label,
    message,
    status: v.status,
    staff_reply: str(v.staff_reply),
    created_at: created,
    resolved_at: str(v.resolved_at),
  }];
}

export function parsePortalFamily(raw: unknown): PortalCaseFamily[] {
  return list(raw).flatMap((c) => {
    if (!isObj(c)) return [];
    const caseId = str(c.eb3_case_id);
    if (!caseId) return [];
    return [{ eb3_case_id: caseId, stage: str(c.stage) ?? '', people: list(c.people).flatMap(parsePerson), requests: list(c.requests).flatMap(parseRequest) }];
  });
}

export const fullName = (p: FamilyPerson): string =>
  [p.first_name, p.middle_name, p.last_name].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');

export function todayInTexas(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

type Ymd = { y: number; m: number; d: number };

function parseYmd(value: string | null): Ymd | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

const key = ({ y, m, d }: Ymd) => y * 10000 + m * 100 + d;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function addMonths({ y, m, d }: Ymd, months: number): Ymd {
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return { y: ny, m: nm, d: Math.min(d, daysInMonth(ny, nm)) };
}

export function ageOn(dob: string | null, today: string): number | null {
  const birth = parseYmd(dob);
  const now = parseYmd(today);
  if (!birth || !now || key(birth) > key(now)) return null;
  let age = now.y - birth.y;
  if (now.m * 100 + now.d < birth.m * 100 + birth.d) age -= 1;
  return age;
}

export function passportState(expiresOn: string | null, today: string): PassportState {
  const expires = parseYmd(expiresOn);
  const now = parseYmd(today);
  if (!expires || !now) return 'missing';
  if (key(expires) < key(now)) return 'expired';
  if (key(expires) < key(addMonths(now, 6))) return 'expiring';
  return 'ok';
}

const blank = (v: string | null) => v === null || v.trim() === '';

export function missingFields(p: FamilyPerson, today: string): MissingField[] {
  const missing: MissingField[] = [];
  if (blank(p.first_name)) missing.push('first_name');
  if (blank(p.last_name)) missing.push('last_name');
  if (parseYmd(p.date_of_birth) === null) missing.push('date_of_birth');
  if (blank(p.citizenship_country)) missing.push('citizenship_country');
  if (blank(p.passport_last4)) missing.push('passport_number');
  const state = passportState(p.passport_expires_on, today);
  if (state === 'missing' || state === 'expired') missing.push('passport_expires_on');
  return missing;
}

export const isComplete = (p: FamilyPerson, today: string): boolean => missingFields(p, today).length === 0;
