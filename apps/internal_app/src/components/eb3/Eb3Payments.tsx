'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { logEb3Payment, removeEb3Payment, updateEb3Fields } from '@/actions/eb3'
import { balanceDue, totalPaid } from '@/lib/eb3/balance'
import type { Eb3Payment } from '@/lib/eb3/types'
import { PAYMENT_METHODS } from '@/lib/eb3/validation'
import { formatCurrency, formatDate } from '@/lib/utils'

const METHOD_LABELS = { cash: 'Cash', check: 'Check', card: 'Card', zelle: 'Zelle', bank_transfer: 'Bank transfer' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** Staff log payments; only admins delete one (policy of 016). To correct, delete and log again. */
export function Eb3Payments({
  caseId,
  feeTotal,
  payments,
  isAdmin,
}: {
  caseId: string
  feeTotal: number | null
  payments: Eb3Payment[]
  isAdmin: boolean
}) {
  const [mode, setMode] = useState<'idle' | 'fee' | 'log'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const due = balanceDue(feeTotal, payments)

  function run(task: () => Promise<{ ok: boolean; error?: string }>, onOk: () => void) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await task()
        if (result.ok) onOk()
        else setError(result.error ?? 'Could not save. Try again.')
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  function saveFee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    run(() => updateEb3Fields(caseId, 'fees', data), () => setMode('idle'))
  }

  function logPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    run(() => logEb3Payment(caseId, data), () => setMode('idle'))
  }

  function remove(payment: Eb3Payment) {
    if (!window.confirm(`Delete the payment of ${formatCurrency(payment.amount)}? This cannot be undone.`)) return
    run(() => removeEb3Payment(caseId, payment.id), () => {})
  }

  return (
    <section aria-label="Fees and payments" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Fees and payments</h2>
        {mode === 'idle' && (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setMode('fee')}>
              Edit fee
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setMode('log')}>
              Log payment
            </Button>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-3 p-4 text-sm">
        <div>
          <dt className="text-xs text-fg-tertiary">Total fee</dt>
          <dd className="text-fg tabular-nums">{feeTotal === null ? '—' : formatCurrency(feeTotal)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-tertiary">Paid</dt>
          <dd className="text-fg tabular-nums">{formatCurrency(totalPaid(payments))}</dd>
        </div>
        <div data-testid="eb3-balance">
          <dt className="text-xs text-fg-tertiary">Balance</dt>
          <dd className="text-fg tabular-nums">
            {due === null
              ? <span className="text-fg-tertiary">Add the total fee to see the balance.</span>
              : due < 0
                ? `Overpaid ${formatCurrency(-due)}`
                : formatCurrency(due)}
          </dd>
        </div>
      </dl>

      {error && <p role="alert" className="px-4 pb-3 text-sm text-red-600">{error}</p>}

      {mode === 'fee' && (
        <form onSubmit={saveFee} className="flex items-end gap-2 border-t border-line p-4">
          <div className="flex-1 space-y-1">
            <label htmlFor="eb3-fee" className="text-xs text-fg-secondary">Total fee</label>
            <Input id="eb3-fee" name="fee_total" inputMode="decimal" defaultValue={feeTotal ?? ''} />
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? 'Saving…' : 'Save fee'}
          </Button>
        </form>
      )}

      {mode === 'log' && (
        <form onSubmit={logPayment} className="space-y-3 border-t border-line p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="eb3-pay-amount" className="text-xs text-fg-secondary">Amount</label>
              <Input id="eb3-pay-amount" name="amount" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-date" className="text-xs text-fg-secondary">Date paid</label>
              <Input id="eb3-pay-date" name="payment_date" type="date" />
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-method" className="text-xs text-fg-secondary">Method</label>
              <select id="eb3-pay-method" name="method" defaultValue="zelle" className={SELECT}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>{METHOD_LABELS[method]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="eb3-pay-label" className="text-xs text-fg-secondary">For (optional)</label>
              <Input id="eb3-pay-label" name="milestone_label" placeholder="Deposit, PERM filing…" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save payment'}
            </Button>
          </div>
        </form>
      )}

      {payments.length > 0 && (
        <ul className="divide-y divide-line-light border-t border-line">
          {payments.map((payment) => (
            <li key={payment.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
              <div>
                <p className="text-fg tabular-nums">{formatCurrency(payment.amount)}</p>
                <p className="text-xs text-fg-tertiary">
                  {formatDate(payment.payment_date)} · {METHOD_LABELS[payment.method]}
                  {payment.milestone_label ? ` · ${payment.milestone_label}` : ''}
                </p>
              </div>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => remove(payment)}
                  disabled={pending}
                  aria-label={`Delete payment of ${formatCurrency(payment.amount)}`}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
