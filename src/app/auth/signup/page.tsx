"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { getSiteUrl, isSupabaseConfigured } from "@/lib/supabase/config";
import { Loader2, CheckCircle2 } from "lucide-react";

export default function SignupPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedMsg, setConfirmedMsg] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase) return;
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (cleanUser.length < 3) {
      setError("Username must be at least 3 letters, numbers, or underscores.");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${getSiteUrl()}/auth/callback`,
        data: {
          username: cleanUser,
          display_name: displayName.trim() || cleanUser,
        },
      },
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    if (data.session) {
      router.push("/");
      router.refresh();
    } else {
      setConfirmedMsg(true);
    }
  }

  return (
    <>
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 shadow-2xl space-y-5">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#f5f0e6]">Create account</h1>
            <p className="text-sm text-[#a59e92] mt-1">
              Claim your handle for private rooms, matchmaking, and persistent stats.
            </p>
          </div>

          {confirmedMsg ? (
            <div className="p-5 rounded-2xl bg-emerald-500/12 border border-emerald-400/30 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <p className="text-sm font-medium text-[#f5f0e6]">Check your inbox</p>
              <p className="text-xs text-[#b8b1a5]">
                We sent a confirmation link to <strong>{email}</strong>. Click it to activate your
                account and return to the parlor.
              </p>
              <Link href="/auth/login" className="inline-block text-xs text-[#d9ab4e] hover:underline mt-2">
                Back to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                  Username
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={20}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={!configured}
                  placeholder="cardshark_42"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                  Display Name
                </label>
                <input
                  maxLength={28}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={!configured}
                  placeholder="Shown at the table"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!configured}
                  className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={!configured}
                  placeholder="At least 6 characters"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                />
              </div>
              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/12 border border-rose-400/25 rounded-xl p-3">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={!configured || busy}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Create account
              </Button>
            </form>
          )}

          <div className="text-xs text-[#9d968a] pt-2 border-t border-white/8 text-center">
            Already have an account?{" "}
            <Link href="/auth/login" className="text-[#d9ab4e] hover:underline font-medium">
              Sign in
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
