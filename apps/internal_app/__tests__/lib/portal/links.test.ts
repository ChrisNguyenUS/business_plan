import { claimLink, portalLink, setPasswordLink, websiteOrigin } from '@/lib/portal/links'

it('uses mannaos.com unless WEBSITE_URL is a valid http(s) origin', () => {
  expect(websiteOrigin(undefined)).toBe('https://mannaos.com')
  expect(websiteOrigin('javascript:alert(1)')).toBe('https://mannaos.com')
  expect(websiteOrigin('http://localhost:3000/')).toBe('http://localhost:3000')
})

it('sends the set-password link through the website auth callback to reset-password', () => {
  expect(setPasswordLink('https://mannaos.com', 'ab+c')).toBe(
    'https://mannaos.com/api/auth/callback?token_hash=ab%2Bc&type=recovery&next=%2Fvi%2Freset-password'
  )
})

it('builds the claim and portal links in Vietnamese', () => {
  expect(claimLink('https://mannaos.com', 'tok_-1')).toBe('https://mannaos.com/vi/portal/claim?token=tok_-1')
  expect(portalLink('https://mannaos.com')).toBe('https://mannaos.com/vi/portal')
})
