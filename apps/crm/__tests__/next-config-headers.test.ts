/** @jest-environment node */
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../next.config'

// The CRM holds prospects' phone numbers, ages and family details: same
// hardening as internal_app, no framing at all, never indexed.
async function headersFor(path: string) {
  const res = await unstable_getResponseFromNextConfig({ url: `https://crm.example.com${path}`, nextConfig })
  return res.headers
}

describe('security headers from next.config', () => {
  it.each(['/today', '/login', '/prospects/abc'])('are set on %s', async (path) => {
    const h = await headersFor(path)
    expect(h.get('x-frame-options')).toBe('DENY')
    expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(h.get('x-content-type-options')).toBe('nosniff')
    expect(h.get('referrer-policy')).toBe('same-origin')
    expect(h.get('strict-transport-security')).toMatch(/max-age=\d+/)
    expect(h.get('x-robots-tag')).toBe('noindex, nofollow')
  })
})
