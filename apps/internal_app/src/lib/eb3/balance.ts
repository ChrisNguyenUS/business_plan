const cents = (n: number) => Math.round(n * 100) / 100

export function totalPaid(payments: { amount: number }[]): number {
  return cents(payments.reduce((sum, p) => sum + p.amount, 0))
}

/** Fee minus payments; null while no fee is entered; negative when overpaid. */
export function balanceDue(feeTotal: number | null, payments: { amount: number }[]): number | null {
  if (feeTotal === null) return null
  return cents(feeTotal - totalPaid(payments))
}
