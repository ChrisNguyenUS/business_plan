import { ArrowDown } from "lucide-react";

export interface ProcessGroup {
  /** Who handles these steps */
  agency: string;
  /** `wait`: time until the next step; the last one has none */
  steps: { title: string; wait?: string }[];
}

// One tint per agency: the block on the left and its steps on the right match.
const TINTS = ["bg-[#ffe9ad]", "bg-[#f9d9b6]", "bg-[#c5e2db]", "bg-[#dccff5]", "bg-[#f5b9ae]"];

function Wait({ text }: { text: string }) {
  return (
    <p className="flex items-center justify-center gap-2 py-2 text-[15px] font-medium">
      <ArrowDown aria-hidden="true" className="size-5 shrink-0 text-primary" />
      {text}
    </p>
  );
}

/** The whole path as one column: the agency on the left, its steps on the right, the wait between steps. */
export default function Process({ groups }: { groups: ProcessGroup[] }) {
  return (
    <ol>
      {groups.map((g, i) => {
        const last = g.steps[g.steps.length - 1];
        return (
          <li key={g.agency} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 sm:gap-x-6">
            <h3 className={`flex items-center justify-center rounded-xl px-2.5 py-4 text-center text-[15px] font-bold leading-snug sm:text-[17px] ${TINTS[i]}`}>
              {g.agency}
            </h3>
            <ol className="flex flex-col">
              {g.steps.map((s) => (
                <li key={s.title} className="only:flex only:grow">
                  <p className={`flex min-h-14 w-full items-center justify-center text-balance rounded-xl px-3 py-3 text-center text-[15px] font-semibold leading-snug sm:text-base ${TINTS[i]}`}>
                    {s.title}
                  </p>
                  {s !== last && s.wait && <Wait text={s.wait} />}
                </li>
              ))}
            </ol>
            {last.wait && (
              <>
                <ArrowDown aria-hidden="true" className="size-5 self-center justify-self-center text-primary" />
                <Wait text={last.wait} />
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
