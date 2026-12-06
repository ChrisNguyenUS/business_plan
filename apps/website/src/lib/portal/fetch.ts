import { supabase } from '@/lib/supabase';
import { parsePortalData, type PortalData } from './types';
import { parsePortalDocuments, type PortalCaseDocuments } from './documents';
import { parsePortalFamily, type PortalCaseFamily } from './family';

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

export type DocumentsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; cases: PortalCaseDocuments[] }
  | { status: 'error' };

/** The client's EB-3 documents. Never throws: a failure only affects the document parts of the portal. */
export async function fetchDocuments(): Promise<DocumentsState> {
  try {
    const res = await supabase.rpc('portal_my_documents');
    if (res.error) {
      console.error('portal_my_documents failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', cases: parsePortalDocuments(res.data) };
  } catch (error) {
    console.error('portal_my_documents failed', error);
    return { status: 'error' };
  }
}

export type FamilyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; cases: PortalCaseFamily[] }
  | { status: 'error' };

/** The client's EB-3 family. Never throws: a failure only affects the Family page. */
export async function fetchFamily(): Promise<FamilyState> {
  try {
    const res = await supabase.rpc('portal_my_family');
    if (res.error) {
      console.error('portal_my_family failed', res.error);
      return { status: 'error' };
    }
    return { status: 'ready', cases: parsePortalFamily(res.data) };
  } catch (error) {
    console.error('portal_my_family failed', error);
    return { status: 'error' };
  }
}
