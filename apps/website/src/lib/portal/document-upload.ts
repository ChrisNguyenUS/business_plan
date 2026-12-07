import type { SupabaseClient } from '@supabase/supabase-js';
import { checkUpload, FILE_TYPES } from './documents';

// The browser uploads straight to the private bucket with the client's own session
// (Storage policies from migrations 027 and 033), then an RPC records the version.

export type UploadFailure = 'type' | 'size' | 'empty' | 'upload' | 'record';
type Client = Pick<SupabaseClient, 'storage' | 'rpc'>;
type UploadResult = { ok: true } | { ok: false; reason: UploadFailure };

const BUCKET = 'documents';
const SIGNED_URL_SECONDS = 300;

async function uploadAndRecord(
  client: Client,
  folder: string,
  recordFn: 'portal_record_document_file' | 'portal_record_job_document_file',
  args: { requestId: string; file: File; comment: string },
  newId: () => string,
): Promise<UploadResult> {
  const checked = checkUpload(args.file);
  if (!checked.ok) return checked;
  const path = `${folder}/${args.requestId}/${newId()}.${FILE_TYPES[checked.mime]}`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, args.file, { contentType: checked.mime, upsert: false });
  if (uploadError) {
    console.error('document upload failed', uploadError);
    return { ok: false, reason: 'upload' };
  }
  const { error } = await client.rpc(recordFn, {
    p_request_id: args.requestId,
    p_storage_path: path,
    p_file_name: args.file.name,
    p_mime_type: checked.mime,
    p_size_bytes: args.file.size,
    p_comment: args.comment.trim(),
  });
  if (error) {
    console.error(`${recordFn} failed`, error);
    return { ok: false, reason: 'record' };
  }
  return { ok: true };
}

export async function uploadDocument(
  client: Client,
  args: { caseId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<UploadResult> {
  return uploadAndRecord(client, `eb3/${args.caseId}`, 'portal_record_document_file', args, newId);
}

export async function uploadJobDocument(
  client: Client,
  args: { jobId: string; requestId: string; file: File; comment: string },
  newId: () => string = () => crypto.randomUUID(),
): Promise<UploadResult> {
  return uploadAndRecord(client, `jobs/${args.jobId}`, 'portal_record_job_document_file', args, newId);
}

async function addOther(client: Pick<SupabaseClient, 'rpc'>, fn: string, params: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await client.rpc(fn, params);
  if (error || typeof data !== 'string') {
    if (error) console.error(`${fn} failed`, error);
    return null;
  }
  return data;
}

export async function addOtherDocument(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; title: string },
): Promise<string | null> {
  return addOther(client, 'portal_add_other_document', { p_eb3_case_id: args.caseId, p_dependent_id: args.dependentId, p_title: args.title.trim() });
}

export async function addOtherJobDocument(client: Pick<SupabaseClient, 'rpc'>, args: { jobId: string; title: string }): Promise<string | null> {
  return addOther(client, 'portal_add_other_job_document', { p_job_id: args.jobId, p_title: args.title.trim() });
}

/** A 5-minute link; with downloadAs the browser saves it under that name. */
export async function signedDocumentUrl(client: Pick<SupabaseClient, 'storage'>, path: string, downloadAs: string | null): Promise<string | null> {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS, downloadAs ? { download: downloadAs } : undefined);
  return error || !data ? null : data.signedUrl;
}
