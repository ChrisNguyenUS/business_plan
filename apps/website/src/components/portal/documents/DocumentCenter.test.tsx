// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DocumentCenter } from './DocumentCenter';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalCaseDocuments, PortalDocFile, PortalDocRequest } from '@/lib/portal/documents';

const signed = vi.fn(async () => 'https://s/signed');
vi.mock('@/lib/portal/document-upload', () => ({
  signedDocumentUrl: (...a: unknown[]) => signed(...(a as [])),
  uploadDocument: vi.fn(),
  addOtherDocument: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

afterEach(cleanup);

const file = (over: Partial<PortalDocFile> = {}): PortalDocFile => ({
  id: 'f1', storage_path: 'eb3/c1/r1/f1.pdf', file_name: 'passport.pdf', mime_type: 'application/pdf', size_bytes: 2_500_000,
  uploaded_by_staff: false, comment: null, created_at: '2026-12-05T10:00:00Z', ...over,
});
const req = (over: Partial<PortalDocRequest> = {}): PortalDocRequest => ({
  id: 'r1', dependent_id: null, category_en: 'Personal Identity', category_vi: 'Nhân thân', direction: 'to_client', source: 'staff',
  title_en: 'Passport', title_vi: 'Hộ chiếu', required: true, requested_on: '2026-12-01', due_on: null, instructions: null,
  status: 'required', review_note: null, client_updated_at: '2026-12-01T00:00:00Z', files: [], ...over,
});
const doc = (requests: PortalDocRequest[]): PortalCaseDocuments => ({
  eb3_case_id: 'c1',
  people: [{ id: null, name: 'John Smith', relation: 'principal' }, { id: 'd1', name: 'Mary Smith', relation: 'spouse' }],
  requests,
});
const view = (requests: PortalDocRequest[], locale: 'en' | 'vi' = 'en') =>
  render(<DocumentCenter doc={doc(requests)} locale={locale} onChanged={() => undefined} today="2026-12-06" />);

describe('DocumentCenter', () => {
  it('shows the counts and the documents to submit grouped by person', () => {
    view([
      req({ id: 'a', due_on: '2026-12-01', instructions: 'All pages, color scan' }),
      req({ id: 'b', dependent_id: 'd1', title_en: 'Birth certificate', status: 'action_required', review_note: 'The scan is cut off', files: [file()] }),
      req({ id: 'c', status: 'approved', files: [file({ id: 'f2' })] }),
    ]);
    const summary = screen.getByRole('region', { name: 'Document summary' });
    expect(within(summary).getByText('To submit').nextElementSibling?.textContent).toBe('2');
    expect(within(summary).getByText('Approved').nextElementSibling?.textContent).toBe('1');
    const john = screen.getByRole('heading', { name: 'John Smith' }).parentElement!;
    expect(john.textContent).toContain('Passport');
    expect(john.textContent).toContain('Overdue since Dec 1, 2026');
    expect(john.textContent).toContain('All pages, color scan');
    const mary = screen.getByRole('heading', { name: 'Mary Smith' }).parentElement!;
    expect(mary.textContent).toContain('The scan is cut off');
    expect(within(mary).getByRole('button', { name: 'Upload new version: Birth certificate' })).toBeTruthy();
  });

  it('shows the empty state when Manna has asked for nothing', () => {
    view([]);
    expect(screen.getByText('Manna has not requested any documents yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload another document' })).toBeTruthy();
  });

  it('lists received files with type, size and status', () => {
    view([
      req({ status: 'under_review', files: [file(), file({ id: 'old', created_at: '2026-12-01T00:00:00Z' })] }),
      req({ id: 'm', direction: 'from_manna', status: 'approved', title_en: 'Service agreement', files: [file({ id: 'm1', file_name: 'agreement.pdf', uploaded_by_staff: true, created_at: '2026-12-06T00:00:00Z', storage_path: 'eb3/c1/m/m1.pdf' })] }),
    ]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Service agreement');
    expect(rows[0].textContent).toContain('From Manna');
    expect(rows[1].textContent).toContain('PDF · 2.4 MB');
    expect(rows[1].textContent).toContain('Under review');
    expect(rows[1].textContent).toContain('1 earlier version');
  });

  it('lists an approved document with no file, with no upload or download', () => {
    view([req({ id: 'paper', status: 'approved', title_en: 'Passport', files: [] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    const row = screen.getByRole('listitem');
    expect(row.textContent).toContain('Passport');
    expect(row.textContent).toContain('Manna has this document. No upload needed.');
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Upload new version/ })).toBeNull();
  });

  it('downloads through a signed link in the same tab', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    view([req({ direction: 'from_manna', status: 'approved', title_en: 'Service agreement', files: [file({ id: 'm1', file_name: 'agreement.pdf', storage_path: 'eb3/c1/m/m1.pdf' })] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download: Service agreement' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://s/signed'));
    expect(signed).toHaveBeenCalledWith({}, 'eb3/c1/m/m1.pdf', 'agreement.pdf');
    vi.unstubAllGlobals();
  });

  it('opens a window synchronously on View, then points it at the signed link', async () => {
    const fake = { opener: 'x' as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockImplementation(() => fake as unknown as Window);
    view([req({ status: 'under_review', files: [file()] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    fireEvent.click(screen.getByRole('button', { name: /^View:/ }));
    expect(open).toHaveBeenCalledWith('', '_blank');
    await waitFor(() => expect(fake.location.href).toBe('https://s/signed'));
    expect(fake.opener).toBeNull();
    open.mockRestore();
  });

  it('shows the open error when the signed link request throws', async () => {
    signed.mockRejectedValueOnce(new Error('network'));
    view([req({ status: 'under_review', files: [file()] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    const fake = { opener: 'x' as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockImplementation(() => fake as unknown as Window);
    fireEvent.click(screen.getByRole('button', { name: /^View:/ }));
    expect((await screen.findByRole('alert')).textContent).toBe(PORTAL_COPY.en.documents.openError);
    expect(fake.close).toHaveBeenCalled();
    open.mockRestore();
  });

  it('never offers a new version for an approved document', () => {
    view([req({ status: 'approved', files: [file()] })]);
    fireEvent.click(screen.getByRole('tab', { name: 'Documents Received' }));
    expect(screen.queryByRole('button', { name: /Upload new version/ })).toBeNull();
  });

  it('speaks Vietnamese', () => {
    view([req()], 'vi');
    expect(screen.getByRole('tab', { name: 'Giấy tờ cần nộp' })).toBeTruthy();
    expect(screen.getByText('Hộ chiếu')).toBeTruthy();
  });
});
