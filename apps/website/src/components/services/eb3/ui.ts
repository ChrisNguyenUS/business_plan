import type { Dictionary } from "@/lib/i18n/get-dictionary";

export type Eb3Copy = Dictionary["eb3"];

export const WRAP = "mx-auto w-full max-w-[1240px] px-5 sm:px-6";
export const SECTION = "py-18 lg:py-26";
export const H2 = "text-balance text-[30px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-4xl lg:text-[46px]";
export const LEAD = "mt-4 max-w-[58ch] text-[17px] leading-relaxed sm:text-[19px]";
export const H3 = "text-xl font-bold leading-tight tracking-[-0.01em]";

const BUTTON =
  "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-semibold transition-[background-color,scale] duration-150 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-eb3-sun";
export const BTN_TEAL = `${BUTTON} bg-primary text-white hover:bg-eb3-deep`;
export const BTN_SUN = `${BUTTON} bg-eb3-sun text-charcoal hover:bg-[#ffe09a]`;
export const BTN_MID = `${BUTTON} bg-eb3-mid text-white hover:bg-primary`;
export const BTN_PALE = `${BUTTON} bg-eb3-pale text-eb3-deep hover:bg-[#d3e8e4]`;

/** "{n} người" + { n: 3 } → "3 người" */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function scrollToId(id: string, block: ScrollLogicalPosition = "start") {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block, inline: "center" });
}
