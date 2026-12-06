import { safeNextPath } from './safe-next';

/** Where a password sign-in lands: admin → admin; anyone else → ?next on this site, else the portal. */
export function loginDestination(role: string, locale: string, next: string | null): string {
  if (role === 'admin') return `/${locale}/admin`;
  return safeNextPath(next) ?? `/${locale}/portal`;
}
