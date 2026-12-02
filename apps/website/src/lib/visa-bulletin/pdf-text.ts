import { extractText, getDocumentProxy } from 'unpdf';

/** Text of a bulletin PDF, pages merged, in reading order (input for parseBulletin). */
export async function pdfToText(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const pdf = await getDocumentProxy(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}
