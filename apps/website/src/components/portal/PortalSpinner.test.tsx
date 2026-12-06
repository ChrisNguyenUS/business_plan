// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PortalSpinner } from './PortalSpinner';

let params: { locale?: string } = {};
vi.mock('next/navigation', () => ({ useParams: () => params }));

afterEach(cleanup);

describe('PortalSpinner', () => {
  it('is labelled in the page language', () => {
    params = { locale: 'en' };
    render(<PortalSpinner />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    cleanup();
    params = { locale: 'vi' };
    render(<PortalSpinner />);
    expect(screen.getByRole('status', { name: 'Đang tải' })).toBeTruthy();
  });

  it('falls back to Vietnamese without a locale param', () => {
    params = {};
    render(<PortalSpinner />);
    expect(screen.getByRole('status', { name: 'Đang tải' })).toBeTruthy();
  });
});
