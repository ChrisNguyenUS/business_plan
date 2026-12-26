import Image from "next/image";
import { ArrowRight, ClipboardList, FileText, Info, Link2, ListChecks, Route, UsersRound } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeAlternates } from "@/lib/seo/alternates";
import { ORGANIZATION_ID } from "@/lib/seo/json-ld";
import { SITE_URL } from "@/lib/seo/site";
import { getEb3Jobs, getEb3Timing } from "@/lib/services/eb3-jobs-public";
import { stageMonths } from "@/lib/services/eb3-timing";
import Eb3MessengerButton from "@/components/services/Eb3MessengerButton";
import Eb3ScreeningForm from "@/components/services/Eb3ScreeningForm";
import Costs from "@/components/services/eb3/Costs";
import Family from "@/components/services/eb3/Family";
import JobList from "@/components/services/eb3/JobList";
import { JobPickProvider } from "@/components/services/eb3/JobPick";
import Process from "@/components/services/eb3/Process";
import StickyCta from "@/components/services/eb3/StickyCta";
import Timeline from "@/components/services/eb3/Timeline";
import { BTN_GHOST, BTN_LINE, BTN_SUN, H2, LEAD, SECTION, WRAP, fill } from "@/components/services/eb3/ui";

const PATH = "/services/immigration/eb3";
const DOL_DATA_URL = "https://www.dol.gov/agencies/eta/foreign-labor/performance";
const CC_BY_SA_URL = "https://creativecommons.org/licenses/by-sa/3.0/";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { eb3 } = await getDictionary(locale as Locale);
  return {
    title: eb3.meta_title,
    description: eb3.meta_desc,
    alternates: localeAlternates(locale as Locale, PATH),
  };
}

const FACT_ICONS = [Route, UsersRound, ListChecks];
const ROLE_ICONS = [Link2, FileText, ClipboardList];

export default async function Eb3Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const [{ eb3 }, jobs, timing] = await Promise.all([getDictionary(locale), getEb3Jobs(locale), getEb3Timing()]);
  const { hero, process } = eb3;

  const months = stageMonths(timing);
  const time = (template: string) => {
    const text = fill(template, months);
    return text.includes("{") ? process.unknown : text;
  };
  const stages = process.stages.map((s) => ({
    ...s,
    time: time(s.time),
    steps: s.steps.map((step) => ({ ...step, time: time(step.time) })),
  }));

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: eb3.meta_title,
      description: eb3.meta_desc,
      serviceType: "EB-3 Other Workers immigration case support",
      provider: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Manna One Solution", url: SITE_URL },
      areaServed: [
        { "@type": "Country", name: "Vietnam" },
        { "@type": "Country", name: "United States" },
      ],
      url: `${SITE_URL}/${locale}${PATH}`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: eb3.faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  return (
    <JobPickProvider jobs={jobs}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="overflow-x-clip text-[17px] leading-[1.55] text-charcoal">
        <section id="eb3-hero" className="relative bg-eb3-deep text-white lg:-mt-4">
          <div className={`${WRAP} lg:min-h-[540px]`}>
            <div className="relative z-10 py-10 lg:flex lg:min-h-[540px] lg:w-[54%] lg:flex-col lg:justify-center lg:py-14">
              <h1 className="text-balance text-[34px] font-bold leading-[1.12] tracking-[-0.03em] sm:text-5xl lg:text-[clamp(40px,3.9vw,54px)]">
                {hero.title_1} <span className="text-eb3-sun">{hero.title_2}</span>
              </h1>
              <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed lg:text-lg">{hero.sub}</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <a href="#eb3-check" className={`${BTN_SUN} gap-2`}>{hero.cta_check}<ArrowRight aria-hidden="true" className="size-5" /></a>
                <a href="#eb3-jobs" className={BTN_GHOST}>{hero.cta_jobs}</a>
              </div>
              <ul className="mt-8 grid gap-3 text-[15px] sm:grid-cols-3 sm:gap-5">
                {hero.facts.map((f, i) => {
                  const Icon = FACT_ICONS[i];
                  return (
                    <li key={f} className="flex items-center gap-3 leading-snug sm:items-start">
                      <Icon aria-hidden="true" className="size-6 shrink-0 text-eb3-sun" />
                      {f}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
          <div className="relative aspect-[16/10] lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[47%] lg:[clip-path:polygon(18%_0,100%_0,100%_100%,0_100%)]">
            <Image src="/images/eb3/warehouse.jpg" alt={hero.photo_alt} fill preload sizes="(min-width: 1024px) 47vw, 100vw" className="object-cover object-[38%_50%]" />
          </div>
        </section>

        <section id="eb3-jobs" className={`scroll-mt-16 ${SECTION}`}>
          <div className={WRAP}>
            {jobs.length > 0 ? (
              <>
                <h2 className={H2}>{eb3.jobs.title}</h2>
                <p className={LEAD}>{eb3.jobs.sub}</p>
                <JobList copy={eb3.jobs} locale={locale} />
              </>
            ) : (
              <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div>
                  <h2 className={H2}>{eb3.jobs.empty_title}</h2>
                  <p className={LEAD}>{eb3.jobs.empty_text}</p>
                </div>
                <Eb3MessengerButton label={eb3.jobs.empty_cta} />
              </div>
            )}
          </div>
        </section>

        <section className={`bg-eb3-pale ${SECTION}`}>
          <div className={WRAP}>
            <h2 className={H2}>{eb3.roles.title}</h2>
            <p className={LEAD}>{eb3.roles.sub}</p>
            <ul className="mt-8 grid gap-4 lg:grid-cols-3">
              {eb3.roles.items.map((r, i) => {
                const Icon = ROLE_ICONS[i];
                return (
                  <li key={r.title} className="flex gap-4 rounded-2xl bg-white p-5 sm:p-6">
                    <Icon aria-hidden="true" className="mt-0.5 size-8 shrink-0 text-primary" strokeWidth={1.8} />
                    <div>
                      <h3 className="text-lg font-bold leading-tight tracking-[-0.01em]">{r.title}</h3>
                      <p className="mt-1.5">{r.text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-6 max-w-[90ch] text-[15px]">
              {eb3.roles.verify_text}{" "}
              <a href={DOL_DATA_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-4">{eb3.roles.verify_link}</a>
            </p>
          </div>
        </section>

        <section className={SECTION}>
          <div className={`${WRAP} grid gap-14 lg:grid-cols-2 lg:gap-16`}>
            <div>
              <h2 className={H2}>{eb3.fit.title}</h2>
              <ul className="mt-6 grid gap-2.5">
                {eb3.fit.items.map((item) => (
                  <li key={item} className="relative pl-7 before:absolute before:left-0 before:top-2 before:h-[7px] before:w-3.5 before:-rotate-45 before:border-b-3 before:border-l-3 before:border-primary">
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[15px] text-[#4b5a58]">{eb3.fit.note}</p>
              <a href="#eb3-check" className={`mt-6 gap-2 ${BTN_SUN}`}>{eb3.fit.cta}<ArrowRight aria-hidden="true" className="size-5" /></a>
            </div>
            <Family copy={eb3.family} />
          </div>
        </section>

        <section id="eb3-process" className={`scroll-mt-16 bg-eb3-pale ${SECTION}`}>
          <div className={WRAP}>
            <h2 className={H2}>{process.title}</h2>
            <p className={LEAD}>{process.sub}</p>
            <Process stages={stages} copy={process} />
            <Timeline timing={timing} copy={process} locale={locale} />
          </div>
        </section>

        <section id="eb3-cost" className={`scroll-mt-16 ${SECTION}`}>
          <div className={WRAP}>
            <h2 className={H2}>{eb3.cost.title}</h2>
            <p className={LEAD}>{eb3.cost.sub}</p>
            <Costs copy={eb3.cost} />
            <div className="mt-6 grid items-center gap-5 rounded-2xl bg-eb3-pale p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="flex gap-3">
                <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                <div>
                  <p>{eb3.cost.employer}</p>
                  <p className="mt-2 font-semibold">{eb3.cost.note}</p>
                </div>
              </div>
              <Eb3MessengerButton label={eb3.cost.cta} />
            </div>
          </div>
        </section>

        <section id="eb3-check" className={`scroll-mt-16 bg-eb3-deep text-white ${SECTION}`}>
          <div className={`${WRAP} grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14`}>
            <div>
              <h2 className={H2}>{eb3.form.title}</h2>
              <p className={LEAD}>{eb3.form.sub}</p>
              <p className="mt-5 max-w-[52ch] text-[15px]">{eb3.fit.note}</p>
            </div>
            <div className="rounded-2xl bg-white p-5 text-charcoal sm:p-8">
              <Eb3ScreeningForm copy={eb3.form} locale={locale} />
            </div>
          </div>
        </section>

        <section className={SECTION}>
          <div className={`${WRAP} grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12`}>
            <div>
              <h2 className={H2}>{eb3.faq_title}</h2>
              <a href="#eb3-check" className={`mt-6 ${BTN_LINE}`}>{eb3.faq_cta}</a>
            </div>
            <div className="grid content-start gap-2.5">
              {eb3.faq.map((f) => (
                <details key={f.q} className="group rounded-[14px] bg-eb3-pale px-5">
                  <summary className="flex cursor-pointer list-none justify-between gap-4 py-4.5 font-semibold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden="true" className="text-2xl leading-none text-primary transition-transform duration-200 group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-[70ch] pb-5">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`${WRAP} pb-14 text-[15px]`}>
          <p className="max-w-[92ch]">{eb3.disclaimer}</p>
          <p className="mt-3 max-w-[92ch] text-sm text-[#4b5a58]">
            {eb3.credits} <a href={CC_BY_SA_URL} target="_blank" rel="noopener noreferrer license" className="underline">CC BY-SA 3.0</a>. {eb3.trademark}
          </p>
        </section>
      </div>
      <StickyCta label={eb3.sticky_cta} />
    </JobPickProvider>
  );
}
