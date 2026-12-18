"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteSavedGame,
  loadRecentSlugs,
  loadSavedGames,
  type SavedLocalGame,
} from "@/lib/game-engine/storage";
import { GAMES_BY_SLUG } from "@/games/metadata";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { GameCard } from "@/components/ui/GameCard";
import { Button } from "@/components/ui/Button";
import { formatRelativeTime } from "@/lib/utils";
import type { GameSlug } from "@/lib/game-engine/types";
import { Play, Trash2, ArrowRight, KeyRound } from "lucide-react";

export function QuickJoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          router.push(`/auth/login?next=/lobby?code=${encodeURIComponent(cleaned)}`);
          return;
        }
        setError(data.error || "Could not join room.");
      } else {
        router.push(`/play/room/${data.roomId}`);
      }
    } catch {
      setError("Network error joining room.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleJoin} className="w-full max-w-md">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <KeyRound className="w-4 h-4 text-[#8d867b] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            maxLength={8}
            placeholder="Enter room code..."
            className="w-full h-11 pl-10 pr-3 rounded-xl bg-black/45 border border-white/15 text-sm font-mono tracking-widest text-[#f5f0e6] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#7d776d] focus:outline-none focus:border-[#d9ab4e]"
          />
        </div>
        <Button type="submit" disabled={code.trim().length < 4 || busy} className="h-11 px-5">
          Join
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
      {error && <p className="text-xs text-rose-400 mt-1.5">{error}</p>}
    </form>
  );
}

export function HomeDynamicSections() {
  const [saves, setSaves] = useState<SavedLocalGame[]>([]);
  const [recent, setRecent] = useState<GameSlug[]>([]);

  useEffect(() => {
    setSaves(loadSavedGames());
    setRecent(loadRecentSlugs());
  }, []);

  function removeSave(id: string) {
    deleteSavedGame(id);
    setSaves((prev) => prev.filter((s) => s.id !== id));
  }

  return (
    <>
      {saves.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12">
          <div className="flex items-end justify-between mb-5">
            <div>
              <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
                Pick Up Where You Left Off
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#f5f0e6] mt-1">
                Continue Playing
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {saves.slice(0, 6).map((save) => {
              const meta = GAMES_BY_SLUG[save.slug];
              if (!meta) return null;
              return (
                <div
                  key={save.id}
                  className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#15171d] border border-white/10 hover:border-[#d9ab4e]/40 transition-colors"
                >
                  <GameArtwork
                    slug={save.slug}
                    compact
                    className="w-20 h-20 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-semibold text-[#f5f0e6] truncate">
                      {meta.name}
                    </h3>
                    <p className="text-xs text-[#a59e92] truncate mt-0.5">
                      {save.mode === "single" ? `vs AI (${save.difficulty})` : "Local Pass & Play"} &bull;{" "}
                      {formatRelativeTime(save.updatedAt)}
                    </p>
                    <p className="text-[11px] text-amber-200/80 truncate mt-0.5">
                      {save.statusText}
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <Link
                        href={`/play/local/${save.slug}?resume=${encodeURIComponent(save.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d9ab4e] text-[#14110b] text-xs font-semibold hover:bg-[#e6bc67]"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        Resume
                      </Link>
                      <button
                        onClick={() => removeSave(save.id)}
                        className="p-1.5 rounded-lg text-[#8d867b] hover:text-rose-400 hover:bg-white/6 cursor-pointer"
                        title="Discard saved game"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14">
          <div className="flex items-end justify-between mb-5">
            <div>
              <span className="text-xs uppercase tracking-[0.18em] text-[#a9a295] font-semibold">
                Your Table Rotation
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#f5f0e6] mt-1">
                Recently Played
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recent.slice(0, 4).map((slug) => {
              const meta = GAMES_BY_SLUG[slug];
              return meta ? <GameCard key={slug} game={meta} /> : null;
            })}
          </div>
        </section>
      )}
    </>
  );
}
