import { describe, expect, it } from 'vitest';
import {
  canUpload,
  checkUpload,
  documentActions,
  documentActivity,
  documentCounts,
  docTitle,
  formatFileSize,
  isOverdue,
  parsePortalDocuments,
  personFor,
  receivedItems,
  toSubmitGroups,
  type PortalCaseDocuments,
  type PortalDocFile,
  type PortalDocRequest,
} from './documents';

const SPOUSE = 'd-spouse';
const people = [
  { id: null, name: 'John Smith', relation: 'principal' as const },
  { id: SPOUSE, name: 'Mary Smith', relation: 'spouse' as const },
];
const file = (over: Partial<PortalDocFile> = {}): PortalDocFile => ({
  id: 'f1', storage_path: 'eb3/c/r/f1.pdf', file_name: 'scan.pdf', mime_type: 'application/pdf', size_bytes: 1000,
  uploaded_by_staff: false, comment: null, created_at: '2026-12-06T10:00:00Z', ...over,
});
const req = (over: Partial<PortalDocRequest> = {}): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-06', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-06T00:00:00Z', files: [], ...over,
});
const doc = (requests: PortalDocRequest[]): PortalCaseDocuments => ({ eb3_case_id: 'c1', people, requests });

describe('parsePortalDocuments', () => {
  it('keeps known fields only and drops anything malformed', () => {
    const parsed = parsePortalDocuments([
      {
        eb3_case_id: 'c1',
        people: [{ id: null, name: 'John Smith', relation: 'principal' }, { id: SPOUSE, name: 'Mary', relation: 'spouse' }, { id: 'x', relation: 'cousin' }],
        requests: [
          { ...req(), internal_note: 'SECRET', files: [{ ...file(), extra: 1 }, { id: 'bad', mime_type: 'image/heic' }] },
          { id: 'r2', status: 'lost' },
          'nope',
        ],
      },
      { people: [] },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].people.map((p) => p.name)).toEqual(['John Smith', 'Mary']);
    expect(parsed[0].requests).toHaveLength(1);
    expect(JSON.stringify(parsed)).not.toContain('SECRET');
    expect(parsed[0].requests[0].files).toEqual([file()]);
  });

  it('returns [] for anything that is not a list, and adds a principal when none came back', () => {
    expect(parsePortalDocuments(null)).toEqual([]);
    expect(parsePortalDocuments({})).toEqual([]);
    expect(parsePortalDocuments([{ eb3_case_id: 'c1', people: [], requests: [] }])[0].people).toEqual([{ id: null, name: '', relation: 'principal' }]);
  });
});

describe('people and titles', () => {
  it('finds the person, and falls back to the principal for a removed one', () => {
    expect(personFor(req({ dependent_id: SPOUSE }), people).name).toBe('Mary Smith');
    expect(personFor(req({ dependent_id: 'gone' }), people).name).toBe('John Smith');
    expect(personFor(req({ dependent_id: 'gone' }), []).relation).toBe('principal');
  });

  it('uses the Vietnamese title when there is one', () => {
    expect(docTitle(req(), 'vi')).toBe('Hộ chiếu');
    expect(docTitle(req({ title_vi: null }), 'vi')).toBe('Passport');
    expect(docTitle(req(), 'en')).toBe('Passport');
  });
});

describe('documentCounts and canUpload', () => {
  it('counts what the client must still send, what was received, under review, approved and to fix', () => {
    const counts = documentCounts([
      req({ id: 'a', status: 'required' }),
      req({ id: 'b', status: 'action_required', files: [file()] }),
      req({ id: 'c', status: 'uploaded', files: [file()] }),
      req({ id: 'd', status: 'under_review', files: [file()] }),
      req({ id: 'e', status: 'approved', files: [file()] }),
      req({ id: 'f', status: 'not_applicable' }),
      req({ id: 'g', direction: 'from_manna', status: 'approved', files: [file()] }),
    ]);
    expect(counts).toEqual({ toSubmit: 2, received: 4, underReview: 2, approved: 1, actionRequired: 1 });
  });

  it('lets the client upload only into open requests addressed to them', () => {
    expect(canUpload(req({ status: 'required' }))).toBe(true);
    expect(canUpload(req({ status: 'under_review' }))).toBe(true);
    expect(canUpload(req({ status: 'approved' }))).toBe(false);
    expect(canUpload(req({ status: 'not_applicable' }))).toBe(false);
    expect(canUpload(req({ direction: 'from_manna', status: 'approved' }))).toBe(false);
  });
});

describe('toSubmitGroups and receivedItems', () => {
  it('groups open requests by person in family order, fixes first, then required, then soonest due', () => {
    const groups = toSubmitGroups(doc([
      req({ id: 'opt', required: false, title_en: 'Other' }),
      req({ id: 'late', due_on: '2027-02-01' }),
      req({ id: 'soon', due_on: '2027-01-01' }),
      req({ id: 'fix', status: 'action_required' }),
      req({ id: 'done', status: 'approved' }),
      req({ id: 'mary', dependent_id: SPOUSE }),
      req({ id: 'manna', direction: 'from_manna', status: 'approved' }),
    ]));
    expect(groups.map((g) => g.person.name)).toEqual(['John Smith', 'Mary Smith']);
    expect(groups[0].requests.map((r) => r.id)).toEqual(['fix', 'soon', 'late', 'opt']);
    expect(groups[1].requests.map((r) => r.id)).toEqual(['mary']);
  });

  it('lists one row per document with files, newest first, older versions kept', () => {
    const items = receivedItems(doc([
      req({ id: 'a', files: [file({ id: 'a2', created_at: '2026-12-08T00:00:00Z' }), file({ id: 'a1', created_at: '2026-12-01T00:00:00Z' })] }),
      req({ id: 'b', direction: 'from_manna', status: 'approved', files: [file({ id: 'b1', created_at: '2026-12-09T00:00:00Z' })] }),
      req({ id: 'c' }),
    ]));
    expect(items.map((i) => i.current.id)).toEqual(['b1', 'a2']);
    expect(items[1].older.map((f) => f.id)).toEqual(['a1']);
  });
});

describe('documentActions and documentActivity', () => {
  it('lists required documents still owed, soonest due first, undated last', () => {
    const actions = documentActions(doc([
      req({ id: 'nodate' }),
      req({ id: 'jan', due_on: '2027-01-05' }),
      req({ id: 'dec', due_on: '2026-12-20', status: 'action_required' }),
      req({ id: 'optional', required: false }),
      req({ id: 'sent', status: 'uploaded' }),
    ]));
    expect(actions.map((a) => a.request.id)).toEqual(['dec', 'jan', 'nodate']);
  });

  it('turns client-visible changes into activity lines without staff-only text', () => {
    const copy = {
      approved: (t: string, p: string) => `${t} (${p}) approved`,
      actionRequired: (t: string, p: string) => `${t} (${p}) needs changes`,
      sent: (t: string) => `Manna sent: ${t}`,
    };
    const items = documentActivity(doc([
      req({ id: 'a', status: 'approved', client_updated_at: '2026-12-07T00:00:00Z' }),
      req({ id: 'b', dependent_id: SPOUSE, status: 'action_required', review_note: 'Blurry', client_updated_at: '2026-12-08T00:00:00Z' }),
      req({ id: 'c', direction: 'from_manna', status: 'approved', title_en: 'Agreement', title_vi: null, files: [file({ created_at: '2026-12-09T00:00:00Z' })] }),
      req({ id: 'd', direction: 'from_manna', status: 'approved', title_en: 'Pending send' }),
      req({ id: 'e', status: 'required' }),
    ]), copy, 'en');
    expect(items).toEqual([
      { key: 'd-a', at: '2026-12-07T00:00:00Z', title: 'Passport (John Smith) approved', description: null },
      { key: 'd-b', at: '2026-12-08T00:00:00Z', title: 'Passport (Mary Smith) needs changes', description: 'Blurry' },
      { key: 'd-c', at: '2026-12-09T00:00:00Z', title: 'Manna sent: Agreement', description: null },
    ]);
  });
});

describe('file checks and labels', () => {
  it('accepts PDF, JPG and PNG up to exactly 10 MB, nothing else', () => {
    expect(checkUpload({ type: 'application/pdf', size: 10_485_760 })).toEqual({ ok: true, mime: 'application/pdf' });
    expect(checkUpload({ type: 'application/pdf', size: 10_485_761 })).toEqual({ ok: false, reason: 'size' });
    expect(checkUpload({ type: 'image/heic', size: 10 })).toEqual({ ok: false, reason: 'type' });
    expect(checkUpload({ type: 'constructor', size: 10 })).toEqual({ ok: false, reason: 'type' });
    expect(checkUpload({ type: 'image/png', size: 0 })).toEqual({ ok: false, reason: 'empty' });
  });

  it('formats sizes and overdue dates', () => {
    expect(formatFileSize(320_000)).toBe('313 KB');
    expect(formatFileSize(2_500_000)).toBe('2.4 MB');
    expect(isOverdue('2026-12-05', '2026-12-06')).toBe(true);
    expect(isOverdue('2026-12-06', '2026-12-06')).toBe(false);
    expect(isOverdue(null, '2026-12-06')).toBe(false);
  });
});
