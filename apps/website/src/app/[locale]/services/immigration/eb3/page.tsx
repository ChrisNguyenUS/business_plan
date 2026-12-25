import Image from "next/image";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeAlternates } from "@/lib/seo/alternates";
import { ORGANIZATION_ID } from "@/lib/seo/json-ld";
import { SITE_URL } from "@/lib/seo/site";
import { employersOf } from "@/lib/services/eb3-jobs";
import { getEb3Jobs, getEb3Timing } from "@/lib/services/eb3-jobs-public";
import { I140_MONTHS } from "@/lib/services/eb3-timing";
import { US_STATES } from "@/lib/services/eb3-us-states";
import Eb3MessengerButton from "@/components/services/Eb3MessengerButton";
import Eb3ScreeningForm from "@/components/services/Eb3ScreeningForm";
import Family from "@/components/services/eb3/Family";
import JobList from "@/components/services/eb3/JobList";
import JobMap from "@/components/services/eb3/JobMap";
import { JobPickProvider } from "@/components/services/eb3/JobPick";
import Process, { type ProcessLane } from "@/components/services/eb3/Process";
import StickyCta from "@/components/services/eb3/StickyCta";
import Timeline from "@/components/services/eb3/Timeline";
import { BTN_MID, BTN_PALE, BTN_SUN, H2, H3, LEAD, SECTION, WRAP, fill } from "@/components/services/eb3/ui";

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

const range = (r: [number, number]) => (r[0] === r[1] ? String(r[0]) : `${r[0]}–${r[1]}`);

export default async function Eb3Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const [{ eb3 }, jobs, timing] = await Promise.all([getDictionary(locale), getEb3Jobs(locale), getEb3Timing()]);
  const { hero, process } = eb3;

  const employers = employersOf(jobs);
  const jobStates = new Set(jobs.filter((j) => j.status !== "closed").map((j) => j.state));
  const states = US_STATES.filter((s) => jobStates.has(s.code));

  const times: Record<string, string | number> = { i140: I140_MONTHS };
  if (timing.pwd) times.pwd = range(timing.pwd);
  if (timing.perm) times.perm = range(timing.perm);
  const withTimes = (lanes: ProcessLane[]): ProcessLane[] =>
    lanes.map((l) => ({
      ...l,
      steps: l.steps.map((s) => {
        const time = fill(s.time, times);
        return { ...s, time: time.includes("{") ? process.unknown : time };
      }),
    }));
  const shared = withTimes(process.lanes);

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
        <section id="eb3-hero" className="bg-eb3-deep py-9 text-white lg:-mt-4 lg:pb-15 lg:pt-19">
          <div className={`${WRAP} grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]`}>
            <div>
              <h1 className="text-[35px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-5xl lg:text-[clamp(40px,4.1vw,57px)]">
                {hero.title_1}<br />{hero.title_2}
              </h1>
              <p className={LEAD}>{hero.sub}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#eb3-check" className={BTN_SUN}>{hero.cta_check}</a>
                <a href="#eb3-jobs" className={BTN_MID}>{hero.cta_jobs}</a>
              </div>
              <dl className="mt-10 hidden grid-cols-3 gap-5 sm:grid">
                {hero.facts.map((f) => (
                  <div key={f.value} className="flex flex-col">
                    <dt className="order-2 mt-1 text-[15px] leading-snug">{f.text}</dt>
                    <dd className="text-2xl font-bold leading-tight tracking-[-0.02em]">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {states.length > 0 ? (
              <JobMap states={states} hero={hero} jobsCopy={eb3.jobs} />
            ) : (
              <Image
                src="/images/eb3/manufacturing.jpg" alt={hero.photo_alt} width={1024} height={683} preload
                sizes="(min-width: 1024px) 620px, 100vw" className="aspect-[4/3] w-full rounded-2xl object-cover"
              />
            )}
          </div>
        </section>

        <section id="eb3-jobs" className={`scroll-mt-16 ${SECTION}`}>
          <div className={WRAP}>
            {jobs.length > 0 ? (
              <>
                <h2 className={H2}>{eb3.jobs.title}</h2>
                <p className={LEAD}>{eb3.jobs.sub}</p>
                <JobList copy={eb3.jobs} />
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
            <h2 className={H2}>{employers.length > 0 ? eb3.employers.title : eb3.employers.title_empty}</h2>
            {employers.length > 0 && (
              <ul className="mt-9 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {employers.map((e) => (
                  <li key={e.name} className="eb3-rise flex min-h-34 flex-col items-center justify-center rounded-[14px] bg-white p-5 text-center">
                    {e.logo ? (
                      <Image src={e.logo} alt={e.name} width={200} height={72} className="h-16 w-auto max-w-full object-contain" />
                    ) : (
                      <p className="text-xl font-bold leading-tight tracking-[-0.03em] text-eb3-deep sm:text-2xl">{e.name}</p>
                    )}
                    <p className="mt-2 text-[15px] text-[#4b5a58]">{e.places.join("; ")}</p>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-10 grid gap-8 sm:grid-cols-2">
              <div>
                <h3 className={H3}>{eb3.employers.verify_title}</h3>
                <p className="mt-1.5 max-w-[52ch]">{eb3.employers.verify_text}</p>
                <a href={DOL_DATA_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-primary underline underline-offset-4">
                  {eb3.employers.verify_link}
                </a>
              </div>
              <div>
                <h3 className={H3}>{eb3.employers.fraud_title}</h3>
                <p className="mt-1.5 max-w-[52ch]">{eb3.employers.fraud_text}</p>
              </div>
            </div>
          </div>
        </section>

        <section className={SECTION}>
          <div className={WRAP}>
            <Process
              copy={{ title: process.title, sub: process.sub, where: process.where, vn: process.vn, us: process.us }}
              lanes={{ vn: [...shared, ...withTimes(process.lanes_vn)], us: [...shared, ...withTimes(process.lanes_us)] }}
            />
            <Timeline timing={timing} copy={process} locale={locale} />
          </div>
        </section>

        <section className={`bg-eb3-sun ${SECTION}`}>
          <div className={WRAP}><Family copy={eb3.family} /></div>
        </section>

        <section className={SECTION}>
          <div className={WRAP}>
            <h2 className={H2}>{eb3.cost.title}</h2>
            <div className="mt-9 grid gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
              <div className="eb3-rise rounded-2xl bg-eb3-deep p-6 text-white sm:p-8">
                <h3 className="text-2xl font-bold tracking-[-0.01em]">{eb3.cost.employer_title}</h3>
                <p className="mt-5">{eb3.cost.employer_text}</p>
              </div>
              <div className="eb3-rise rounded-2xl bg-eb3-pale p-6 sm:p-8">
                <h3 className="text-2xl font-bold tracking-[-0.01em]">{eb3.cost.you_title}</h3>
                <dl className="mt-5 grid gap-6 sm:grid-cols-3">
                  {eb3.cost.you_items.map((c) => (
                    <div key={c.title}>
                      <dt className="font-bold">{c.title}</dt>
                      <dd className="mt-1">{c.desc}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
            <div className="mt-6"><Eb3MessengerButton label={eb3.cost.cta} /></div>
          </div>
        </section>

        <section id="eb3-check" className={`scroll-mt-16 bg-eb3-deep text-white ${SECTION}`}>
          <div className={`${WRAP} grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14`}>
            <div>
              <h2 className={H2}>{eb3.form.title}</h2>
              <p className={LEAD}>{eb3.form.sub}</p>
              <ul className="mt-7 grid gap-2.5">
                {eb3.fit.map((item) => (
                  <li key={item} className="relative pl-7 before:absolute before:left-0 before:top-2 before:h-[7px] before:w-3.5 before:-rotate-45 before:border-b-3 before:border-l-3 before:border-eb3-sun">
                    {item}
                  </li>
                ))}
              </ul>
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
              <a href="#eb3-check" className={`mt-6 ${BTN_PALE}`}>{eb3.faq_cta}</a>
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
          <p className="mt-3 max-w-[92ch] text-[13px] text-[#4b5a58]">
            {eb3.credits} <a href={CC_BY_SA_URL} target="_blank" rel="noopener noreferrer license" className="underline">CC BY-SA 3.0</a>.
          </p>
        </section>
      </div>
      <StickyCta label={eb3.sticky_cta} />
    </JobPickProvider>
  );
}
