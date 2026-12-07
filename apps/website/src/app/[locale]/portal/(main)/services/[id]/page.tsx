"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ServiceDetail } from "@/components/portal/services/ServiceDetail";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function ServiceDetailPage() {
  const params = useParams<{ locale: string; id: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, reloadUnread, reloadJobDocsDue } = usePortalData();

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

  const job = state.data.jobs.find((j) => j.id === params.id);
  if (!job) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="space-y-3">
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{copy.servicesPage.notFound}</p>
        <Link href={`/${locale}/portal/services`} className="inline-block text-sm font-semibold text-primary">{copy.servicesPage.back}</Link>
      </div>
      </div>
    );
  }
  return <div className="mx-auto max-w-4xl px-4 py-8"><ServiceDetail job={job} copy={copy} locale={locale} onRead={reloadUnread} onDocsChanged={reloadJobDocsDue} /></div>;
}
