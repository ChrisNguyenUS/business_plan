/**
 * The log sheet's stage picker. "signed" is not a stage change the log can make
 * (the DB refuses it); it means "log this conversation, then open convert".
 */
export function resolveLogStage(raw: string): { stage: string | null; thenConvert: boolean } {
  if (raw === 'signed') return { stage: null, thenConvert: true }
  return { stage: raw === '' ? null : raw, thenConvert: false }
}
