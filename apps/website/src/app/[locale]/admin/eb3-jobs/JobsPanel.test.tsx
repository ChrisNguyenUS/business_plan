// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Eb3JobRow } from '@/lib/services/eb3-jobs';

const saveEb3Job = vi.hoisted(() => vi.fn());
const setEb3JobStatus = vi.hoisted(() => vi.fn());
const deleteEb3Job = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock('./actions', () => ({ saveEb3Job, setEb3JobStatus, deleteEb3Job }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import JobsPanel from './JobsPanel';

const row: Eb3JobRow = {
  id: 'id-1', title_vi: 'Phụ bếp', title_en: 'Kitchen helper', employer_name: 'Example Foods', city: null, state: 'TX',
  industry: 'restaurant', wage_hourly: 14.5, english: 'none', housing: 'none', openings: null, status: 'open',
  image_url: null, logo_url: null, sort_order: 0, published: false,
  more_states: [], wage_max: null, program_fee: null, fee_covers: 'principal', dependent_fee: null, summary_vi: null, summary_en: null, updated_at: '2026-12-25T10:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const f of [saveEb3Job, setEb3JobStatus, deleteEb3Job]) f.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe('JobsPanel', () => {
  it('adds a job that starts hidden from the website', async () => {
    render(<JobsPanel rows={[]} />);
    fireEvent.click(screen.getByText('Thêm công việc'));
    fireEvent.change(screen.getByLabelText('Tên việc (tiếng Việt)'), { target: { value: 'Phụ bếp' } });
    fireEvent.change(screen.getByLabelText('Tiểu bang'), { target: { value: 'TX' } });
    fireEvent.click(screen.getByText('Lưu'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(saveEb3Job).toHaveBeenCalledWith(null, expect.objectContaining({ title_vi: 'Phụ bếp', state: 'TX', published: false }));
  });

  it('keeps the form open and shows why a save was refused', async () => {
    saveEb3Job.mockResolvedValue({ ok: false, errors: ['Tiểu bang: chưa chọn.'] });
    render(<JobsPanel rows={[row]} />);
    fireEvent.click(screen.getByLabelText('Sửa Phụ bếp'));
    expect((screen.getByLabelText(/Lương mỗi giờ/) as HTMLInputElement).value).toBe('14.5');
    fireEvent.click(screen.getByText('Lưu'));
    expect(await screen.findByText('Tiểu bang: chưa chọn.')).toBeTruthy();
    expect(saveEb3Job.mock.calls[0][0]).toBe('id-1');
    expect(screen.getByText('Sửa công việc')).toBeTruthy();
  });

  it('closes a job from the list, and deletes only after a confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<JobsPanel rows={[row]} />);
    fireEvent.change(screen.getByLabelText('Trạng thái của Phụ bếp'), { target: { value: 'closed' } });
    await waitFor(() => expect(setEb3JobStatus).toHaveBeenCalledWith('id-1', 'closed'));
    await waitFor(() => expect((screen.getByLabelText('Xóa Phụ bếp') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByLabelText('Xóa Phụ bếp'));
    expect(confirm).toHaveBeenCalled();
    expect(deleteEb3Job).not.toHaveBeenCalled();
  });
});
