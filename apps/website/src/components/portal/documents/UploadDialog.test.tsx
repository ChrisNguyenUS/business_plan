// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UploadDialog } from './UploadDialog';
import { addOtherDocument, addOtherJobDocument, uploadDocument, uploadJobDocument } from '@/lib/portal/document-upload';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalDocRequest } from '@/lib/portal/documents';

vi.mock('@/lib/portal/document-upload', () => ({ uploadDocument: vi.fn(), addOtherDocument: vi.fn(), uploadJobDocument: vi.fn(), addOtherJobDocument: vi.fn(), signedDocumentUrl: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const people = [{ id: null, name: 'John Smith', relation: 'principal' as const }, { id: 'd1', name: 'Mary Smith', relation: 'spouse' as const }];
const request = { id: 'r1', title_en: 'Passport', title_vi: 'Hộ chiếu' } as PortalDocRequest;
const pdf = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });

function open(req: PortalDocRequest | null, onUploaded = vi.fn(), onClose = vi.fn()) {
  render(<UploadDialog target={{ kind: 'eb3', caseId: 'c1', people }} request={req} locale="en" onClose={onClose} onUploaded={onUploaded} />);
  return { onUploaded, onClose };
}

describe('UploadDialog', () => {
  it('shows the rules, uploads the chosen file with the comment, and reports success', async () => {
    vi.mocked(uploadDocument).mockResolvedValue({ ok: true });
    const { onUploaded } = open(request);
    expect(screen.getByRole('dialog', { name: 'Upload: Passport' })).toBeTruthy();
    expect(screen.getByText('PDF, JPG or PNG · up to 10 MB')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.change(screen.getByLabelText('Comment for Manna (optional)'), { target: { value: 'front page' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    expect(uploadDocument).toHaveBeenCalledWith({}, { caseId: 'c1', requestId: 'r1', file: pdf, comment: 'front page' });
    expect(screen.getByRole('status').textContent).toBe('Uploaded. Manna will review it.');
  });

  it('refuses a wrong type or a big file before uploading', () => {
    open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [new File(['x'], 'a.heic', { type: 'image/heic' })] } });
    expect(screen.getByRole('alert').textContent).toBe('Only PDF, JPG or PNG files can be uploaded.');
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 10_485_761 });
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [big] } });
    expect(screen.getByRole('alert').textContent).toBe('This file is larger than 10 MB.');
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it('accepts a dropped file', () => {
    open(request);
    fireEvent.drop(screen.getByText('or drag it here'), { dataTransfer: { files: [pdf] } });
    expect(screen.getByText('scan.pdf')).toBeTruthy();
  });

  it('explains which step failed', async () => {
    vi.mocked(uploadDocument).mockResolvedValue({ ok: false, reason: 'record' });
    const { onUploaded } = open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The file was sent but could not be saved. Please try again.');
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('for "Other": needs a name, creates the document for the chosen person, then uploads into it', async () => {
    vi.mocked(addOtherDocument).mockResolvedValue('r9');
    vi.mocked(uploadDocument).mockResolvedValue({ ok: true });
    open(null);
    expect(screen.getByRole('dialog', { name: 'Upload another document' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(screen.getByRole('alert').textContent).toBe('Please name the document.');
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Bank letter' } });
    fireEvent.change(screen.getByLabelText('For'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(uploadDocument).toHaveBeenCalled());
    expect(addOtherDocument).toHaveBeenCalledWith({}, { caseId: 'c1', dependentId: 'd1', title: 'Bank letter' });
    expect(vi.mocked(uploadDocument).mock.calls[0][1]).toMatchObject({ requestId: 'r9' });
  });

  it('shows an error and re-enables the button when the upload throws', async () => {
    vi.mocked(uploadDocument).mockRejectedValue(new Error('network'));
    const { onUploaded } = open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect((await screen.findByRole('alert')).textContent).toBe(PORTAL_COPY.en.documents.dialog.errors.upload);
    expect((screen.getByRole('button', { name: 'Upload' }) as HTMLButtonElement).disabled).toBe(false);
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('shows the add error when creating the Other document throws', async () => {
    vi.mocked(addOtherDocument).mockRejectedValue(new Error('uuid'));
    open(null);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Bank letter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect((await screen.findByRole('alert')).textContent).toBe(PORTAL_COPY.en.documents.dialog.errors.add);
    expect((screen.getByRole('button', { name: 'Upload' }) as HTMLButtonElement).disabled).toBe(false);
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it('retries an "Other" upload without creating the document twice', async () => {
    vi.mocked(addOtherDocument).mockResolvedValue('r9');
    vi.mocked(uploadDocument).mockResolvedValueOnce({ ok: false, reason: 'upload' }).mockResolvedValueOnce({ ok: true });
    open(null);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Bank letter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await screen.findByRole('alert');
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(uploadDocument).toHaveBeenCalledTimes(2));
    expect(addOtherDocument).toHaveBeenCalledTimes(1);
    expect(vi.mocked(uploadDocument).mock.calls[1][1]).toMatchObject({ requestId: 'r9' });
  });

  it('refreshes the list when an "Other" request was created but the dialog closes without an upload', async () => {
    vi.mocked(addOtherDocument).mockResolvedValue('r9');
    vi.mocked(uploadDocument).mockResolvedValue({ ok: false, reason: 'upload' });
    const { onUploaded, onClose } = open(null);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Bank letter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores Cancel and Escape while an upload is running', async () => {
    let finish: (v: { ok: true }) => void = () => undefined;
    vi.mocked(uploadDocument).mockReturnValue(new Promise((r) => { finish = r; }));
    const { onClose } = open(request);
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    finish({ ok: true });
    await screen.findByRole('status');
  });

  it('closes on Cancel and on Escape', () => {
    const { onClose } = open(request);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('adds and uploads a job document without asking for a person', async () => {
    vi.mocked(addOtherJobDocument).mockResolvedValue('r9');
    vi.mocked(uploadJobDocument).mockResolvedValue({ ok: true });
    const onUploaded = vi.fn();
    render(<UploadDialog target={{ kind: 'job', jobId: 'j1' }} request={null} locale="en" onClose={() => {}} onUploaded={onUploaded} />);
    expect(screen.queryByLabelText('For')).toBeNull();
    fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Lease' } });
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    expect(addOtherJobDocument).toHaveBeenCalledWith({}, { jobId: 'j1', title: 'Lease' });
    expect(uploadJobDocument).toHaveBeenCalledWith({}, expect.objectContaining({ jobId: 'j1', requestId: 'r9' }));
    expect(uploadDocument).not.toHaveBeenCalled();
  });
});
