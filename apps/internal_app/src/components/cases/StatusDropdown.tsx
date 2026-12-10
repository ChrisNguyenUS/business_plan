'use client'

import { Button } from '@/components/ui/button'
import { ChevronDown } from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { updateCaseStatus } from '@/actions/cases'
import { CASE_STATUSES, CASE_STATUS_LABELS, type CaseStatus } from '@/types'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { useLang, useT } from '@/i18n/client'

export default function StatusDropdown({
  caseId,
  currentStatus,
}: {
  caseId: string
  currentStatus: CaseStatus
}) {
  const t = useT()
  const lang = useLang()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState(currentStatus)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function handleSelect(newStatus: CaseStatus) {
    if (newStatus === status) { setOpen(false); return }
    setLoading(true)
    setError(null)
    try {
      await updateCaseStatus(caseId, newStatus)
      setStatus(newStatus)
    } catch {
      // Next hides server error text in production, so say it plainly.
      setError(t.cases.statusDropdown.failed)
    }
    setLoading(false)
    setOpen(false)
  }

  const dotColor = status === 'approved' ? 'bg-green-500' : status === 'denied' ? 'bg-red-500' : 'bg-brand'

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" size="sm"
        onClick={() => setOpen(!open)}
        disabled={loading}
      >
        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
        <span>{loading ? t.cases.statusDropdown.saving : (lang === 'en' ? CASE_STATUS_LABELS[status] : t.statuses.case[status]) ?? status}</span>
        <ChevronDown className="size-3.5" aria-hidden />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-52 bg-background rounded-lg shadow-xl border border-line z-50 py-1">
          {CASE_STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => handleSelect(s)}
              className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 hover:bg-surface-secondary transition-colors ${s === status ? 'font-bold text-primary' : 'text-fg'}`}
            >
              <CaseStatusChip status={s} />
            </button>
          ))}
        </div>
      )}
      {error && <p className="absolute right-0 top-full mt-1 text-xs text-red-600 whitespace-nowrap">{error}</p>}
    </div>
  )
}
