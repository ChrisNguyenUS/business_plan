import { supabase } from '@/lib/supabase';
import { parsePortalData, type PortalData } from './types';

export type PortalState =
  | { status: 'loading' }
  | { status: 'ready'; data: PortalData; notice: 'ambiguous' | null }
  | { status: 'error' };

/** Links a Google sign-in to its client first (never blocks the page), then reads the file. */
export async function fetchPortal(): Promise<PortalState> {
  const link = await supabase.rpc('portal_link_by_google');
  const res = await supabase.rpc('portal_my_services');
  if (res.error) {
    console.error('portal_my_services failed', res.error);
    return { status: 'error' };
  }
  return { status: 'ready', data: parsePortalData(res.data), notice: link.data === 'ambiguous' ? 'ambiguous' : null };
}
