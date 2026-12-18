import { unstable_isUnrecognizedActionError } from 'next/navigation'
import { vi } from '@/i18n/vi'

/**
 * Message for a server action call that threw. A page opened before a deploy
 * calls an action id the new build no longer has (version skew): only a
 * reload fixes that, so say so instead of "lost connection".
 */
export function actionErrorMessage(err: unknown, fallback: string = vi.errors.network): string {
  return unstable_isUnrecognizedActionError(err) ? vi.errors.appUpdated : fallback
}
