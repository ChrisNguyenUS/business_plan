import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchFamily } from './fetch';

describe('fetchFamily', () => {
  beforeEach(() => rpc.mockReset());

  it('parses the RPC result', async () => {
    rpc.mockResolvedValue({ data: [{ eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }], error: null });
    expect(await fetchFamily()).toEqual({ status: 'ready', cases: [{ eb3_case_id: 'c1', stage: 'nvc', people: [], requests: [] }] });
    expect(rpc).toHaveBeenCalledWith('portal_my_family');
  });

  it('turns an RPC error or a throw into error, never throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect(await fetchFamily()).toEqual({ status: 'error' });
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchFamily()).toEqual({ status: 'error' });
  });
});
