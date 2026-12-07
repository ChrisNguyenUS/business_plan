// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ServicesList } from './ServicesList';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob } from '@/lib/portal/types';

afterEach(cleanup);

const job = (over: Partial<PortalJob>): PortalJob => ({ id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC', status: 'in_progress', updated_at: '2026-12-01T00:00:00Z', steps: [], ...over });

describe('ServicesList', () => {
  it('lists active services first and folds completed ones away', () => {
    const { container } = render(
      <ServicesList jobs={[job({ id: 'done1', title_en: 'Bank account', status: 'complete' }), job({ id: 'a1', title_en: 'LLC formation' })]} copy={PORTAL_COPY.en} locale="en" />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Services' })).toBeTruthy();
    const details = container.querySelector('details');
    expect(details?.querySelector('summary')?.textContent).toBe('Completed');
    expect(details?.textContent).toContain('Bank account');
    expect(details?.textContent).not.toContain('LLC formation');
    const links = screen.getAllByRole('link', { name: 'View details' }).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/en/portal/services/a1', '/en/portal/services/done1']);
  });

  it('has no Completed section when nothing is finished', () => {
    const { container } = render(<ServicesList jobs={[job({})]} copy={PORTAL_COPY.en} locale="en" />);
    expect(container.querySelector('details')).toBeNull();
  });

  it('says so when the client has no other services', () => {
    render(<ServicesList jobs={[]} copy={PORTAL_COPY.vi} locale="vi" />);
    expect(screen.getByText('Bạn chưa có dịch vụ nào khác với Manna.')).toBeTruthy();
  });

  it('passes each service its unread count', () => {
    render(<ServicesList jobs={[job({ id: 'a1' }), job({ id: 'b1', title_en: 'Bank account' })]} copy={PORTAL_COPY.en} locale="en" unread={{ b1: 1 }} />);
    expect(screen.getAllByText('1 new message')).toHaveLength(1);
  });
});
