"use client";

import { useParams } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { usePortalData } from "@/components/portal/PortalDataProvider";
import { PortalSpinner } from "@/components/portal/PortalSpinner";
import { ContactCard } from "@/components/portal/profile/ContactCard";
import { LanguageCard } from "@/components/portal/profile/LanguageCard";
import { SecurityCard } from "@/components/portal/profile/SecurityCard";
import { PORTAL_COPY, toPortalLocale } from "@/lib/portal/copy";
import { profileRequestTarget, signInMethods } from "@/lib/portal/profile";

export default function ProfilePage() {
  const params = useParams<{ locale: string }>();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const text = copy.profile;
  const { state, profile, reloadProfile, selected, eb3List } = usePortalData();
  const { user, signOut } = useAuth();

  if (profile.status === "loading" || state.status === "loading") return <PortalSpinner />;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-charcoal">{text.title}</h1>
      {profile.status === "error" ? (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
          {copy.loadError}{" "}
          <button type="button" onClick={reloadProfile} className="font-semibold underline">{copy.retry}</button>
        </div>
      ) : profile.profile === null ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{text.notSetUp}</p>
      ) : (
        <>
          <ContactCard
            profile={profile.profile}
            target={profileRequestTarget(selected, eb3List, state.status === "ready" ? state.data.jobs : [])}
            locale={locale}
            text={text}
            sendErrors={copy.messages.errors}
            onSaved={reloadProfile}
          />
          <LanguageCard current={profile.profile.preferred_language} text={text} onSaved={reloadProfile} />
        </>
      )}
      <SecurityCard email={user?.email ?? null} methods={signInMethods(user)} locale={locale} text={text} onSignOut={signOut} />
    </div>
  );
}
