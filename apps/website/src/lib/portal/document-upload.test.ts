import { describe, expect, it, vi } from 'vitest';
import { addOtherDocument, addOtherJobDocument, signedDocumentUrl, uploadDocument, uploadJobDocument } from './document-upload';

const ID = '55555555-5555-4555-8555-555555555555';

function client({ uploadError = null as string | null, rpcError = null as string | null, rpcData = null as unknown } = {}) {
  const upload = vi.fn(async () => ({ error: uploadError ? { message: uploadError } : null }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: 'https://s/signed' }, error: null }));
  const rpc = vi.fn(async () => ({ data: rpcData, error: rpcError ? { message: rpcError } : null }));
  return { upload, createSignedUrl, rpc, c: { storage: { from: vi.fn(() => ({ upload, createSignedUrl })) }, rpc } as never };
}

describe('uploadDocument', () => {
  it('uploads to an id-only path without overwriting, then records it with the comment', async () => {
    const k = client();
    const file = new File(['%PDF'], 'Hộ chiếu của tôi.pdf', { type: 'application/pdf' });
    expect(await uploadDocument(k.c, { caseId: 'c1', requestId: 'r1', file, comment: '  front page ' }, () => ID)).toEqual({ ok: true });
    expect(k.upload).toHaveBeenCalledWith(`eb3/c1/r1/${ID}.pdf`, file, { contentType: 'application/pdf', upsert: false });
    expect(k.rpc).toHaveBeenCalledWith('portal_record_document_file', {
      p_request_id: 'r1', p_storage_path: `eb3/c1/r1/${ID}.pdf`, p_file_name: 'Hộ chiếu của tôi.pdf', p_mime_type: 'application/pdf', p_size_bytes: 4, p_comment: 'front page',
    });
  });

  it('refuses a bad file before any network call', async () => {
    const k = client();
    expect(await uploadDocument(k.c, { caseId: 'c1', requestId: 'r1', file: new File(['x'], 'a.heic', { type: 'image/heic' }), comment: '' })).toEqual({ ok: false, reason: 'type' });
    expect(k.upload).not.toHaveBeenCalled();
  });

  it('reports which step failed', async () => {
    const png = new File(['x'], 'a.png', { type: 'image/png' });
    const up = client({ uploadError: 'denied' });
    expect(await uploadDocument(up.c, { caseId: 'c1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'upload' });
    expect(up.rpc).not.toHaveBeenCalled();
    const rec = client({ rpcError: 'closed' });
    expect(await uploadDocument(rec.c, { caseId: 'c1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'record' });
  });
});

describe('addOtherDocument and signedDocumentUrl', () => {
  it('creates the client document and returns its id, or null on error', async () => {
    const ok = client({ rpcData: 'r9' });
    expect(await addOtherDocument(ok.c, { caseId: 'c1', dependentId: null, title: ' Bank letter ' })).toBe('r9');
    expect(ok.rpc).toHaveBeenCalledWith('portal_add_other_document', { p_eb3_case_id: 'c1', p_dependent_id: null, p_title: 'Bank letter' });
    expect(await addOtherDocument(client({ rpcError: 'x' }).c, { caseId: 'c1', dependentId: null, title: 'a' })).toBeNull();
  });

  it('signs for 300 seconds, as a download with the original name when asked', async () => {
    const k = client();
    expect(await signedDocumentUrl(k.c, 'eb3/a.pdf', 'scan.pdf')).toBe('https://s/signed');
    expect(k.createSignedUrl).toHaveBeenCalledWith('eb3/a.pdf', 300, { download: 'scan.pdf' });
    await signedDocumentUrl(k.c, 'eb3/a.pdf', null);
    expect(k.createSignedUrl).toHaveBeenLastCalledWith('eb3/a.pdf', 300, undefined);
  });
});

describe('job documents', () => {
  it('uploads under jobs/ and records through the job RPC', async () => {
    const k = client();
    const file = new File(['%PDF'], 'lease.pdf', { type: 'application/pdf' });
    expect(await uploadJobDocument(k.c, { jobId: 'j1', requestId: 'r1', file, comment: ' p2 ' }, () => ID)).toEqual({ ok: true });
    expect(k.upload).toHaveBeenCalledWith(`jobs/j1/r1/${ID}.pdf`, file, { contentType: 'application/pdf', upsert: false });
    expect(k.rpc).toHaveBeenCalledWith('portal_record_job_document_file', {
      p_request_id: 'r1', p_storage_path: `jobs/j1/r1/${ID}.pdf`, p_file_name: 'lease.pdf', p_mime_type: 'application/pdf', p_size_bytes: 4, p_comment: 'p2',
    });
  });

  it('reports a closed request as a record failure', async () => {
    const k = client({ rpcError: 'This document is not open for upload.' });
    const png = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await uploadJobDocument(k.c, { jobId: 'j1', requestId: 'r1', file: png, comment: '' }, () => ID)).toEqual({ ok: false, reason: 'record' });
  });

  it('adds a client document to a job', async () => {
    const ok = client({ rpcData: 'r9' });
    expect(await addOtherJobDocument(ok.c, { jobId: 'j1', title: ' Lease ' })).toBe('r9');
    expect(ok.rpc).toHaveBeenCalledWith('portal_add_other_job_document', { p_job_id: 'j1', p_title: 'Lease' });
    expect(await addOtherJobDocument(client({ rpcError: 'x' }).c, { jobId: 'j1', title: 'a' })).toBeNull();
  });
});
