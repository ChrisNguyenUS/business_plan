// Allowlist: only admin and sales use the CRM. The database enforces the
// same rule (is_crm_user), this only keeps others off empty pages.
export type GateResult = { kind: 'pass' } | { kind: 'redirect'; to: string }

const CRM_ROLES = new Set(['admin', 'sales'])

export function gateCrm(role: string | null | undefined, isAuthPage: boolean): GateResult {
  if (role && CRM_ROLES.has(role)) {
    return isAuthPage ? { kind: 'redirect', to: '/today' } : { kind: 'pass' }
  }
  if (!role) return { kind: 'redirect', to: '/login' }
  return isAuthPage ? { kind: 'pass' } : { kind: 'redirect', to: '/login?error=not_crm' }
}
