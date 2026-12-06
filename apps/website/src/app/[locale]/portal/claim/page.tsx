"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";
import { claimMessage, toClaimResult, type ClaimResult } from "@/lib/portal/claim";

function Claim() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [failed, setFailed] = useState<Exclude<ClaimResult, "ok"> | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.rpc("claim_portal_invite", { p_token: token }).then(({ data, error }) => {
      if (!alive) return;
      const result = toClaimResult(error ? null : data);
      if (result === "ok") router.replace(`/${locale}/portal`);
      else setFailed(result);
    });
    return () => {
      alive = false;
    };
  }, [token, locale, router]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {failed ? (
        <>
          <p role="alert" className="text-charcoal">{claimMessage(failed, copy)}</p>
          <Link href={`/${locale}/portal`} className="text-sm font-semibold text-primary">{copy.claim.toPortal}</Link>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">{copy.claim.working}</p>
      )}
    </div>
  );
}

export default function ClaimPage() {
  return (
    <Suspense fallback={null}>
      <Claim />
    </Suspense>
  );
}
