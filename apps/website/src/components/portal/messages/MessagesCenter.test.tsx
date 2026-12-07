// apps/website/src/components/portal/messages/MessagesCenter.test.tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MessagesCenter } from './MessagesCenter';

vi.mock('./Conversation', () => ({ Conversation: (p: { closed: boolean }) => <p>conversation closed={String(p.closed)}</p> }));
vi.mock('./ActivityList', () => ({ ActivityList: () => <p>activity list</p> }));
afterEach(cleanup);

describe('MessagesCenter', () => {
  it('shows the Conversation tab by default with tab links', () => {
    render(<MessagesCenter caseId="c1" path="vn_consular" closed={false} tab="conversation" locale="en" onRead={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
    expect(screen.getByText('conversation closed=false')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Conversation' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Activity' }).getAttribute('href')).toBe('/en/portal/messages?tab=activity');
  });

  it('shows the Activity tab', () => {
    render(<MessagesCenter caseId="c1" path="vn_consular" closed tab="activity" locale="vi" onRead={() => {}} />);
    expect(screen.getByText('activity list')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hoạt động' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Trò chuyện' }).getAttribute('href')).toBe('/vi/portal/messages');
  });
});
