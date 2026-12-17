import { CalendarCheck, Flame, Info, ListTodo, PhoneCall } from 'lucide-react'
import { Tip } from '@/components/ui/tip'
import type { TodayKpis as Kpis } from '@/lib/crm/today'
import { vi } from '@/i18n/vi'

export function TodayKpis({ kpis }: { kpis: Kpis }) {
  const cards = [
    { label: vi.today.kpiNeeds, hint: vi.today.kpiNeedsHint, value: kpis.needsAction, Icon: ListTodo, tone: 'bg-violet-50 text-violet-700' },
    { label: vi.today.kpiCallBack, hint: vi.today.kpiCallBackHint, value: kpis.callBack, Icon: PhoneCall, tone: 'bg-amber-50 text-amber-700' },
    { label: vi.today.kpiAppointments, hint: vi.today.kpiAppointmentsHint, value: kpis.appointments, Icon: CalendarCheck, tone: 'bg-sky-50 text-sky-700' },
    { label: vi.today.kpiHot, hint: vi.today.kpiHotHint, value: kpis.hot, Icon: Flame, tone: 'bg-orange-50 text-orange-700' },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ label, hint, value, Icon, tone }) => (
        <div key={label} className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 md:p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
          <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] md:size-11 ${tone}`}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-2xl font-semibold tabular-nums text-neutral-900">{value}</p>
            <p className="flex items-start gap-1 text-xs text-neutral-500">
              <span>{label}</span>
              <Tip label={hint} wrap>
                <button type="button" aria-label={hint} className="flex size-4 shrink-0 items-center justify-center rounded text-neutral-400 hover:text-neutral-700">
                  <Info className="size-3.5" aria-hidden />
                </button>
              </Tip>
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}
