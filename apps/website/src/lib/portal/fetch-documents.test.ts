import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchDocuments } from './fetch';

describe('fetchDocuments', () => {
  it('parses the RPC result', async () => {
    rpc.mockResolvedValueOnce({ data: [{ eb3_case_id: 'c1', people: [], requests: [] }], error: null });
    const state = await fetchDocuments();
    expect(rpc).toHaveBeenCalledWith('portal_my_documents');
    expect(state).toEqual({ status: 'ready', cases: [{ eb3_case_id: 'c1', people: [{ id: null, name: '', relation: 'principal' }], requests: [] }] });
  });

  it('turns an RPC error or a thrown error into the error state', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect(await fetchDocuments()).toEqual({ status: 'error' });
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchDocuments()).toEqual({ status: 'error' });
    quiet.mockRestore();
  });
});
