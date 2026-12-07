import { afterEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { jobDocsDone, jobDocsFromManna, jobDocsToSubmit, loadJobDocsDue, loadJobDocuments, parseDocCounts, parseJobDocuments, type PortalJobDocRequest } from './job-documents';

afterEach(() => rpc.mockReset());

const file = { id: 'f1', storage_path: 'jobs/j/r/f.pdf', file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, uploaded_by_staff: true, comment: null, created_at: '2026-12-07T00:00:00Z' };
const row = (over: Record<string, unknown> = {}) => ({
  id: 'r1', direction: 'to_client', source: 'staff', title_en: 'ID', title_vi: 'Giấy tờ', instructions: null, due_on: null,
  status: 'required', review_note: null, updated_at: '2026-12-07T00:00:00Z', files: [], ...over,
});

describe('parseJobDocuments', () => {
  it('copies known fields only and drops broken rows and files', () => {
    const doc = parseJobDocuments({
      job_id: 'j1',
      requests: [row({ internal_note: 'secret', files: [file, { id: 'bad' }] }), { id: 'x' }, row({ id: 'r2', status: 'weird' })],
    });
    expect(doc?.job_id).toBe('j1');
    expect(doc?.requests).toHaveLength(1);
    expect(doc?.requests[0].files).toHaveLength(1);
    expect(JSON.stringify(doc)).not.toContain('secret');
    expect(parseJobDocuments(null)).toBeNull();
    expect(parseJobDocuments({ requests: [] })).toBeNull();
  });
});

describe('groups', () => {
  const r = (over: Partial<PortalJobDocRequest>): PortalJobDocRequest => ({
    id: 'r', direction: 'to_client', source: 'staff', title_en: 'B', title_vi: null, instructions: null, due_on: null,
    status: 'required', review_note: null, updated_at: '', files: [], ...over,
  });
  it('lists what the client still has to deal with, fixes first, then soonest due', () => {
    const doc = { job_id: 'j', requests: [
      r({ id: 'a', title_en: 'A', due_on: '2026-12-20' }),
      r({ id: 'b', due_on: '2026-12-10' }),
      r({ id: 'c', status: 'action_required' }),
      r({ id: 'd', status: 'approved' }),
      r({ id: 'e', status: 'not_applicable' }),
      r({ id: 'f', status: 'uploaded' }),
      r({ id: 'm', direction: 'from_manna', status: 'approved', files: [{ ...file, mime_type: 'application/pdf' as const }] }),
    ] };
    expect(jobDocsToSubmit(doc).map((x) => x.id)).toEqual(['c', 'b', 'a', 'f']);
    expect(jobDocsFromManna(doc).map((x) => x.id)).toEqual(['m']);
  });

  it('keeps approved client documents that have files, so they stay downloadable', () => {
    const f = { ...file, mime_type: 'application/pdf' as const };
    const doc = { job_id: 'j', requests: [r({ id: 'a', status: 'approved', files: [f] }), r({ id: 'b', status: 'approved' }), r({ id: 'c' })] };
    expect(jobDocsDone(doc).map((x) => x.id)).toEqual(['a']);
  });
});

describe('loaders', () => {
  it('loads one job and returns null on an error', async () => {
    rpc.mockResolvedValueOnce({ data: { job_id: 'j1', requests: [] }, error: null });
    expect(await loadJobDocuments('j1')).toEqual({ job_id: 'j1', requests: [] });
    expect(rpc).toHaveBeenCalledWith('portal_my_job_documents', { p_job_id: 'j1' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Unknown service.' } });
    expect(await loadJobDocuments('j1')).toBeNull();
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await loadJobDocuments('j1')).toBeNull();
  });

  it('loads due counts per job', async () => {
    expect(parseDocCounts([{ job_id: 'j1', due: 2 }, { job_id: 'j2', due: '1' }, { due: 3 }, 'x'])).toEqual({ j1: 2, j2: 0 });
    rpc.mockResolvedValueOnce({ data: [{ job_id: 'j1', due: 1 }], error: null });
    expect(await loadJobDocsDue()).toEqual({ j1: 1 });
    expect(rpc).toHaveBeenCalledWith('portal_job_document_counts');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    expect(await loadJobDocsDue()).toBeNull();
  });
});
