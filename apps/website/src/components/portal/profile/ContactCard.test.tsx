// apps/website/src/components/portal/profile/ContactCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ContactCard } from './ContactCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';
import { MESSAGES_COPY } from '@/lib/portal/messages-copy';
import type { PortalProfile } from '@/lib/portal/profile';

const sendMessage = vi.fn();
const sendJobMessage = vi.fn();
const savePhone = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/messages', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/messages')>()), sendMessage: (...a: unknown[]) => sendMessage(...a), sendJobMessage: (...a: unknown[]) => sendJobMessage(...a) }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), savePhone: (...a: unknown[]) => savePhone(...a) }));

const text = PROFILE_COPY.en;
const profile: PortalProfile = { first_name: 'Bao', middle_name: null, last_name: 'Tran', email: 'b@x.com', phone: '713 555 1234', preferred_language: null };
const view = (over: Partial<Parameters<typeof ContactCard>[0]> = {}) =>
  render(<ContactCard profile={profile} target={{ kind: 'eb3', id: 'e1' }} locale="en" text={text} sendErrors={MESSAGES_COPY.en.errors} onSaved={() => {}} {...over} />);

beforeEach(() => {
  sendMessage.mockReset();
  sendJobMessage.mockReset();
  savePhone.mockReset();
});
afterEach(cleanup);

const openRequest = (index: number) => fireEvent.click(screen.getAllByRole('button', { name: 'Request a change' })[index]);

describe('ContactCard', () => {
  it('shows name, email and phone read-only at first', () => {
    view();
    expect(screen.getByText('Bao Tran')).toBeTruthy();
    expect(screen.getByText('b@x.com')).toBeTruthy();
    expect(screen.getByText('713 555 1234')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('sends a name change request to the target case once, then links to messages', async () => {
    let resolve: (v: unknown) => void = () => {};
    sendMessage.mockReturnValue(new Promise((r) => { resolve = r; }));
    view();
    openRequest(0);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: '  Bao Van Tran ' } });
    const send = screen.getByRole('button', { name: 'Send request' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('e1', 'Name change request: Bao Van Tran');
    await act(async () => resolve({ ok: true, id: 'm1' }));
    expect(await screen.findByText('Your request was sent to Manna.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open messages' }).getAttribute('href')).toBe('/en/portal/messages');
  });

  it('sends a request about a service into that service conversation and links to the service', async () => {
    sendJobMessage.mockResolvedValue({ ok: true, id: 'm1' });
    view({ target: { kind: 'job', id: 'j1' } });
    openRequest(0);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'Bao Van Tran' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(sendJobMessage).toHaveBeenCalledWith('j1', 'Name change request: Bao Van Tran'));
    expect(sendMessage).not.toHaveBeenCalled();
    expect((await screen.findByRole('link', { name: 'Open messages' })).getAttribute('href')).toBe('/en/portal/services/j1');
  });

  it('sends an email change request with the email prefix', async () => {
    sendMessage.mockResolvedValue({ ok: true, id: 'm1' });
    view();
    openRequest(1);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'new@x.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith('e1', 'Email change request: new@x.com'));
  });

  it('keeps the typed text and shows the send error', async () => {
    sendMessage.mockResolvedValue({ ok: false, reason: 'rate' });
    view();
    openRequest(0);
    const box = screen.getByLabelText('What should it be?') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'Bao Van Tran' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES_COPY.en.errors.rate);
    expect(box.value).toBe('Bao Van Tran');
  });

  it('refuses an empty or too long request without sending', () => {
    view();
    openRequest(0);
    fireEvent.submit(screen.getByLabelText('What should it be?').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(text.requestEmpty);
    fireEvent.change(screen.getByLabelText('What should it be?'), { target: { value: 'a'.repeat(501) } });
    fireEvent.submit(screen.getByLabelText('What should it be?').closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(text.requestTooLong);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('asks to contact Manna when there is no open case', () => {
    view({ target: null });
    expect(screen.queryByRole('button', { name: 'Request a change' })).toBeNull();
    expect(screen.getAllByText('Please contact Manna to update this.')).toHaveLength(2);
  });

  it('edits the phone: save once, show the stored value and Saved', async () => {
    const onSaved = vi.fn();
    let resolve: (v: unknown) => void = () => {};
    savePhone.mockReturnValue(new Promise((r) => { resolve = r; }));
    view({ onSaved });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Phone') as HTMLInputElement;
    expect(box.value).toBe('713 555 1234');
    fireEvent.change(box, { target: { value: ' (832) 555-0000 ' } });
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(savePhone).toHaveBeenCalledTimes(1);
    expect(savePhone).toHaveBeenCalledWith('(832) 555-0000');
    await act(async () => resolve({ ok: true, phone: '(832) 555-0000' }));
    expect(await screen.findByText('(832) 555-0000')).toBeTruthy();
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('refuses a bad phone locally and shows the server failure', async () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '713-CALL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe(text.phoneInvalid);
    expect(savePhone).not.toHaveBeenCalled();
    savePhone.mockResolvedValue({ ok: false, reason: 'failed' });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '713 555 9999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.phoneFailed);
  });

  it('cancel restores the read-only phone', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('713 555 1234')).toBeTruthy();
    expect(screen.queryByLabelText('Phone')).toBeNull();
  });
});
