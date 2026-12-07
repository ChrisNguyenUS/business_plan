"use client";

import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ServicesList } from "@/components/portal/services/ServicesList";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function ServicesPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, jobUnread, jobDocsDue } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.loadError}{" "}
        <button type="button" onClick={retry} className="font-semibold underline">{copy.retry}</button>
      </div>
      </div>
    );
  }
  return <div className="mx-auto max-w-4xl px-4 py-8"><ServicesList jobs={state.data.jobs} copy={copy} locale={locale} unread={jobUnread} docsDue={jobDocsDue} /></div>;
}
