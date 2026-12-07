// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ServiceDetail } from './ServiceDetail';
import { PORTAL_COPY } from '@/lib/portal/copy';
import type { PortalJob, PortalStep } from '@/lib/portal/types';

vi.mock('../messages/Conversation', () => ({
  Conversation: (p: { threadId: string; kind: string; closed: boolean }) => <p>conversation {p.kind} {p.threadId} {String(p.closed)}</p>,
}));

vi.mock('./JobDocuments', () => ({ JobDocuments: (p: { jobId: string }) => <p>documents {p.jobId}</p> }));

afterEach(cleanup);

const step = (over: Partial<PortalStep>): PortalStep => ({
  id: 's', position: 1, title_en: 'Step', title_vi: 'Bước', owner: 'manna', status: 'todo', client_note: null,
  description_en: null, description_vi: null, completed_at: null, ...over,
});
const job = (over: Partial<PortalJob> = {}): PortalJob => ({
  id: 'j1', service_type: 'business', template_key: 'tx_llc', title_en: 'LLC formation', title_vi: 'Thành lập LLC',
  status: 'in_progress', updated_at: '2026-12-01T00:00:00Z',
  steps: [
    step({ id: 's2', position: 2, title_en: 'Send passport', title_vi: 'Gửi passport', owner: 'client', status: 'waiting_client', client_note: 'Scan both pages', description_en: 'We need a clear copy.', description_vi: 'Cần bản rõ nét.' }),
    step({ id: 's1', position: 1, title_en: 'File with Texas', title_vi: 'Nộp cho Texas', status: 'done', completed_at: '2026-12-03T15:00:00Z', description_en: 'We file the certificate.', description_vi: 'Chúng tôi nộp giấy chứng nhận.' }),
    step({ id: 's3', position: 3, title_en: 'Get EIN', title_vi: 'Lấy EIN' }),
  ],
  ...over,
});
const items = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('ServiceDetail', () => {
  it('shows the title, status, progress and steps in order', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'LLC formation' })).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('1/3 steps')).toBeTruthy();
    expect(items().map((li) => li.textContent?.charAt(0))).toEqual(['1', '2', '3']);
    expect(within(items()[0]).getByText('File with Texas')).toBeTruthy();
    expect(within(items()[1]).getByText('Send passport')).toBeTruthy();
    expect(within(items()[2]).getByText('Get EIN')).toBeTruthy();
  });

  it('shows the explanation, the done date and the note from Manna', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(within(items()[0]).getByText('We file the certificate.')).toBeTruthy();
    expect(within(items()[0]).getByText('Done on Dec 3, 2026')).toBeTruthy();
    expect(within(items()[1]).queryByText(/Done on/)).toBeNull();
    expect(within(items()[1]).getByText('Note from Manna')).toBeTruthy();
    expect(within(items()[1]).getByText('Scan both pages')).toBeTruthy();
    expect(within(items()[2]).queryByText('Note from Manna')).toBeNull();
  });

  it('calls out and tags the step waiting on the client', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.getByText('Waiting on you: Send passport')).toBeTruthy();
    expect(within(items()[1]).getByText('Your step')).toBeTruthy();
    expect(within(items()[0]).queryByText('Your step')).toBeNull();
    expect(within(items()[2]).queryByText('Your step')).toBeNull();
  });

  it('does not repeat the waiting status next to the Your step tag', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(within(items()[1]).queryByText('Waiting on you')).toBeNull();
    expect(within(items()[0]).getByText('Done')).toBeTruthy();
  });

  it('has no callout once the service is complete', () => {
    render(<ServiceDetail job={job({ status: 'complete' })} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.queryByText(/Waiting on you:/)).toBeNull();
    expect(screen.queryByText('Your step')).toBeNull();
  });

  it('reads in Vietnamese with Vietnamese explanations and dates', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.vi} locale="vi" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Thành lập LLC' })).toBeTruthy();
    expect(within(items()[0]).getByText('Chúng tôi nộp giấy chứng nhận.')).toBeTruthy();
    expect(within(items()[0]).queryByText('We file the certificate.')).toBeNull();
    expect(within(items()[0]).getByText('Xong ngày 03/12/2026')).toBeTruthy();
    expect(screen.getByText('Đang chờ bạn: Gửi passport')).toBeTruthy();
  });

  it('renders an old payload without explanations or dates', () => {
    const old = job({ steps: [step({ id: 's1', title_en: 'File with Texas', status: 'done' })] });
    render(<ServiceDetail job={old} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(within(items()[0]).getByText('File with Texas')).toBeTruthy();
    expect(screen.queryByText(/Done on/)).toBeNull();
  });

  it('says so when the service has no steps yet', () => {
    render(<ServiceDetail job={job({ steps: [] })} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.getByText('Manna has not added any steps yet.')).toBeTruthy();
    expect(screen.queryByText(/^\d+\/\d+ steps$/)).toBeNull();
  });

  it('links back to the services list', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    expect(screen.getByRole('link', { name: '← Back to Services' }).getAttribute('href')).toBe('/en/portal/services');
  });

  it('shows the conversation with Manna for this service, open even when complete', () => {
    render(<ServiceDetail job={job({ status: 'complete' })} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    const section = screen.getByRole('region', { name: 'Messages with Manna' });
    expect(within(section).getByText('conversation job j1 false')).toBeTruthy();
  });

  it('shows the documents section between the steps and the messages', () => {
    render(<ServiceDetail job={job()} copy={PORTAL_COPY.en} locale="en" onRead={() => {}} onDocsChanged={() => {}} />);
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(regions).toEqual(['Steps', 'Documents', 'Messages with Manna']);
    expect(screen.getByText('documents j1')).toBeTruthy();
  });
});
