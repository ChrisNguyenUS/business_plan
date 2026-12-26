import { ChevronDown } from "lucide-react";
import type { Eb3Copy } from "./ui";

/** Who gets paid for what: a table on desktop, one accordion per fee on phones. */
export default function Costs({ copy }: { copy: Eb3Copy["cost"] }) {
  const { columns, items } = copy;
  const fields = ["included", "excluded", "payee", "when"] as const;
  return (
    <>
      <table className="mt-8 hidden w-full table-fixed border-collapse text-left text-[15px] lg:table">
        <thead>
          <tr className="bg-eb3-deep text-white">
            <th scope="col" className="w-[26%] rounded-tl-2xl p-4 font-semibold">{columns.fee}</th>
            {fields.map((f) => <th key={f} scope="col" className="p-4 font-semibold last:rounded-tr-2xl">{columns[f]}</th>)}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.title} className="border-b border-[#d5e3e0] align-top">
              <th scope="row" className="p-4 font-normal">
                <span className="block text-[17px] font-bold">{item.title}</span>
                <span className="mt-1 block">{item.desc}</span>
              </th>
              {fields.map((f) => <td key={f} className="p-4">{item[f]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-6 grid gap-2.5 lg:hidden">
        {items.map((item) => (
          <details key={item.title} className="group rounded-[14px] border border-[#d5e3e0] bg-white px-4">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-bold [&::-webkit-details-marker]:hidden">
              {item.title}
              <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-primary transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p>{item.desc}</p>
            <dl className="grid gap-3 pb-5 pt-3 text-[15px]">
              {fields.map((f) => (
                <div key={f}>
                  <dt className="font-semibold text-primary">{columns[f]}</dt>
                  <dd>{item[f]}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </>
  );
}
