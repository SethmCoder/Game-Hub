"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { loadLocalHistory, type LocalGameRecord } from "@/lib/game-engine/storage";
import { GAMES_BY_SLUG } from "@/games/metadata";
import type { GameSlug } from "@/lib/game-engine/types";
import { AVATAR_COLORS, formatDuration, formatRelativeTime } from "@/lib/utils";
import { Trophy, Gamepad2, Percent, Upload, Check, Loader2 } from "lucide-react";

interface StatRow {
  game_slug: GameSlug;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
}

interface HistoryRow {
  id: string;
  game_slug: GameSlug;
  mode: string;
  winner_ids: string[];
  is_draw: boolean;
  summary: string;
  duration_seconds: number;
  finished_at: string;
}

export default function ProfilePage() {
  const { user, profile, supabaseEnabled, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [localHistory, setLocalHistory] = useState<LocalGameRecord[]>([]);

  useEffect(() => {
    setLocalHistory(loadLocalHistory());
  }, []);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name);
    setAvatarColor(profile.avatar_color);
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;

    supabase
      .from("player_stats")
      .select("game_slug, games_played, wins, losses, draws")
      .eq("user_id", user.id)
      .then(({ data }) => {
        if (data) setStats(data as StatRow[]);
      });

    supabase
      .from("game_history")
      .select("id, game_slug, mode, winner_ids, is_draw, summary, duration_seconds, finished_at")
      .contains("participant_ids", [user.id])
      .order("finished_at", { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (data) setHistory(data as HistoryRow[]);
      });
  }, [user]);

  const effectiveStats = useMemo<StatRow[]>(() => {
    if (user && stats.length > 0) return stats;
    const map = new Map<GameSlug, StatRow>();
    for (const r of localHistory) {
      const cur = map.get(r.slug) ?? {
        game_slug: r.slug,
        games_played: 0,
        wins: 0,
        losses: 0,
        draws: 0,
      };
      cur.games_played += 1;
      if (r.outcome === "win") cur.wins += 1;
      else if (r.outcome === "loss") cur.losses += 1;
      else cur.draws += 1;
      map.set(r.slug, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.games_played - a.games_played);
  }, [user, stats, localHistory]);

  const totals = useMemo(() => {
    const played = effectiveStats.reduce((s, r) => s + r.games_played, 0);
    const wins = effectiveStats.reduce((s, r) => s + r.wins, 0);
    const losses = effectiveStats.reduce((s, r) => s + r.losses, 0);
    const draws = effectiveStats.reduce((s, r) => s + r.draws, 0);
    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
    return { played, wins, losses, draws, winRate };
  }, [effectiveStats]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    setSaving(true);
    await supabase
      .from("profiles")
      .update({
        display_name: displayName.trim() || profile?.username || "Player",
        avatar_color: avatarColor,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    await refreshProfile();
    setSaving(false);
    setSavedOk(true);
    setTimeout(() => setSavedOk(false), 1800);
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    const supabase = createClient();
    if (!supabase) return;
    setUploading(true);
    const ext = file.name.split(".").pop() || "png";
    const path = `${user.id}/avatar-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true });
    if (!upErr) {
      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      await supabase
        .from("profiles")
        .update({ avatar_url: pub.publicUrl, updated_at: new Date().toISOString() })
        .eq("id", user.id);
      await refreshProfile();
    }
    setUploading(false);
  }

  const displayHistory = user
    ? history.map((h) => ({
        id: h.id,
        slug: h.game_slug,
        mode: h.mode,
        outcome: (h.is_draw
          ? "draw"
          : h.winner_ids.includes(user.id)
            ? "win"
            : "loss") as "win" | "loss" | "draw",
        summary: h.summary,
        durationSeconds: h.duration_seconds,
        finishedAt: h.finished_at,
      }))
    : localHistory;

  return (
    <>
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
        <div>
          <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
            {user ? "Player Profile" : "Guest Ledger"}
          </span>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#f5f0e6] mt-1">
            {user && profile ? profile.display_name : "Your Local Statistics"}
          </h1>
          {user && profile && (
            <p className="text-sm font-mono text-[#8d867b] mt-0.5">@{profile.username}</p>
          )}
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-[#15171d] border border-white/10 p-5">
            <Gamepad2 className="w-4 h-4 text-[#d9ab4e] mb-2" />
            <div className="text-xs uppercase tracking-wider text-[#8d867b]">Games Played</div>
            <div className="font-display text-3xl font-semibold mt-0.5">{totals.played}</div>
          </div>
          <div className="rounded-2xl bg-[#15171d] border border-white/10 p-5">
            <Trophy className="w-4 h-4 text-emerald-400 mb-2" />
            <div className="text-xs uppercase tracking-wider text-[#8d867b]">Wins</div>
            <div className="font-display text-3xl font-semibold mt-0.5 text-emerald-300">
              {totals.wins}
            </div>
          </div>
          <div className="rounded-2xl bg-[#15171d] border border-white/10 p-5">
            <div className="w-4 h-4 mb-2 text-rose-400 font-bold text-xs">L/D</div>
            <div className="text-xs uppercase tracking-wider text-[#8d867b]">Losses / Draws</div>
            <div className="font-display text-3xl font-semibold mt-0.5">
              {totals.losses} / {totals.draws}
            </div>
          </div>
          <div className="rounded-2xl bg-[#15171d] border border-white/10 p-5">
            <Percent className="w-4 h-4 text-sky-400 mb-2" />
            <div className="text-xs uppercase tracking-wider text-[#8d867b]">Win Rate</div>
            <div className="font-display text-3xl font-semibold mt-0.5">{totals.winRate}%</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Edit Profile / Guest Prompt */}
          <div className="lg:col-span-4 rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-5">
            {user && profile ? (
              <>
                <h2 className="font-display text-xl font-semibold">Edit Profile</h2>
                <div className="flex items-center gap-4">
                  <Avatar
                    name={displayName || profile.display_name}
                    src={profile.avatar_url}
                    color={avatarColor}
                    size="xl"
                    ring
                  />
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-medium cursor-pointer">
                    {uploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Upload Avatar
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarUpload}
                      disabled={uploading}
                    />
                  </label>
                </div>

                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                      Display Name
                    </label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={28}
                      className="w-full h-10 px-3.5 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-2">
                      Badge Color
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatarColor(c)}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                            avatarColor === c ? "border-white scale-110" : "border-transparent"
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={saving}>
                    {savedOk ? (
                      <>
                        <Check className="w-4 h-4" /> Saved
                      </>
                    ) : saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Save Changes"
                    )}
                  </Button>
                </form>
              </>
            ) : (
              <div className="space-y-3 text-center py-4">
                <Avatar name="Guest" color="#334155" size="xl" className="mx-auto" />
                <h2 className="font-display text-xl font-semibold">Playing as Guest</h2>
                <p className="text-xs text-[#a59e92] leading-relaxed">
                  Stats shown here are stored locally in this browser.{" "}
                  {supabaseEnabled
                    ? "Sign in or create an account to sync across devices and play online."
                    : "Configure Supabase to enable cloud accounts and online multiplayer."}
                </p>
                {supabaseEnabled && (
                  <div className="flex gap-2 pt-2">
                    <Link
                      href="/auth/login"
                      className="flex-1 py-2.5 rounded-xl bg-white/10 text-sm font-medium text-center"
                    >
                      Sign in
                    </Link>
                    <Link
                      href="/auth/signup"
                      className="flex-1 py-2.5 rounded-xl bg-[#d9ab4e] text-[#14110b] text-sm font-semibold text-center"
                    >
                      Sign up
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Per-game Breakdown & History */}
          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold">By Game</h2>
              {effectiveStats.length === 0 ? (
                <p className="text-sm text-[#8d867b] py-4">
                  Finish a game to start building your win/loss record.
                </p>
              ) : (
                <div className="divide-y divide-white/8">
                  {effectiveStats.map((s) => {
                    const meta = GAMES_BY_SLUG[s.game_slug];
                    if (!meta) return null;
                    const rate = s.games_played > 0 ? Math.round((s.wins / s.games_played) * 100) : 0;
                    return (
                      <div key={s.game_slug} className="py-3 flex items-center justify-between gap-4">
                        <Link
                          href={`/games/${meta.slug}`}
                          className="font-medium text-sm text-[#f5f0e6] hover:text-[#d9ab4e]"
                        >
                          {meta.name}
                        </Link>
                        <div className="flex items-center gap-4 text-xs font-mono">
                          <span className="text-emerald-300">{s.wins}W</span>
                          <span className="text-rose-300">{s.losses}L</span>
                          <span className="text-[#a59e92]">{s.draws}D</span>
                          <span className="w-10 text-right text-[#f5f0e6] font-semibold">
                            {rate}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold">Recent Matches</h2>
              {displayHistory.length === 0 ? (
                <p className="text-sm text-[#8d867b] py-4">No completed matches yet.</p>
              ) : (
                <div className="divide-y divide-white/8">
                  {displayHistory.map((h) => {
                    const meta = GAMES_BY_SLUG[h.slug];
                    if (!meta) return null;
                    return (
                      <div key={h.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-semibold ${
                                h.outcome === "win"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : h.outcome === "loss"
                                    ? "bg-rose-500/20 text-rose-300"
                                    : "bg-white/10 text-[#c8c1b4]"
                              }`}
                            >
                              {h.outcome}
                            </span>
                            <span className="text-sm font-semibold text-[#f5f0e6]">
                              {meta.name}
                            </span>
                            <span className="text-xs text-[#7d776d] capitalize">{h.mode}</span>
                          </div>
                          <p className="text-xs text-[#a59e92] mt-1 truncate">{h.summary}</p>
                        </div>
                        <div className="text-right text-[11px] font-mono text-[#8d867b] shrink-0">
                          <div>{formatDuration(h.durationSeconds)}</div>
                          <div>{formatRelativeTime(h.finishedAt)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
