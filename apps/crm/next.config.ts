import type { NextConfig } from 'next'
import path from 'path'

// `next dev` tooling evaluates strings; production builds do not.
const isDev = process.env.NODE_ENV === 'development'

// Enforced Content-Security-Policy, same shape as mannaos.com (next.config of
// apps/website). The CRM loads nothing from third parties in the browser:
// fonts are self-hosted by next/font, the logo is local, the AI assistant calls
// OpenRouter from the server. The browser talks to Supabase (auth) only.
// Adding a third-party script, image or API? Add its host here or it breaks.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ')

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
]

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(process.cwd(), '../../'),
  turbopack: { root: path.join(process.cwd(), '../../') },
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Phones must see a new service worker at once.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ]
  },
}

export default nextConfig
