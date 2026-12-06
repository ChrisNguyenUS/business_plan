"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { supabase } from "@/lib/supabase";
import { PortalView } from "@/components/portal/PortalView";
import { toPortalLocale } from "@/lib/portal/copy";
import { parsePortalData, type PortalData } from "@/lib/portal/types";

const CALENDLY_FALLBACK = "https://calendly.com/mannaonesolution";

type State =
  | { status: "loading" }
  | { status: "ready"; data: PortalData; notice: "ambiguous" | null }
  | { status: "error" };

/** Links a Google sign-in to its client first (never blocks the page), then reads the file. */
async function fetchPortal(): Promise<State> {
  const link = await supabase.rpc("portal_link_by_google");
  const res = await supabase.rpc("portal_my_services");
  if (res.error) {
    console.error("portal_my_services failed", res.error);
    return { status: "error" };
  }
  return { status: "ready", data: parsePortalData(res.data), notice: link.data === "ambiguous" ? "ambiguous" : null };
}

export default function PortalPage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const { user } = useAuth();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    if (!user) return;
    let alive = true;
    fetchPortal().then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, [user]);

  if (state.status === "loading") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
      </div>
    );
  }

  return (
    <PortalView
      data={state.status === "ready" ? state.data : { clients: [], jobs: [], eb3: [], cases: [] }}
      locale={locale}
      calendlyUrl={process.env.NEXT_PUBLIC_CALENDLY_URL ?? CALENDLY_FALLBACK}
      notice={state.status === "ready" ? state.notice : null}
      error={state.status === "error"}
      onRetry={() => {
        setState({ status: "loading" });
        fetchPortal().then(setState);
      }}
    />
  );
}
