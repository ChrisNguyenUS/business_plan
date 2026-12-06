"use client";

import { useParams } from "next/navigation";
import { PortalView } from "@/components/portal/PortalView";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { toPortalLocale } from "@/lib/portal/copy";
import { EMPTY_PORTAL } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { state, retry } = usePortalData();

  if (state.status === "loading") return <PortalSpinner />;

  return (
    <PortalView
      data={state.status === "ready" ? state.data : EMPTY_PORTAL}
      locale={locale}
      calendlyUrl={process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={retry}
    />
  );
}
