import { ArrowRight, ChevronDown, FileCheck2, FileText, FolderOpen, UsersRound, type LucideIcon } from "lucide-react";
import type { Eb3Copy } from "./ui";

export interface ProcessStage {
  title: string;
  desc: string;
  time: string;
  steps: { title: string; desc: string; time: string }[];
}

const ICONS: LucideIcon[] = [FolderOpen, FileText, FileCheck2, UsersRound];

/** Four stages: a column on phones, a row on desktop. Times arrive filled in by the server. */
export default function Process({ stages, copy }: { stages: ProcessStage[]; copy: Pick<Eb3Copy["process"], "steps_label"> }) {
  return (
    <ol className="mt-8 grid gap-3 lg:grid-cols-4 lg:items-start lg:gap-6">
      {stages.map((stage, i) => {
        const Icon = ICONS[i];
        return (
          <li key={stage.title} className="relative rounded-2xl border border-[#d5e3e0] bg-white p-5">
            <div className="flex items-center gap-3 lg:min-h-12">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white">{i + 1}</span>
              <Icon aria-hidden="true" className="size-6 shrink-0 text-primary" />
              <h3 className="text-lg font-bold leading-tight tracking-[-0.01em]">{stage.title}</h3>
            </div>
            <p className="mt-3 text-[15px] lg:min-h-[4.5rem]">{stage.desc}</p>
            <p className="mt-3 inline-block rounded-full bg-eb3-sun px-3.5 py-1 text-[15px] font-semibold">{stage.time}</p>
            <details className="group mt-3 border-t border-[#d5e3e0]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between pt-2 text-[15px] font-semibold text-primary [&::-webkit-details-marker]:hidden">
                {copy.steps_label}
                <ChevronDown aria-hidden="true" className="size-5 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <ul className="grid gap-3 pt-1 text-[15px]">
                {stage.steps.map((s) => (
                  <li key={s.title}>
                    <p className="font-semibold">{s.title}</p>
                    <p>{s.desc}</p>
                    <p className="font-medium text-primary">{s.time}</p>
                  </li>
                ))}
              </ul>
            </details>
            {i < stages.length - 1 && (
              <ArrowRight aria-hidden="true" className="absolute -bottom-[18px] left-7 z-10 size-6 rotate-90 rounded-full bg-white p-0.5 text-primary lg:-right-6 lg:bottom-auto lg:left-auto lg:top-6.5 lg:rotate-0" />
            )}
          </li>
        );
      })}
    </ol>
  );
}
