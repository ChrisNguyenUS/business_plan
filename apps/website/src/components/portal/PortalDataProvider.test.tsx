// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PortalDataProvider, usePortalData } from './PortalDataProvider';
import type { PortalState } from '@/lib/portal/fetch';
import { eb3Case } from '@/lib/portal/test-fixtures';
import { EMPTY_PORTAL } from '@/lib/portal/types';

const USER = { id: 'u1' };
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: USER, loading: false }) }));

afterEach(cleanup);

const ready = (ids: string[]): PortalState => ({ status: 'ready', data: { ...EMPTY_PORTAL, eb3: ids.map((id) => eb3Case({ id })) }, notice: null });

function Probe() {
  const { state, selected, selectCase, retry, eb3List } = usePortalData();
  return (
    <div>
      <p data-testid="status">{state.status}</p>
      <p data-testid="selected">{selected?.id ?? 'none'}</p>
      <p data-testid="count">{eb3List.length}</p>
      <button onClick={() => selectCase('e2')}>pick</button>
      <button onClick={retry}>retry</button>
    </div>
  );
}

const mount = (loader: () => Promise<PortalState>) => render(<PortalDataProvider loader={loader}><Probe /></PortalDataProvider>);

describe('PortalDataProvider', () => {
  it('loads once and picks the first (newest) case by default', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    expect(screen.getByTestId('status').textContent).toBe('loading');
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('e1');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('switches between two cases without refetching', async () => {
    const loader = vi.fn(async () => ready(['e1', 'e2']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('selected').textContent).toBe('e2');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('has no selected case for a client without EB-3', async () => {
    mount(async () => ready([]));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(screen.getByTestId('selected').textContent).toBe('none');
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('shows an error and loads again on retry', async () => {
    const loader = vi.fn<() => Promise<PortalState>>().mockResolvedValueOnce({ status: 'error' }).mockResolvedValueOnce(ready(['e1']));
    mount(loader);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('error'));
    fireEvent.click(screen.getByText('retry'));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('refuses to be used outside its provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow('usePortalData must be used inside PortalDataProvider');
    spy.mockRestore();
  });
});
