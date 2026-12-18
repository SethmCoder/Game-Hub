"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { getSiteUrl, isSupabaseConfigured } from "@/lib/supabase/config";
import { Loader2, CheckCircle2 } from "lucide-react";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${getSiteUrl()}/auth/callback?next=/auth/reset-password`,
    });
    setBusy(false);
    if (err) setError(err.message);
    else setSent(true);
  }

  return (
    <>
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 shadow-2xl space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#f5f0e6]">Reset password</h1>
            <p className="text-sm text-[#a59e92] mt-1">
              Enter your email and we&apos;ll send you a recovery link.
            </p>
          </div>
          {sent ? (
            <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-400/30 text-center space-y-2">
              <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
              <p className="text-sm text-[#f5f0e6]">Recovery email sent to {email}.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!configured}
                placeholder="you@example.com"
                className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
              />
              {error && <p className="text-xs text-rose-300">{error}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={!configured || busy}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Send recovery link
              </Button>
            </form>
          )}
          <div className="text-xs text-center text-[#9d968a]">
            <Link href="/auth/login" className="text-[#d9ab4e] hover:underline">
              Back to sign in
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
