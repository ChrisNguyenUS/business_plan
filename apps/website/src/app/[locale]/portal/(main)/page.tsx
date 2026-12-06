"use client";

import { useParams } from "next/navigation";
import { Overview } from "@/components/portal/overview/Overview";
import { PortalView } from "@/components/portal/PortalView";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { toPortalLocale } from "@/lib/portal/copy";
import { EMPTY_PORTAL } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { state, retry, selected } = usePortalData();
  const calendlyUrl = process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK;

  if (state.status === "loading") return <PortalSpinner />;

  // EB-3 clients get the new Overview; everyone else keeps today's page until slice F.
  if (state.status === "ready" && selected) {
    return <Overview key={selected.id} eb3={selected} data={state.data} locale={locale} calendlyUrl={calendlyUrl} />;
  }

  return (
    <PortalView
      data={state.status === "ready" ? state.data : EMPTY_PORTAL}
      locale={locale}
      calendlyUrl={calendlyUrl}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={retry}
    />
  );
}
