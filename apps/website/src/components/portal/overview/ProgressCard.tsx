import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { currentPhaseIndex, phaseSummaries, progressCount, type Milestone } from '@/lib/portal/milestones';
import type { PortalEb3 } from '@/lib/portal/types';

const STEP = {
  completed: 'bg-primary text-white',
  current: 'bg-primary text-white ring-4 ring-primary/20',
  upcoming: 'bg-muted text-muted-foreground',
} as const;

export function ProgressCard({ eb3, milestones, text, stageLabels }: { eb3: PortalEb3; milestones: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage'] }) {
  const phases = phaseSummaries(milestones);
  const current = currentPhaseIndex(milestones);
  const { done, total } = progressCount(milestones);
  const banner =
    eb3.stage === 'on_hold' ? text.banner.onHold
    : eb3.stage === 'cancelled' ? text.banner.cancelled
    : eb3.stage === 'waiting_pd' ? text.banner.waitingPd
    : null;
  const subtitle = [eb3.job_title, eb3.employer_name].filter(Boolean).join(' · ');

  return (
    <section aria-label={text.eb3Application} className="rounded-2xl border border-border bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-charcoal">{text.eb3Application}</h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">{text.currentStage}</p>
          <p className="text-lg font-semibold text-primary">{stageLabels[eb3.stage]}</p>
          <p className="text-xs text-muted-foreground">{text.phaseOf(current + 1, phases.length)}</p>
        </div>
      </div>
      <ol className="mt-5 grid grid-cols-3 gap-2">
        {phases.map((phase) => (
          <li key={phase.key} aria-current={phase.index === current && phase.state !== 'completed' ? 'step' : undefined} className="flex flex-col items-center gap-1.5 text-center">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${STEP[phase.state]}`}>
              {phase.state === 'completed' ? '✓' : phase.index + 1}
            </span>
            <span className="text-xs font-medium text-charcoal">{text.phase[phase.key]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-muted-foreground">{text.milestonesDone(done, total)}</p>
      <p className="mt-2 text-sm text-charcoal">{text.stageText[eb3.stage]}</p>
      {banner && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{banner}</p>}
    </section>
  );
}
