"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useSearchParams } from "next/navigation";
import { Mail, Lock } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { OAuthButtons } from "@/components/auth/OAuthButtons";
import { loginDestination } from "@/lib/auth/login-destination";
import { ForgotPasswordModal } from "@/components/auth/ForgotPasswordModal";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary to keep this route prerenderable.
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const params = useParams();
  const locale = params.locale as string;
  const { signIn } = useAuth();
  // ?reset=success is set by the reset-password page after a successful update.
  const searchParams = useSearchParams();
  const resetDone = searchParams.get("reset") === "success";
  // ?error= is set by /api/auth/callback when an emailed link could not be used.
  const linkFailed = searchParams.has("error");
  const [showForgot, setShowForgot] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error: err } = await signIn(email, password);
    if (err) {
      setError(err);
      setLoading(false);
      return;
    }

    // Fetch role to determine redirect destination
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;

    if (!userId) {
      setError('Sign in failed. Please try again.');
      setLoading(false);
      return;
    }

    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (profileErr || !profile) {
      // Profile missing or unreadable — sign out and show a clear error
      await supabase.auth.signOut();
      setError('Could not load your account profile. Please contact support.');
      setLoading(false);
      return;
    }

    const role = profile.role;

    if (role === 'staff') {
      await supabase.auth.signOut();
      setError('Staff members sign in via the internal app, not this website.');
      setLoading(false);
      return;
    }

    // Force full page reload to ensure middleware sees the new cookie and clears Next.js cache
    window.location.href = loginDestination(role, locale, searchParams.get("next"));
  }

  return (
    <div className="w-full max-w-md">
      <div className="bg-white rounded-2xl shadow-xl p-8 sm:p-10">
        {/* Logo */}
        <div className="flex justify-center mb-6">
          <Image
            src="/images/logo-official.png"
            alt="Manna One Solution"
            width={120}
            height={120}
            className="h-20 w-auto"
            priority
          />
        </div>

        {/* Title */}
        <h1 className="text-2xl font-bold text-charcoal text-center mb-1">
          Welcome to Manna One Solution
        </h1>
        <p className="text-muted-foreground text-center text-sm mb-8">
          Sign in to continue
        </p>

        {/* Password just reset */}
        {resetDone && !error && (
          <div role="status" className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-sm text-emerald-700">
            Your password has been updated. Please sign in with your new password.
          </div>
        )}

        {/* Emailed link failed */}
        {linkFailed && !error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
            This link is invalid or has expired. Please request a new one.
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* OAuth providers */}
        <div className="mb-6">
          <OAuthButtons />
        </div>

        {/* Divider */}
        <div className="flex items-center gap-3 mb-6">
          <div className="h-px bg-border flex-1" />
          <span className="text-xs text-muted-foreground font-medium uppercase">
            or sign in with email
          </span>
          <div className="h-px bg-border flex-1" />
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-semibold text-charcoal mb-2 text-center">
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                className="w-full h-11 rounded-lg border border-border bg-[#f9fafb] pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-charcoal mb-2 text-center">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full h-11 rounded-lg border border-border bg-[#f9fafb] pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#1e293b] hover:bg-[#0f172a] text-white font-semibold text-sm transition-colors disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Signing in...
              </span>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        {/* Bottom Links */}
        <div className="mt-6 flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={() => setShowForgot(true)}
            className="text-primary font-medium hover:underline"
          >
            Forgot password?
          </button>
          <span className="text-muted-foreground">
            Need an account?{" "}
            <Link
              href={`/${locale}/signup`}
              className="text-charcoal font-bold hover:underline"
            >
              Sign up
            </Link>
          </span>
        </div>
      </div>

      <ForgotPasswordModal open={showForgot} onOpenChange={setShowForgot} locale={locale} />
    </div>
  );
}
