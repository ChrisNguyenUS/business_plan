/** @jest-environment node */
import { POST } from '@/app/api/auth/signout/route'
import { createClient } from '@/lib/supabase/server'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))

const signOut = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  ;(createClient as jest.Mock).mockResolvedValue({ auth: { signOut } })
})

it('signs out and sends the browser to /login on the same site, as a GET', async () => {
  const res = await POST(new Request('https://app.mannaos.com/api/auth/signout', { method: 'POST' }))
  expect(signOut).toHaveBeenCalled()
  expect(res.status).toBe(303)
  expect(res.headers.get('location')).toBe('https://app.mannaos.com/login')
})

it('never points at localhost when the app runs on its real domain', async () => {
  const old = process.env.NEXT_PUBLIC_SITE_URL
  delete process.env.NEXT_PUBLIC_SITE_URL
  const res = await POST(new Request('https://app.mannaos.com/api/auth/signout', { method: 'POST' }))
  expect(res.headers.get('location')).not.toContain('localhost')
  process.env.NEXT_PUBLIC_SITE_URL = old
})
