// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FamilyPerson, PortalCaseFamily } from '@/lib/portal/family';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
import { FamilyCenter } from './FamilyCenter';

const TODAY = '2026-12-06';
const principal: FamilyPerson = {
  id: null, relation: 'principal', first_name: 'Lan', middle_name: null, last_name: 'Nguyen', date_of_birth: '1988-03-10',
  country_of_birth: 'Vietnam', citizenship_country: 'Vietnam', passport_last4: '4567', passport_expires_on: '2027-02-01',
  applicant_status: 'principal', client_note: null, client_updated_at: null,
};
const child: FamilyPerson = {
  id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', date_of_birth: '2015-06-01',
  country_of_birth: null, citizenship_country: null, passport_last4: null, passport_expires_on: null,
  applicant_status: 'included', client_note: 'Bring the birth certificate', client_updated_at: '2026-12-01T00:00:00Z',
};
const family = (over: Partial<PortalCaseFamily> = {}): PortalCaseFamily => ({ eb3_case_id: 'c1', stage: 'nvc', people: [principal, child], requests: [], ...over });

afterEach(cleanup);

describe('FamilyCenter', () => {
  it('lists everyone with role, age, category and status badges', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    const list = screen.getByRole('list', { name: 'Family' });
    const lan = within(list).getByRole('button', { name: /Lan Nguyen/ });
    expect(lan.textContent).toContain('Principal applicant');
    expect(lan.textContent).toContain('38 years old');
    expect(lan.textContent).toContain('Complete');
    expect(lan.textContent).toContain('Passport expiring');
    const bao = within(list).getByRole('button', { name: /Bao Tran/ });
    expect(bao.textContent).toContain('Child');
    expect(bao.textContent).toContain('11 years old');
    expect(bao.textContent).toContain('Included');
    expect(bao.textContent).toContain('Incomplete');
  });

  it('shows details with a masked passport and what is still needed', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    const details = screen.getByRole('region', { name: 'Lan Nguyen' });
    expect(within(details).getByText('••••4567')).toBeTruthy();
    expect(within(details).queryByText(/C1234567/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Bao Tran/ }));
    const baoDetails = screen.getByRole('region', { name: 'Bao Tran' });
    expect(within(baoDetails).getByText('Manna still needs: citizenship, passport number, a valid passport expiry date')).toBeTruthy();
    expect(within(baoDetails).getByText('Bring the birth certificate')).toBeTruthy();
    expect(within(baoDetails).getAllByText('Not provided').length).toBeGreaterThan(0);
  });

  it('shows this person’s requests with status and reply, and tolerates a request for a removed person', () => {
    render(
      <FamilyCenter
        family={family({
          requests: [
            { id: 'r1', dependent_id: null, for_principal: true, person_label: 'Lan Nguyen', message: 'Middle name is Thi', status: 'resolved', staff_reply: 'Fixed', created_at: '2026-12-02T00:00:00Z', resolved_at: '2026-12-03T00:00:00Z' },
            { id: 'r2', dependent_id: null, for_principal: false, person_label: 'Old Name', message: 'x', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
          ],
        })}
        locale="en"
        onChanged={vi.fn()}
        today={TODAY}
      />,
    );
    const details = screen.getByRole('region', { name: 'Lan Nguyen' });
    expect(within(details).getByText('Middle name is Thi')).toBeTruthy();
    expect(within(details).getByText('Handled')).toBeTruthy();
    expect(within(details).getByText(/Fixed/)).toBeTruthy();
    expect(within(details).queryByText('Old Name')).toBeNull();
    expect(within(details).queryByText('x')).toBeNull();
    const removed = screen.getByRole('region', { name: 'Requests about people no longer listed' });
    expect(within(removed).getByText('Old Name')).toBeTruthy();
    expect(within(removed).getByText('x')).toBeTruthy();
    expect(within(removed).queryByRole('button')).toBeNull();
  });

  it('keeps a principal request in the principal panel and out of the removed-people block', () => {
    render(
      <FamilyCenter
        family={family({
          requests: [
            { id: 'r1', dependent_id: null, for_principal: true, person_label: 'Lan Nguyen', message: 'Fix my DOB', status: 'open', staff_reply: null, created_at: '2026-12-02T00:00:00Z', resolved_at: null },
          ],
        })}
        locale="en"
        onChanged={vi.fn()}
        today={TODAY}
      />,
    );
    const details = screen.getByRole('region', { name: 'Lan Nguyen' });
    expect(within(details).getByText('Fix my DOB')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Requests about people no longer listed' })).toBeNull();
  });

  it('opens the correction dialog for the selected person', () => {
    render(<FamilyCenter family={family()} locale="en" onChanged={vi.fn()} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Request a correction' }));
    expect(screen.getByRole('dialog', { name: 'Request a correction for Lan Nguyen' })).toBeTruthy();
  });

  it('is read-only on a cancelled case', () => {
    render(<FamilyCenter family={family({ stage: 'cancelled' })} locale="en" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.queryByRole('button', { name: 'Request a correction' })).toBeNull();
    expect(screen.getByText('This case is closed, so corrections can no longer be requested here.')).toBeTruthy();
  });

  it('explains an empty family and shows the footnote, in Vietnamese too', () => {
    render(<FamilyCenter family={family({ people: [principal] })} locale="vi" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.getByText('Hồ sơ chưa có người đi kèm nào. Nếu thiếu ai, bạn hãy gửi yêu cầu sửa.')).toBeTruthy();
    expect(screen.getByText('Thông tin pháp lý chỉ Manna được sửa. Tuổi được tính từ ngày sinh.')).toBeTruthy();
    expect(screen.getAllByText(/38 tuổi/).length).toBeGreaterThan(0);
  });

  it('shows "—" for an age it cannot compute', () => {
    render(<FamilyCenter family={family({ people: [{ ...principal, date_of_birth: '2030-01-01' }] })} locale="en" onChanged={vi.fn()} today={TODAY} />);
    expect(screen.getByRole('button', { name: /Lan Nguyen/ }).textContent).toContain('—');
  });
});
