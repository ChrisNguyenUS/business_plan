import { CalendarCheck, CheckCheck, ListTodo, PhoneCall } from 'lucide-react'
import type { TodayKpis as Kpis } from '@/lib/crm/today'
import { vi } from '@/i18n/vi'

export function TodayKpis({ kpis }: { kpis: Kpis }) {
  const cards = [
    { label: vi.today.kpiNeeds, value: kpis.needsAction, Icon: ListTodo, tone: 'bg-violet-50 text-violet-700' },
    { label: vi.today.kpiCallBack, value: kpis.callBack, Icon: PhoneCall, tone: 'bg-emerald-50 text-emerald-700' },
    { label: vi.today.kpiAppointments, value: kpis.appointments, Icon: CalendarCheck, tone: 'bg-sky-50 text-sky-700' },
    { label: vi.today.kpiHot, value: kpis.hot, Icon: CheckCheck, tone: 'bg-rose-50 text-rose-700' },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map(({ label, value, Icon, tone }) => (
        <div key={label} className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3">
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${tone}`}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="text-2xl font-semibold text-neutral-900">{value}</p>
            <p className="text-xs text-neutral-500">{label}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
