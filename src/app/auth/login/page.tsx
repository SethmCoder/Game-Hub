"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { Loader2, AlertCircle } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = params.get("next") || "/";
  const configured = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) {
      setError(err.message);
    } else {
      router.push(nextPath);
      router.refresh();
    }
  }

  return (
    <div className="max-w-md w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 shadow-2xl space-y-5">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#f5f0e6]">Welcome back</h1>
        <p className="text-sm text-[#a59e92] mt-1">
          Sign in to join online tables, manage friends, and sync your stats.
        </p>
      </div>

      {!configured && (
        <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-xs text-amber-200 flex gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            Supabase credentials are not configured yet. You can play all 12 games right now in
            single-player and local pass-and-play mode as a guest, or add{" "}
            <code className="font-mono">.env.local</code> values per <code className="font-mono">README.md</code>.
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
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
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold">
              Password
            </label>
            <Link href="/auth/forgot-password" className="text-xs text-[#d9ab4e] hover:underline">
              Forgot password?
            </Link>
          </div>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!configured}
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
          Sign in
        </Button>
      </form>

      <div className="flex items-center justify-between text-xs text-[#9d968a] pt-2 border-t border-white/8">
        <span>
          New here?{" "}
          <Link href="/auth/signup" className="text-[#d9ab4e] hover:underline font-medium">
            Create an account
          </Link>
        </span>
        <Link href="/games" className="hover:text-[#f5f0e6]">
          Continue as guest &rarr;
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <Suspense fallback={<div className="text-sm text-[#a9a295]">Loading...</div>}>
          <LoginForm />
        </Suspense>
      </main>
    </>
  );
}
