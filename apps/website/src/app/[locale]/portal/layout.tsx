"use client";

import { useAuth } from "@/components/providers/AuthProvider";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const params = useParams();
  const locale = params.locale as string;
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      // Come back here after sign-in (e.g. the claim link from an invite email).
      const here = `${window.location.pathname}${window.location.search}`;
      router.push(`/${locale}/login?next=${encodeURIComponent(here)}`);
    }
  }, [user, loading, locale, router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return null;

  return <>{children}</>;
}
