/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import nextConfig from '../next.config'
import { config } from '../src/proxy'

const guarded = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig, url })

it('lets a phone fetch the service worker and manifest without a session', () => {
  expect(guarded('/sw.js')).toBe(false)
  expect(guarded('/manifest.webmanifest')).toBe(false)
})
it('still guards every page and API', () => {
  for (const url of ['/today', '/prospects/1', '/api/auth/signout', '/sw.js/x', '/manifest.webmanifestx']) expect(guarded(url)).toBe(true)
})
