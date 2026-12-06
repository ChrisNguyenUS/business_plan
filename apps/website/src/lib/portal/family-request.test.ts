import { describe, expect, it, vi } from 'vitest';
import { requestFamilyChange } from './family-request';

describe('requestFamilyChange', () => {
  it('calls the RPC with trimmed text and returns the new id', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'r1', error: null });
    expect(await requestFamilyChange({ rpc } as never, { caseId: 'c1', dependentId: null, message: '  DOB is wrong ' })).toBe('r1');
    expect(rpc).toHaveBeenCalledWith('portal_request_family_change', { p_eb3_case_id: 'c1', p_dependent_id: null, p_message: 'DOB is wrong' });
  });

  it('returns null on an error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'Too many' } });
    expect(await requestFamilyChange({ rpc } as never, { caseId: 'c1', dependentId: 'd1', message: 'x' })).toBeNull();
  });
});
