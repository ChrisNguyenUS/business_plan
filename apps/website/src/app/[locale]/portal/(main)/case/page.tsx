"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CaseDetails } from "@/components/portal/case/CaseDetails";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function CasePage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (selected) return <CaseDetails key={selected.id} eb3={selected} locale={locale} />;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 text-center">
      {state.status === "error" ? (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
          {copy.loadError}{" "}
          <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-white p-6">
          <p className="font-medium text-charcoal">{copy.eb3Portal.notFound}</p>
          <Link href={`/${locale}/portal`} className="mt-3 inline-block text-sm font-semibold text-primary">{copy.eb3Portal.back}</Link>
        </div>
      )}
    </div>
  );
}
