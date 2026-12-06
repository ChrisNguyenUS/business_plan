// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FamilyPerson } from '@/lib/portal/family';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
import { CorrectionDialog } from './CorrectionDialog';

const person: FamilyPerson = {
  id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', date_of_birth: null,
  country_of_birth: null, citizenship_country: null, passport_last4: null, passport_expires_on: null,
  applicant_status: 'included', client_note: null, client_updated_at: null,
};

function setup(send = vi.fn().mockResolvedValue('r1')) {
  const onClose = vi.fn();
  const onSent = vi.fn();
  render(<CorrectionDialog caseId="c1" person={person} locale="en" onClose={onClose} onSent={onSent} send={send} />);
  return { send, onClose, onSent, box: screen.getByLabelText('What should we correct?') };
}

afterEach(cleanup);

describe('CorrectionDialog', () => {
  it('sends once, shows success, and reports the change', async () => {
    let resolve!: (v: string) => void;
    const send = vi.fn().mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const { onSent, box } = setup(send);
    fireEvent.change(box, { target: { value: 'DOB is 2015-06-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sending…' }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ caseId: 'c1', dependentId: 'd1', message: 'DOB is 2015-06-02' });
    resolve('r1');
    expect(await screen.findByText('Sent. Manna will update your details and reply here.')).toBeTruthy();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('refuses empty and too-long text without calling the server', () => {
    const { send, box } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert').textContent).toContain('Please write what should be corrected.');
    fireEvent.change(box, { target: { value: 'x'.repeat(1001) } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert').textContent).toContain('Please keep it under 1000 characters.');
    expect(send).not.toHaveBeenCalled();
  });

  it('shows an error when the server refuses or throws, and lets the client retry', async () => {
    const send = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('r1');
    const { box } = setup(send);
    fireEvent.change(box, { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('We could not send your request. Please try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect((await screen.findByRole('alert')).textContent).toContain('We could not send your request.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Sent. Manna will update your details and reply here.')).toBeTruthy();
  });

  it('ignores Close while sending, closes otherwise', async () => {
    let resolve!: (v: string) => void;
    const send = vi.fn().mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const { onClose, box } = setup(send);
    fireEvent.change(box, { target: { value: 'fix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    resolve('r1');
    await screen.findByText('Sent. Manna will update your details and reply here.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
