"use client";

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { LOCALE_CHECK_KEY } from "@/lib/portal/profile";
import { recordAttribution } from "@/lib/n400/growth/record-attribution";
import type { User, Session } from "@supabase/supabase-js";

export type OAuthProvider = "google" | "facebook" | "apple";

export interface Profile {
  id: string;
  // Legacy field — only written by the signup trigger; new code reads
  // structured fields below with full_name as fallback.
  full_name: string | null;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  preferred_name: string | null;
  name_suffix: string | null;
  avatar_path: string | null; // relative storage path, never a full URL
  preferred_language: "en" | "vi";
  email: string | null;
  role: "admin" | "staff" | "client";
  created_at: string;
  updated_at: string | null;
  profile_source: "email" | "google" | "facebook" | "apple" | "system" | "migration" | null;
  profile_initialized_at: string | null;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  // hasSession is false when Supabase requires email confirmation first.
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null; hasSession: boolean }>;
  // next: same-site path to land on after sign-in; defaults to N400 Ready.
  signInWithOAuth: (provider: OAuthProvider, next?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error) {
        console.error("Error fetching profile:", error);
        return null;
      }
      return data as Profile;
    } catch {
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      const p = await fetchProfile(user.id);
      setProfile(p);
    }
  }, [user, fetchProfile]);

  useEffect(() => {
    let isMounted = true;

    // Use onAuthStateChange as the single source of truth.
    // It fires INITIAL_SESSION on mount, which replaces the need for getSession().
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!isMounted) return;
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        const userId = s.user.id;
        // Defer the profile fetch out of this callback. supabase-js holds
        // its auth lock while awaiting onAuthStateChange callbacks — any
        // supabase call awaited in here (which itself needs getSession →
        // the same lock) deadlocks every subsequent request in the tab,
        // e.g. storage uploads hanging forever after a token refresh.
        setTimeout(async () => {
          if (!isMounted) return;
          const p = await fetchProfile(userId);
          if (isMounted) {
            setProfile(p);
            setLoading(false);
          }
        }, 0);
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  // Email auth never passes through /api/auth/callback, so attribution is
  // recorded here, before the pages navigate away with a full reload.
  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error && data?.session) await recordAttribution(supabase, document.cookie);
    return { error: error?.message ?? null };
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (!error && data?.session) await recordAttribution(supabase, document.cookie);
    return { error: error?.message ?? null, hasSession: !!data?.session };
  };

  const signInWithOAuth = async (provider: OAuthProvider, next = '/n400ready') => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      // Let the next sign-in re-check the saved portal language (profile.ts).
      try {
        sessionStorage.removeItem(LOCALE_CHECK_KEY);
      } catch {
        // storage may be blocked
      }
      setUser(null);
      setProfile(null);
      setSession(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, session, loading, signIn, signUp, signInWithOAuth, signOut, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
