"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import type { AIDifficulty, GameMeta, GameMode } from "@/lib/game-engine/types";
import { getDefaultConfig } from "@/games/metadata";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { TutorialButton } from "@/components/games/TutorialButton";
import { cn } from "@/lib/utils";
import { Bot, Users, Lock, Globe, Play, Loader2 } from "lucide-react";

const MODE_INFO: Record<
  GameMode,
  { label: string; desc: string; icon: React.ComponentType<{ className?: string }> }
> = {
  single: { label: "Single Player", desc: "Play vs local AI opponents", icon: Bot },
  local: { label: "Local", desc: "Pass & play on one device", icon: Users },
  private: { label: "Private Room", desc: "Invite friends with a code", icon: Lock },
  public: { label: "Public Match", desc: "Quick matchmaking online", icon: Globe },
};

export function GameLauncher({ game }: { game: GameMeta }) {
  const router = useRouter();
  const { user, supabaseEnabled } = useAuth();
  const [mode, setMode] = useState<GameMode>(game.modes[0]);
  const [playerCount, setPlayerCount] = useState<number>(game.defaultPlayers);
  const [difficulty, setDifficulty] = useState<AIDifficulty>("medium");
  const [config, setConfig] = useState<Record<string, unknown>>(() =>
    getDefaultConfig(game)
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOnline = mode === "private" || mode === "public";
  const countOptions = Array.from(
    { length: game.maxPlayers - game.minPlayers + 1 },
    (_, i) => game.minPlayers + i
  ).filter((n) => (mode === "local" || mode === "private" || mode === "public" ? n >= 2 || game.maxPlayers === 1 : true));

  const effectiveCount = countOptions.includes(playerCount)
    ? playerCount
    : countOptions[0] ?? game.defaultPlayers;

  async function handleStart() {
    setError(null);
    if (!isOnline) {
      const params = new URLSearchParams({
        mode,
        players: String(effectiveCount),
        difficulty,
        config: JSON.stringify(config),
      });
      router.push(`/play/local/${game.slug}?${params.toString()}`);
      return;
    }

    if (!supabaseEnabled) {
      setError("Online multiplayer requires Supabase environment variables. See README.md for setup.");
      return;
    }
    if (!user) {
      router.push(`/auth/login?next=/games/${game.slug}`);
      return;
    }

    setBusy(true);
    try {
      const endpoint = mode === "public" ? "/api/rooms/matchmake" : "/api/rooms";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameSlug: game.slug,
          visibility: mode,
          maxPlayers: effectiveCount,
          config,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to open room.");
      } else {
        router.push(`/play/room/${data.roomId}`);
      }
    } catch {
      setError("Network error while creating room.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-3xl bg-[#15171d] border border-white/12 p-6 shadow-2xl space-y-5">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">Start a Table</h2>
        <p className="text-xs text-[#9d968a] mt-0.5">Configure your mode and house rules.</p>
      </div>

      {/* Mode Selection */}
      <div className="grid grid-cols-2 gap-2">
        {game.modes.map((m) => {
          const info = MODE_INFO[m];
          const Icon = info.icon;
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "text-left p-3 rounded-xl border transition-all cursor-pointer",
                active
                  ? "bg-[#d9ab4e]/15 border-[#d9ab4e] text-[#f5f0e6]"
                  : "bg-black/25 border-white/10 text-[#b8b1a5] hover:border-white/25"
              )}
            >
              <Icon className={cn("w-4 h-4 mb-1.5", active ? "text-[#d9ab4e]" : "text-white/55")} />
              <div className="text-xs sm:text-sm font-semibold leading-tight">{info.label}</div>
              <div className="text-[11px] text-[#8d867b] mt-0.5 leading-snug">{info.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Player Count */}
      {countOptions.length > 1 && (
        <div>
          <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-2">
            {mode === "single"
              ? game.slug === "blackjack"
                ? "Total Table Seats"
                : "Total Players (You + AI)"
              : mode === "local"
                ? "Players"
                : "Max Seats"}
          </label>
          <div className="flex gap-1.5">
            {countOptions.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPlayerCount(n)}
                className={cn(
                  "flex-1 h-10 rounded-xl text-sm font-mono font-semibold border transition-colors cursor-pointer",
                  effectiveCount === n
                    ? "bg-[#d9ab4e] text-[#14110b] border-[#d9ab4e]"
                    : "bg-black/30 text-[#c8c1b4] border-white/10 hover:border-white/25"
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AI Difficulty */}
      {mode === "single" && game.maxPlayers > 1 && (
        <div>
          <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-2">
            AI Difficulty
          </label>
          <div className="grid grid-cols-3 gap-1.5 bg-black/30 p-1 rounded-xl border border-white/10">
            {(["easy", "medium", "hard"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                className={cn(
                  "py-2 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer",
                  difficulty === d
                    ? "bg-[#d9ab4e] text-[#14110b]"
                    : "text-[#b8b1a5] hover:text-white"
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Game-Specific Config Options */}
      {game.configOptions && game.configOptions.length > 0 && (
        <div className="space-y-3 pt-1 border-t border-white/8">
          {game.configOptions.map((opt) => (
            <div key={opt.key}>
              <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                {opt.label}
              </label>
              {opt.type === "select" && opt.options && (
                <select
                  value={String(config[opt.key] ?? opt.defaultValue)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = typeof opt.defaultValue === "number" ? Number(raw) : raw;
                    setConfig((prev) => ({ ...prev, [opt.key]: parsed }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                >
                  {opt.options.map((o) => (
                    <option key={String(o.value)} value={String(o.value)} className="bg-[#15171d]">
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-400/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="space-y-2">
        <Button size="lg" className="w-full" onClick={handleStart} disabled={busy}>
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4 fill-current" />
          )}
          {mode === "single"
            ? "Play Now"
            : mode === "local"
              ? "Start Local Game"
              : mode === "private"
                ? user
                  ? "Create Private Room"
                  : "Sign in to Host"
                : user
                  ? "Find Public Match"
                  : "Sign in to Matchmake"}
        </Button>
        <TutorialButton meta={game} variant="outline" size="md" className="w-full" />
      </div>
    </div>
  );
}
