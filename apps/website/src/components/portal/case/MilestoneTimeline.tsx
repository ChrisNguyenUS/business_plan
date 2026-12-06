import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { currentPhaseIndex, phaseSummaries, type Milestone } from '@/lib/portal/milestones';
import { formatDay } from '@/lib/portal/model';
import { StatusBadge } from '@/components/portal/StatusBadge';

const ICON = {
  completed: 'bg-primary text-white',
  current: 'border-2 border-primary bg-white',
  upcoming: 'border border-border bg-muted',
} as const;

export function MilestoneTimeline({ milestones, text, stageLabels, locale }: { milestones: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage']; locale: PortalLocale }) {
  const openPhase = currentPhaseIndex(milestones);
  return (
    <div className="space-y-3">
      {phaseSummaries(milestones).map((phase) => (
        <details key={phase.key} open={phase.index === openPhase || phase.milestones.some((m) => m.status === 'action_required')} className="rounded-2xl border border-border bg-white">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4">
            <span className="font-semibold text-charcoal">{text.phase[phase.key]}</span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {text.milestonesDone(phase.done, phase.total)}
              <StatusBadge status={phase.state} label={text.status[phase.state]} />
            </span>
          </summary>
          <ol className="divide-y divide-border border-t border-border">
            {phase.milestones.map((m) => {
              const date = formatDay(m.completedOn, locale);
              return (
                <li key={m.stage} id={`milestone-${m.stage}`} aria-current={m.state === 'current' ? 'step' : undefined} className={`flex gap-3 p-4 ${m.state === 'current' ? 'bg-teal-light/40' : ''}`}>
                  <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${ICON[m.state]}`}>
                    {m.state === 'completed' && m.applicable ? '✓' : ''}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-charcoal">{stageLabels[m.stage]}</p>
                      <StatusBadge status={m.status} label={text.status[m.status]} />
                    </div>
                    {date && <p className="text-xs text-muted-foreground">{text.completedOn(date)}</p>}
                    <p className="text-sm text-muted-foreground">{text.stageText[m.stage]}</p>
                    {m.clientNote && (
                      <p className="whitespace-pre-line rounded-lg bg-muted px-3 py-2 text-sm text-charcoal">
                        <span className="block text-xs font-medium text-muted-foreground">{text.mannaNote}</span>
                        {m.clientNote}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </details>
      ))}
    </div>
  );
}
