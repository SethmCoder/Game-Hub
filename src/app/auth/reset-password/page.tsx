"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { Loader2 } from "lucide-react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(err.message);
    else {
      router.push("/profile");
      router.refresh();
    }
  }

  return (
    <>
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 shadow-2xl space-y-5">
          <h1 className="font-display text-2xl font-semibold text-[#f5f0e6]">Set new password</h1>
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
            />
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Update password
            </Button>
          </form>
        </div>
      </main>
    </>
  );
}
