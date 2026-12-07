// apps/website/src/app/[locale]/portal/(main)/messages/page.tsx
"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { MessagesCenter } from "@/components/portal/messages/MessagesCenter";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";

function MessagesPageInner() {
  const params = useParams<{ locale: string }>();
  const search = useSearchParams();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const { state, retry, selected, reloadUnread } = usePortalData();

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
  const tab = search.get("tab") === "activity" ? "activity" : "conversation";
  return (
    <MessagesCenter
      key={selected.id}
      caseId={selected.id}
      path={selected.path}
      closed={selected.stage === "cancelled"}
      tab={tab}
      locale={locale}
      onRead={reloadUnread}
    />
  );
}

/** useSearchParams needs a Suspense boundary for the build. */
export default function MessagesPage() {
  return (
    <Suspense fallback={<PortalSpinner />}>
      <MessagesPageInner />
    </Suspense>
  );
}
