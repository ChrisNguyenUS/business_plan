// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJobDocuments } from '@/lib/portal/job-documents';

const load = vi.fn<(id: string) => Promise<PortalJobDocuments | null>>();
vi.mock('@/lib/portal/job-documents', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/job-documents')>()), loadJobDocuments: (id: string) => load(id) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('../documents/UploadDialog', () => ({
  UploadDialog: (p: { target: { kind: string; jobId: string }; request: { id: string } | null; onClose: () => void; onUploaded: () => void }) => (
    <div role="dialog">
      dialog {p.target.kind} {p.target.jobId} {p.request?.id ?? 'other'}
      <button onClick={p.onUploaded}>finish</button>
      <button onClick={p.onClose}>close</button>
    </div>
  ),
}));

import { JobDocuments } from './JobDocuments';

afterEach(() => {
  cleanup();
  load.mockReset();
});

const file = { id: 'f1', storage_path: 'jobs/j1/m/f.pdf', file_name: 'ein.pdf', mime_type: 'application/pdf' as const, size_bytes: 2048, uploaded_by_staff: true, comment: null, created_at: '2026-12-07T00:00:00Z' };
const doc: PortalJobDocuments = {
  job_id: 'j1',
  requests: [
    { id: 'a', direction: 'to_client', source: 'staff', title_en: 'Passport', title_vi: 'Hộ chiếu', instructions: 'Both pages', due_on: '2026-01-01', status: 'action_required', review_note: 'Too blurry', updated_at: '', files: [] },
    { id: 'b', direction: 'to_client', source: 'client', title_en: 'Lease', title_vi: 'Lease', instructions: null, due_on: null, status: 'approved', review_note: null, updated_at: '', files: [{ ...file, id: 'f2', uploaded_by_staff: false, file_name: 'lease.pdf' }] },
    { id: 'm', direction: 'from_manna', source: 'staff', title_en: 'EIN letter', title_vi: 'Thư EIN', instructions: null, due_on: null, status: 'approved', review_note: null, updated_at: '', files: [file] },
  ],
};

describe('JobDocuments', () => {
  it('shows what to submit with the fix note, done documents and Manna files', async () => {
    load.mockResolvedValue(doc);
    render(<JobDocuments jobId="j1" locale="vi" copy={PORTAL_COPY.vi} onChanged={() => {}} />);
    const submit = await screen.findByRole('region', { name: 'Bạn cần nộp' });
    expect(within(submit).getByText('Hộ chiếu')).toBeTruthy();
    expect(within(submit).getByText('Cần làm lại')).toBeTruthy();
    expect(within(submit).getByText(/Too blurry/)).toBeTruthy();
    expect(within(submit).getByText(/Both pages/)).toBeTruthy();
    expect(within(submit).getByText(/Quá hạn/)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Đã xong' })).getByText('Lease')).toBeTruthy();
    const manna = screen.getByRole('region', { name: 'Manna gửi bạn' });
    expect(within(manna).getByText('Thư EIN')).toBeTruthy();
    expect(within(manna).getByRole('button', { name: 'Tải về: Thư EIN' })).toBeTruthy();
    expect(load).toHaveBeenCalledWith('j1');
  });

  it('uploads into a request and reloads the list and the counts after', async () => {
    load.mockResolvedValue(doc);
    const onChanged = vi.fn();
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Upload: Passport' }));
    expect(screen.getByRole('dialog').textContent).toContain('dialog job j1 a');
    await act(async () => fireEvent.click(screen.getByText('finish')));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(onChanged).toHaveBeenCalled();
  });

  it('adds another document; closing the dialog still refreshes', async () => {
    load.mockResolvedValue({ job_id: 'j1', requests: [] });
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect(await screen.findByText('Manna has not asked for any documents for this service.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add another document' }));
    expect(screen.getByRole('dialog').textContent).toContain('dialog job j1 other');
    fireEvent.click(screen.getByText('close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it('shows older file versions under the document', async () => {
    const older = { ...file, id: 'f0', uploaded_by_staff: false, file_name: 'old.pdf', created_at: '2026-12-01T00:00:00Z' };
    load.mockResolvedValue({ job_id: 'j1', requests: [{ ...doc.requests[2], files: [file, older] }] });
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect(await screen.findByText('1 earlier version')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Download/ })).toHaveLength(2);
  });

  it('shows a loading message until the documents arrive', async () => {
    load.mockReturnValue(new Promise(() => {}));
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe('Loading documents…');
  });

  it('shows a retry when loading fails', async () => {
    load.mockResolvedValueOnce(null).mockResolvedValueOnce({ job_id: 'j1', requests: [] });
    render(<JobDocuments jobId="j1" locale="en" copy={PORTAL_COPY.en} onChanged={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your documents.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
