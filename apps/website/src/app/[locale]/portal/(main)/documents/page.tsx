"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { DocumentCenter } from "@/components/portal/documents/DocumentCenter";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

export default function DocumentsPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected, documents, selectedDocuments, reloadDocuments } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;
  if (state.status === "error" || !selected) {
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
  if (documents.status === "idle" || documents.status === "loading") return <PortalSpinner />;
  if (documents.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
        {copy.documents.loadError}{" "}
        <button type="button" onClick={reloadDocuments} className="font-semibold underline">{copy.documents.retry}</button>
      </div>
    );
  }
  const doc = selectedDocuments ?? { eb3_case_id: selected.id, people: [], requests: [] };
  return <DocumentCenter key={selected.id} doc={doc} locale={locale} onChanged={reloadDocuments} />;
}
