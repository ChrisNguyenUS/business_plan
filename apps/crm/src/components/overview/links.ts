// Links from the dashboard into the customer list, with the same filters it understands.
export function listHref(f: { stage?: string; source?: string; owner?: string | null; follow?: string; from?: string; to?: string }): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v) sp.set(k, v)
  return `/prospects${sp.size ? `?${sp}` : ''}`
}

export const num = (n: number) => n.toLocaleString('vi-VN')
