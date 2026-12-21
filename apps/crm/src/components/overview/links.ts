// Links from the dashboard into the customer list, with the same filters it understands.
/**
 * A list link that shows the same customers the card counted. No owner = the whole team, written as
 * owner=all: without it a sales user would land on their own customers (the list's default for sales).
 */
export function listHref(f: { stage?: string; source?: string; owner?: string | null; follow?: string; temp?: string; from?: string; to?: string }): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...f, owner: f.owner || 'all' })) if (v) sp.set(k, v)
  const qs = sp.toString()
  return `/prospects${qs ? `?${qs}` : ''}`
}

export const num = (n: number) => n.toLocaleString('vi-VN')
