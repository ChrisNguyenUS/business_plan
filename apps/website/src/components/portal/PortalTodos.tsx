import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { PortalJob, PortalStep } from '@/lib/portal/types';

export function jobTitle(job: PortalJob, copy: PortalCopy, locale: PortalLocale): string {
  const t = locale === 'vi' ? job.title_vi : job.title_en;
  return t || copy.service[job.service_type].name;
}

export function PortalTodos({ todos, copy, locale }: { todos: { job: PortalJob; step: PortalStep }[]; copy: PortalCopy; locale: PortalLocale }) {
  if (!todos.length) return null;
  return (
    <section aria-label={copy.todos} className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="mb-3 text-lg font-semibold text-charcoal">{copy.todos}</h2>
      <ul className="space-y-3">
        {todos.map(({ job, step }) => (
          <li key={step.id} className="rounded-xl bg-white p-3">
            <p className="font-medium text-charcoal">{locale === 'vi' ? step.title_vi : step.title_en}</p>
            <p className="text-xs text-muted-foreground">{jobTitle(job, copy, locale)} · {copy.stepStatus[step.status]}</p>
            {step.client_note && <p className="mt-1 whitespace-pre-line text-sm text-charcoal">{step.client_note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
