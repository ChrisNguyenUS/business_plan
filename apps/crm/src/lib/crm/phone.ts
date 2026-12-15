// apps/crm/src/lib/crm/phone.ts
/** Same rule as crm_prospects.phone_normalized: digits only, or null. */
export function normalizePhone(s: string | null | undefined): string | null {
  const digits = (s ?? '').replace(/\D/g, '')
  return digits === '' ? null : digits
}

/** tel: link without guessing a country code (VN and US numbers both appear). */
export function telHref(phone: string): string {
  return `tel:${phone.trim().replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '')}`
}
