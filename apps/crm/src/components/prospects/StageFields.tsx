'use client'

import { useState } from 'react'
import { LOST_REASONS, OPEN_STAGES, type LostReason, type Stage } from '@/lib/crm/stages'
import { fromZoneInput } from '@/lib/crm/tz'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { isTimeMissing } from '@/lib/crm/time-input'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-base'

/**
 * True when the appointment field is shown (stage = appointment) but empty or
 * half-typed. The field only exists while that stage is picked.
 */
export function hasBadAppointment(formEl: HTMLFormElement): boolean {
  return isTimeMissing(formEl.elements.namedItem('appointment_local') as HTMLInputElement | null)
}

/**
 * Stage picker plus the extra fields a stage needs. Renders the inputs the
 * server reads: stage, appointment_at (ISO; the input is the user's own zone),
 * lost_reason, lost_note. Picking "signed" calls onPickSigned instead, unless deferSigned: then the
 * select just holds "signed" and the parent decides what to do on submit.
 */
/** `suggest` pre-selects a stage (and lost reason) without saving anything; remount (key) to apply a new one. */
export function StageFields({ current, allowKeep, onPickSigned, deferSigned = false, errors, suggest }: { current: Stage; allowKeep: boolean; onPickSigned: () => void; deferSigned?: boolean; errors: Record<string, string>; suggest?: { stage: Stage; lost_reason?: LostReason } | null }) {
  const tz = useTimeZone()
  const [stage, setStage] = useState<string>(suggest && suggest.stage !== current ? suggest.stage : allowKeep ? '' : current)
  const [apptLocal, setApptLocal] = useState('')

  return (
    <div className="flex flex-col gap-3">
      <select
        name="stage"
        value={stage}
        onChange={(e) => {
          if (e.target.value === 'signed' && !deferSigned) {
            onPickSigned()
            return
          }
          setStage(e.target.value)
        }}
        className={field}
        aria-label={vi.log.changeStage}
      >
        {allowKeep && <option value="">{vi.log.keepStage} ({vi.stage[current]})</option>}
        {OPEN_STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
        {current !== 'signed' && <option value="signed">{vi.stage.signed} →</option>}
        <option value="lost">{vi.stage.lost}</option>
      </select>
      {stage === 'appointment' && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.log.appointmentAt} <span className="font-normal text-neutral-500">({vi.timezone[tz]})</span>
          <input type="datetime-local" name="appointment_local" value={apptLocal} onChange={(e) => setApptLocal(e.target.value)} className={field} />
          <input type="hidden" name="appointment_at" value={fromZoneInput(apptLocal, tz) ?? ''} />
          {errors.appointment_at && <span className="text-xs font-normal text-red-600">{errors.appointment_at}</span>}
        </label>
      )}
      {stage === 'lost' && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.lostReason} *
            <select name="lost_reason" required defaultValue={suggest?.lost_reason ?? ''} className={field}>
              <option value="" disabled>—</option>
              {LOST_REASONS.map((r) => <option key={r} value={r}>{vi.lostReason[r]}</option>)}
            </select>
            {errors.lost_reason && <span className="text-xs font-normal text-red-600">{errors.lost_reason}</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.log.lostNote}
            <input name="lost_note" maxLength={1000} className={field} />
          </label>
        </>
      )}
    </div>
  )
}
