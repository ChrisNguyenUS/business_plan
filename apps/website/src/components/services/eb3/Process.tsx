import {
  ArrowDown, CircleCheck, FileCheck, FilePenLine, FileText, Flag, Handshake, Hourglass, IdCard, Landmark, Stamp, UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface ProcessStep {
  title: string;
  /** Time until the next step; the last one has none */
  wait?: string;
  /** This wait is for the visa line, not for an agency to finish */
  in_line?: boolean;
}

export interface ProcessGroup {
  /** Who handles these steps */
  agency: string;
  steps: ProcessStep[];
}

interface Look { icon: LucideIcon; steps: LucideIcon[]; block: string; card: string; ink: string; rail: string }

// One look per agency, in the order of the copy: the block on the left and its steps on the right match.
const LOOKS: Look[] = [
  { icon: Handshake, steps: [FilePenLine], block: "bg-[#fdeabb] border-[#efd793]", card: "bg-[#fff8e6] border-[#efdca6]", ink: "text-[#8a5a00]", rail: "bg-[#dcb757]" },
  { icon: UsersRound, steps: [FileText, IdCard, CircleCheck], block: "bg-[#fbdabb] border-[#f0c49a]", card: "bg-[#fff1e4] border-[#f2cfae]", ink: "text-[#a84a08]", rail: "bg-[#e79a57]" },
  { icon: Stamp, steps: [FileText, FileCheck, CircleCheck], block: "bg-[#c0e4dc] border-[#9fd0c5]", card: "bg-[#dcf1ec] border-[#aed8ce]", ink: "text-[#1d6459]", rail: "bg-[#57ab9c]" },
  { icon: Landmark, steps: [FilePenLine], block: "bg-[#ddd1f6] border-[#c6b5ea]", card: "bg-[#f2edfd] border-[#cfc1ee]", ink: "text-[#573aa8]", rail: "bg-[#9d84d6]" },
  { icon: Flag, steps: [UsersRound], block: "bg-[#f8c6be] border-[#eba99e]", card: "bg-[#feeeeb] border-[#efb8ae]", ink: "text-[#a8321f]", rail: "bg-[#dc7a6b]" },
];

const RAIL = "absolute left-[9px] w-0.5";

function Wait({ step, rail }: { step: ProcessStep; rail: string }) {
  const Icon = step.in_line ? Hourglass : ArrowDown;
  return (
    <div className="relative py-2.5 pl-8 lg:py-3">
      <span aria-hidden="true" className={`${RAIL} inset-y-0 ${rail}`} />
      <p className={`mx-auto flex w-fit items-center gap-1.5 rounded-full px-3.5 py-1 text-[15px] font-semibold leading-snug ${step.in_line ? "bg-eb3-sun text-charcoal" : "bg-white text-eb3-deep"}`}>
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {step.wait}
      </p>
    </div>
  );
}

/** The whole path as one column: who handles it on the left (above, on a phone), its steps on the right, the wait between steps. */
export default function Process({ groups }: { groups: ProcessGroup[] }) {
  return (
    <ol>
      {groups.map((g, i) => {
        const look = LOOKS[i];
        const last = g.steps[g.steps.length - 1];
        return (
          <li key={g.agency} className="grid sm:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] sm:gap-x-4 lg:max-xl:gap-x-3">
            <h3 className={`mb-2.5 flex items-center gap-3 rounded-xl border px-4 py-3 text-base font-bold leading-snug sm:mb-0 lg:max-xl:gap-2.5 lg:max-xl:px-3 lg:max-xl:text-[15px] ${look.block}`}>
              <look.icon aria-hidden="true" className={`size-7 shrink-0 ${look.ink}`} strokeWidth={1.75} />
              <span className="text-balance">{g.agency}</span>
            </h3>
            <ol className="flex flex-col">
              {g.steps.map((s, n) => {
                const Icon = look.steps[n];
                const first = i === 0 && n === 0;
                const end = i === groups.length - 1 && s === last;
                return (
                  <li key={s.title} className="only:flex only:grow">
                    <div className="relative flex w-full pl-8">
                      {!first && <span aria-hidden="true" className={`${RAIL} bottom-1/2 top-0 ${n === 0 ? "max-sm:hidden" : ""} ${look.rail}`} />}
                      {!end && <span aria-hidden="true" className={`${RAIL} bottom-0 top-1/2 ${look.rail}`} />}
                      <span aria-hidden="true" className={`absolute left-0 top-1/2 size-5 -translate-y-1/2 rounded-full border-[3px] border-eb3-pale ${look.rail}`} />
                      <p className={`flex min-h-14 w-full lg:min-h-16 items-center gap-3 rounded-xl border px-4 py-3 text-base font-semibold leading-snug ${look.card}`}>
                        <Icon aria-hidden="true" className={`size-[22px] shrink-0 ${look.ink}`} strokeWidth={1.75} />
                        <span className="text-balance">{s.title}</span>
                      </p>
                    </div>
                    {s !== last && s.wait && <Wait step={s} rail={look.rail} />}
                  </li>
                );
              })}
            </ol>
            {last.wait && (
              <>
                <ArrowDown aria-hidden="true" className="hidden size-5 self-center justify-self-center text-primary sm:block" />
                <Wait step={last} rail={look.rail} />
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
