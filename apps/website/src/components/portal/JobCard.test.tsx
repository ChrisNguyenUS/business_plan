// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { JobCard } from './JobCard';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob } from '@/lib/portal/types';

afterEach(cleanup);

const job: PortalJob = { id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [] };

describe('JobCard', () => {
  it('links to the service detail page in the page language', () => {
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" />);
    expect(screen.getByRole('link', { name: 'View details' }).getAttribute('href')).toBe('/en/portal/services/j1');
    cleanup();
    render(<JobCard record={job} copy={PORTAL_COPY.vi} locale="vi" />);
    expect(screen.getByRole('link', { name: 'Xem chi tiết' }).getAttribute('href')).toBe('/vi/portal/services/j1');
  });

  it('shows how many Manna messages are unread', () => {
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" unread={2} />);
    expect(screen.getByText('2 new messages')).toBeTruthy();
    cleanup();
    render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" unread={0} />);
    expect(screen.queryByText(/new message/)).toBeNull();
  });

  it('shows how many documents the client still has to submit', () => {
    const { rerender } = render(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" docsDue={0} />);
    expect(screen.queryByText(/to submit/)).toBeNull();
    rerender(<JobCard record={job} copy={PORTAL_COPY.en} locale="en" docsDue={2} />);
    expect(screen.getByText('2 documents to submit')).toBeTruthy();
    rerender(<JobCard record={job} copy={PORTAL_COPY.vi} locale="vi" docsDue={1} />);
    expect(screen.getByText('1 giấy tờ cần nộp')).toBeTruthy();
  });
});
