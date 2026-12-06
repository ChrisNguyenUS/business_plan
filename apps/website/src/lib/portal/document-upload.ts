import type { SupabaseClient } from '@supabase/supabase-js';
import { checkUpload, FILE_TYPES } from './documents';

// The browser uploads straight to the private bucket with the client's own session
// (Storage policy from migration 027), then the RPC records the version.

export type UploadFailure = 'type' | 'size' | 'empty' | 'upload' | 'record';
type Client = Pick<SupabaseClient, 'storage' | 'rpc'>;

const BUCKET = 'documents';
const SIGNED_URL_SECONDS = 300;

export async function uploadDocument(
  client: Client,
  args: { caseId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<{ ok: true } | { ok: false; reason: UploadFailure }> {
  const checked = checkUpload(args.file);
  if (!checked.ok) return checked;
  const path = `eb3/${args.caseId}/${args.requestId}/${newId()}.${FILE_TYPES[checked.mime]}`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, args.file, { contentType: checked.mime, upsert: false });
  if (uploadError) {
    console.error('document upload failed', uploadError);
    return { ok: false, reason: 'upload' };
  }
  const { error } = await client.rpc('portal_record_document_file', {
    p_request_id: args.requestId,
    p_storage_path: path,
    p_file_name: args.file.name,
    p_mime_type: checked.mime,
    p_size_bytes: args.file.size,
    p_comment: args.comment.trim(),
  });
  if (error) {
    console.error('portal_record_document_file failed', error);
    return { ok: false, reason: 'record' };
  }
  return { ok: true };
}

export async function addOtherDocument(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; title: string },
): Promise<string | null> {
  const { data, error } = await client.rpc('portal_add_other_document', {
    p_eb3_case_id: args.caseId,
    p_dependent_id: args.dependentId,
    p_title: args.title.trim(),
  });
  if (error || typeof data !== 'string') {
    if (error) console.error('portal_add_other_document failed', error);
    return null;
  }
  return data;
}

/** A 5-minute link; with downloadAs the browser saves it under that name. */
export async function signedDocumentUrl(client: Pick<SupabaseClient, 'storage'>, path: string, downloadAs: string | null): Promise<string | null> {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS, downloadAs ? { download: downloadAs } : undefined);
  return error || !data ? null : data.signedUrl;
}
