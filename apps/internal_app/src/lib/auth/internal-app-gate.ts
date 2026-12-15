// Allowlist, not blocklist: a role this file does not name never gets in.
// (Until 2026-12 the proxy only blocked 'client', so a new role such as
// 'sales' would have walked straight in.)
export type GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }

const INTERNAL_APP_ROLES = new Set(['admin', 'staff'])

const BANNER: Record<string, string> = {
  client: '/login?error=client_redirect',
  sales: '/login?error=sales_redirect',
}

export function gateInternalApp(role: string | null | undefined, isAuthPage: boolean): GateResult {
  if (role && INTERNAL_APP_ROLES.has(role)) {
    return isAuthPage ? { kind: 'redirect', to: '/dashboard' } : { kind: 'pass' }
  }
  // Wrong app (or no role): /login itself must render, or we loop.
  if (isAuthPage && role) return { kind: 'pass' }
  return { kind: 'redirect', to: (role && BANNER[role]) || '/login' }
}
