import type { Dictionary } from "@/lib/i18n/get-dictionary";

export type Eb3Copy = Dictionary["eb3"];

export const WRAP = "mx-auto w-full max-w-[1240px] px-5 sm:px-6";
export const SECTION = "py-14 lg:py-20";
export const H2 = "text-balance text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[32px] lg:text-[36px]";
export const LEAD = "mt-3 max-w-[64ch] text-[17px] leading-relaxed";
export const H3 = "text-xl font-bold leading-tight tracking-[-0.01em]";

const BUTTON =
  "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-semibold transition-[background-color,scale] duration-150 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-eb3-sun";
export const BTN_TEAL = `${BUTTON} bg-primary text-white hover:bg-eb3-deep`;
export const BTN_SUN = `${BUTTON} bg-eb3-sun text-charcoal hover:bg-[#ffe09a]`;
export const BTN_LINE = `${BUTTON} border border-[#8fa3a0] bg-white text-eb3-deep hover:border-primary hover:bg-eb3-pale`;
export const BTN_GHOST = `${BUTTON} border-2 border-white/80 text-white hover:bg-white/10`;

/** "{n} người" + { n: 3 } → "3 người" */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function scrollToId(id: string, block: ScrollLogicalPosition = "start") {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block, inline: "center" });
}
