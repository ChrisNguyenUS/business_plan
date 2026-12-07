"use client";

import { useParams } from "next/navigation";
import { Overview } from "@/components/portal/overview/Overview";
import { PortalView } from "@/components/portal/PortalView";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";
import { hasPortalMenu } from "@/lib/portal/model";
import { EMPTY_PORTAL } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { state, retry, selected, selectedDocuments, jobUnread, jobDocsDue } = usePortalData();
  const calendlyUrl = process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK;

  if (state.status === "loading") return <PortalSpinner />;

  // EB-3 clients get the Overview; everyone else gets the one-page view (inside the menu when they have jobs).
  if (state.status === "ready" && selected) {
    return (
      <div className="space-y-6">
        {state.notice === "ambiguous" && (
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{PORTAL_COPY[locale].ambiguous}</p>
        )}
        <Overview key={selected.id} eb3={selected} data={state.data} locale={locale} calendlyUrl={calendlyUrl} documents={selectedDocuments} jobUnread={jobUnread} jobDocsDue={jobDocsDue} />
      </div>
    );
  }

  return (
    <PortalView
      data={state.status === "ready" ? state.data : EMPTY_PORTAL}
      locale={locale}
      calendlyUrl={calendlyUrl}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={retry}
      jobUnread={jobUnread}
      jobDocsDue={jobDocsDue}
      hasMenu={state.status === "ready" && hasPortalMenu(state.data)}
    />
  );
}
