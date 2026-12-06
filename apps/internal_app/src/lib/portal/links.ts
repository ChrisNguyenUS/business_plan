export const DEFAULT_WEBSITE_URL = 'https://mannaos.com'

/** The website's origin for links in client emails. NEXT_PUBLIC_SITE_URL is this app, not the website. */
export function websiteOrigin(raw: string | undefined = process.env.WEBSITE_URL): string {
  if (!raw) return DEFAULT_WEBSITE_URL
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_WEBSITE_URL
    return url.origin
  } catch {
    return DEFAULT_WEBSITE_URL
  }
}

/** One-time recovery link: the website callback verifies it, then the client picks a password. */
export function setPasswordLink(origin: string, hashedToken: string): string {
  const q = new URLSearchParams({ token_hash: hashedToken, type: 'recovery', next: '/vi/reset-password' })
  return `${origin}/api/auth/callback?${q.toString()}`
}

export function claimLink(origin: string, token: string): string {
  return `${origin}/vi/portal/claim?token=${encodeURIComponent(token)}`
}

export function portalLink(origin: string): string {
  return `${origin}/vi/portal`
}
