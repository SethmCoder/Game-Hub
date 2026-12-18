"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { useAuth } from "@/components/providers/AuthProvider";
import { GAMES_BY_SLUG, GAMES_META } from "@/games/metadata";
import type { GameSlug } from "@/lib/game-engine/types";
import { formatRelativeTime } from "@/lib/utils";
import {
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Users,
  KeyRound,
  ArrowRight,
  Loader2,
  AlertCircle,
  Play,
  Sparkles,
} from "lucide-react";

interface PublicRoomItem {
  id: string;
  code: string;
  game_slug: GameSlug;
  visibility: "private" | "public";
  status: string;
  max_players: number;
  playerCount: number;
  hostName?: string;
  created_at: string;
  last_activity_at: string;
}

const MULTIPLAYER_GAMES = GAMES_META.filter(
  (g) => g.modes.includes("private") || g.modes.includes("public")
);

function LobbyContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, supabaseEnabled } = useAuth();

  const [rooms, setRooms] = useState<PublicRoomItem[]>([]);
  const [activeRooms, setActiveRooms] = useState<PublicRoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterGame, setFilterGame] = useState<string>("all");
  const [joinCode, setJoinCode] = useState(params.get("code") || "");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [createGame, setCreateGame] = useState<GameSlug>("poker");
  const [createVis, setCreateVis] = useState<"private" | "public">("private");
  const [createMax, setCreateMax] = useState<number>(4);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchRooms = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ mine: "1" });
      if (filterGame !== "all") q.set("gameSlug", filterGame);
      const res = await fetch(`/api/rooms?${q.toString()}`);
      const data = await res.json();
      setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      setActiveRooms(Array.isArray(data.activeRooms) ? data.activeRooms : []);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, [filterGame]);

  useEffect(() => {
    if (!supabaseEnabled) {
      setLoading(false);
      return;
    }
    fetchRooms();
    const id = setInterval(fetchRooms, 10000);
    return () => clearInterval(id);
  }, [supabaseEnabled, fetchRooms]);

  function handleSelectCreateGame(slug: GameSlug) {
    setCreateGame(slug);
    const meta = GAMES_BY_SLUG[slug];
    setCreateMax(Math.max(meta.minPlayers, Math.min(meta.maxPlayers, meta.defaultPlayers)));
  }

  async function handleJoin(payload: { code?: string; roomId?: string }) {
    if (!user) {
      router.push(`/auth/login?next=/lobby${payload.code ? `?code=${payload.code}` : ""}`);
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error || "Could not join room.");
      } else {
        router.push(`/play/room/${data.roomId}`);
      }
    } catch {
      setJoinError("Network error joining room.");
    } finally {
      setJoining(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push("/auth/login?next=/lobby");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameSlug: createGame,
          visibility: createVis,
          maxPlayers: createMax,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || "Could not create room.");
      } else {
        router.push(`/play/room/${data.roomId}`);
      }
    } catch {
      setCreateError("Network error creating room.");
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickMatch(slug: GameSlug) {
    if (!user) {
      router.push("/auth/login?next=/lobby");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const meta = GAMES_BY_SLUG[slug];
      const res = await fetch("/api/rooms/matchmake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameSlug: slug, maxPlayers: meta.defaultPlayers }),
      });
      const data = await res.json();
      if (!res.ok) setCreateError(data.error || "Matchmaking failed.");
      else router.push(`/play/room/${data.roomId}`);
    } catch {
      setCreateError("Network error during matchmaking.");
    } finally {
      setCreating(false);
    }
  }

  const selectedMeta = GAMES_BY_SLUG[createGame];
  const seatChoices = Array.from(
    { length: selectedMeta.maxPlayers - Math.max(2, selectedMeta.minPlayers) + 1 },
    (_, i) => Math.max(2, selectedMeta.minPlayers) + i
  );

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
            Online Multiplayer
          </span>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#f5f0e6] mt-1">
            Game Room Lobby
          </h1>
          <p className="text-[#a9a295] mt-1.5 max-w-2xl">
            Host a private table with an invite code, join open public seats, or reconnect to an
            active match. All moves are validated server-side.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (joinCode.trim().length >= 4) handleJoin({ code: joinCode.trim().toUpperCase() });
          }}
          className="flex gap-2 w-full md:w-auto"
        >
          <div className="relative flex-1 md:w-52">
            <KeyRound className="w-4 h-4 text-[#8d867b] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              placeholder="Room code"
              maxLength={8}
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#15171d] border border-white/14 text-sm font-mono tracking-widest text-[#f5f0e6] placeholder:font-sans placeholder:tracking-normal focus:outline-none focus:border-[#d9ab4e]"
            />
          </div>
          <Button type="submit" disabled={!supabaseEnabled || joinCode.trim().length < 4 || joining}>
            Join
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>
      </div>

      {joinError && (
        <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-400/30 text-sm text-rose-200">
          {joinError}
        </div>
      )}

      {!supabaseEnabled && (
        <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-400/30 flex gap-3.5 items-start">
          <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-100/90 space-y-1">
            <p className="font-semibold">Supabase is not configured yet</p>
            <p className="text-xs text-amber-100/75 leading-relaxed">
              Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
              <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> to{" "}
              <code className="font-mono">.env.local</code> and run{" "}
              <code className="font-mono">supabase/migrations/0001_init.sql</code> to enable live
              online rooms. Single-player vs AI and local pass-and-play work right now in{" "}
              <Link href="/games" className="underline text-[#f2cc7a]">
                the Games Library
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Active rooms to reconnect */}
      {activeRooms.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
            Your Active Tables
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {activeRooms.map((r) => {
              const meta = GAMES_BY_SLUG[r.game_slug];
              if (!meta) return null;
              return (
                <Link
                  key={r.id}
                  href={`/play/room/${r.id}`}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-[#161922] border border-[#d9ab4e]/35 hover:border-[#d9ab4e] transition-colors"
                >
                  <GameArtwork slug={meta.slug} compact className="w-16 h-16 rounded-xl shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-[#f5f0e6] truncate">{meta.name}</div>
                    <div className="text-xs text-[#a59e92] font-mono">
                      {r.code} &bull; {r.status}
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-[#d9ab4e] text-[#14110b] text-xs font-semibold inline-flex items-center gap-1">
                    <Play className="w-3 h-3 fill-current" />
                    Return
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Create / Quick Match Panel */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#d9ab4e]" />
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">Host a Room</h2>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
              Game
            </label>
            <select
              value={createGame}
              onChange={(e) => handleSelectCreateGame(e.target.value as GameSlug)}
              className="w-full h-10 px-3 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
            >
              {MULTIPLAYER_GAMES.map((g) => (
                <option key={g.slug} value={g.slug} className="bg-[#15171d]">
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
              Visibility
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCreateVis("private")}
                className={`flex items-center justify-center gap-1.5 h-10 rounded-xl text-xs font-semibold border cursor-pointer ${
                  createVis === "private"
                    ? "bg-[#d9ab4e]/18 border-[#d9ab4e] text-[#f5f0e6]"
                    : "bg-black/25 border-white/10 text-[#a9a295]"
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Private
              </button>
              <button
                type="button"
                onClick={() => setCreateVis("public")}
                className={`flex items-center justify-center gap-1.5 h-10 rounded-xl text-xs font-semibold border cursor-pointer ${
                  createVis === "public"
                    ? "bg-[#d9ab4e]/18 border-[#d9ab4e] text-[#f5f0e6]"
                    : "bg-black/25 border-white/10 text-[#a9a295]"
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Public
              </button>
            </div>
          </div>

          {seatChoices.length > 1 && (
            <div>
              <label className="block text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-1.5">
                Max Seats
              </label>
              <div className="flex gap-1.5">
                {seatChoices.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCreateMax(n)}
                    className={`flex-1 h-9 rounded-lg text-sm font-mono font-semibold border cursor-pointer ${
                      createMax === n
                        ? "bg-[#d9ab4e] text-[#14110b] border-[#d9ab4e]"
                        : "bg-black/25 border-white/10 text-[#b8b1a5]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}

          {createError && <p className="text-xs text-rose-300">{createError}</p>}

          <div className="space-y-2 pt-1">
            <Button type="submit" size="lg" className="w-full" disabled={!supabaseEnabled || creating}>
              {creating && <Loader2 className="w-4 h-4 animate-spin" />}
              {user ? `Create ${createVis === "private" ? "Private" : "Public"} Room` : "Sign in to Host"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              disabled={!supabaseEnabled || creating}
              onClick={() => handleQuickMatch(createGame)}
            >
              <Sparkles className="w-4 h-4 text-[#d9ab4e]" />
              Quick Matchmake ({selectedMeta.shortName})
            </Button>
          </div>
        </form>

        {/* Public Rooms Browser */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Open Public Tables
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={filterGame}
                onChange={(e) => setFilterGame(e.target.value)}
                className="h-9 px-3 rounded-xl bg-[#15171d] border border-white/12 text-xs text-[#f5f0e6] focus:outline-none"
              >
                <option value="all" className="bg-[#15171d]">All Games</option>
                {MULTIPLAYER_GAMES.map((g) => (
                  <option key={g.slug} value={g.slug} className="bg-[#15171d]">
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                onClick={fetchRooms}
                disabled={loading || !supabaseEnabled}
                className="p-2 rounded-xl bg-[#15171d] border border-white/12 text-[#c8c1b4] hover:text-white cursor-pointer"
                title="Refresh rooms"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-[#15171d] border border-white/10 p-12 flex items-center justify-center gap-2 text-sm text-[#a9a295]">
              <Loader2 className="w-4 h-4 animate-spin text-[#d9ab4e]" />
              Checking open tables...
            </div>
          ) : rooms.length === 0 ? (
            <div className="rounded-2xl bg-[#15171d] border border-white/10 p-12 text-center space-y-2">
              <Globe className="w-8 h-8 text-white/25 mx-auto" />
              <p className="text-sm font-medium text-[#d2cbc0]">No public tables waiting right now</p>
              <p className="text-xs text-[#8d867b]">
                Open a public room on the left or start a quick match to invite players.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {rooms.map((r) => {
                const meta = GAMES_BY_SLUG[r.game_slug];
                if (!meta) return null;
                return (
                  <div
                    key={r.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-2xl bg-[#15171d] border border-white/10 hover:border-white/22 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <GameArtwork slug={meta.slug} compact className="w-16 h-16 rounded-xl shrink-0" />
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold text-[#f5f0e6] truncate">
                          {meta.name}
                        </h3>
                        <p className="text-xs text-[#a59e92]">
                          Hosted by <span className="text-[#e5dfd4]">{r.hostName}</span> &bull;{" "}
                          {formatRelativeTime(r.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/8 text-xs font-mono text-[#f5f0e6]">
                        <Users className="w-3.5 h-3.5 text-[#d9ab4e]" />
                        {r.playerCount} / {r.max_players}
                      </span>
                      <Button
                        size="sm"
                        disabled={joining}
                        onClick={() => handleJoin({ roomId: r.id })}
                      >
                        Take Seat
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default function LobbyPage() {
  return (
    <>
      <Navbar />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center text-sm text-[#a9a295]">
            Loading lobby...
          </div>
        }
      >
        <LobbyContent />
      </Suspense>
      <Footer />
    </>
  );
}
