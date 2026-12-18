"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getGameMeta, isValidGameSlug } from "@/games/metadata";
import { GameBoardRenderer } from "@/games/boards";
import { GameRoomShell } from "@/components/game-room/GameRoomShell";
import { RoomChat } from "@/components/game-room/RoomChat";
import { VictoryOverlay } from "@/components/game-room/VictoryOverlay";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { Navbar } from "@/components/layout/Navbar";
import { loadRoomSettings, saveRoomSettings } from "@/lib/game-engine/storage";
import { playSoundsForEvents } from "@/lib/game-engine/eventSound";
import type {
  AIDifficulty,
  BaseGameView,
  GameAction,
  GameEvent,
  RoomSettings,
  SeatConfig,
} from "@/lib/game-engine/types";
import {
  Copy,
  Check,
  Crown,
  Bot,
  Play,
  Loader2,
  Trash2,
  UserPlus,
  LogOut,
  Lock,
  Globe,
  AlertCircle,
} from "lucide-react";

interface RoomPayload {
  room: {
    id: string;
    code: string;
    game_slug: string;
    host_id: string;
    visibility: "private" | "public";
    status: "waiting" | "playing" | "finished" | "abandoned";
    config: Record<string, unknown>;
    max_players: number;
    version: number;
  };
  players: {
    id: string;
    seat_index: number;
    user_id: string | null;
    is_ai: boolean;
    ai_difficulty: AIDifficulty | null;
    display_name: string;
    avatar_url: string | null;
    avatar_color: string;
    status: "connected" | "disconnected" | "left";
  }[];
  mySeatId: string | null;
  isHost: boolean;
  version: number;
  view: BaseGameView | null;
  legalActions: GameAction[];
  events: GameEvent[];
}

export default function MultiplayerRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();

  const [payload, setPayload] = useState<RoomPayload | null>(null);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [connStatus, setConnStatus] = useState<"connected" | "reconnecting" | "offline">("connected");
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [botDiff, setBotDiff] = useState<AIDifficulty>("medium");
  const [settings, setSettings] = useState<RoomSettings>(() => loadRoomSettings());
  const [victoryDismissed, setVictoryDismissed] = useState(false);

  const versionRef = useRef<number>(0);

  const fetchState = useCallback(
    async (since = 0) => {
      try {
        const res = await fetch(`/api/rooms/${roomId}/state?since=${since}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Unable to load room.");
          setLoading(false);
          return;
        }
        const next = data as RoomPayload;
        setPayload(next);
        setError(null);
        setLoading(false);
        setConnStatus("connected");
        if (next.version > versionRef.current && next.events.length > 0) {
          setEvents(next.events);
          playSoundsForEvents(next.events, settings);
        }
        versionRef.current = next.version;
      } catch {
        setConnStatus("reconnecting");
      }
    },
    [roomId, settings]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    fetchState(0);
  }, [authLoading, user, fetchState]);

  // Subscribe to Realtime version bumps + roster changes + presence
  useEffect(() => {
    if (!user || !roomId) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`room:${roomId}`, {
        config: { presence: { key: user.id } },
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        () => {
          fetchState(versionRef.current);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "room_players", filter: `room_id=eq.${roomId}` },
        () => {
          fetchState(versionRef.current);
        }
      )
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOnlineIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setConnStatus("connected");
          await channel.track({ userId: user.id, onlineAt: new Date().toISOString() });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnStatus("reconnecting");
        } else if (status === "CLOSED") {
          setConnStatus("offline");
        }
      });

    // Lightweight fallback poll every 6s for resilience on reconnect
    const poll = setInterval(() => {
      fetchState(versionRef.current);
    }, 6000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [user, roomId, fetchState]);

  async function handleJoinRoom() {
    setActionBusy(true);
    setError(null);
    const res = await fetch("/api/rooms/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId }),
    });
    const data = await res.json();
    setActionBusy(false);
    if (!res.ok) setError(data.error || "Could not join room.");
    else fetchState(0);
  }

  async function handleStart(fillWithAI = false) {
    setActionBusy(true);
    setError(null);
    const res = await fetch(`/api/rooms/${roomId}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fillWithAI, aiDifficulty: botDiff }),
    });
    const data = await res.json();
    setActionBusy(false);
    if (!res.ok) {
      setError(data.error || "Could not start game.");
    } else {
      setVictoryDismissed(false);
      setPayload(data as RoomPayload);
      versionRef.current = data.version;
    }
  }

  async function updateSettings(body: Record<string, unknown>) {
    await fetch(`/api/rooms/${roomId}/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    fetchState(versionRef.current);
  }

  async function handleLeave() {
    await fetch(`/api/rooms/${roomId}/leave`, { method: "POST" });
    router.push("/lobby");
  }

  async function handleMove(action: GameAction) {
    if (!payload || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/rooms/${roomId}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expectedVersion: versionRef.current }),
      });
      const data = await res.json();
      if (res.status === 409) {
        await fetchState(versionRef.current);
      } else if (!res.ok) {
        setError(data.error || "Invalid move.");
      } else {
        const next = data as RoomPayload;
        setPayload(next);
        setError(null);
        if (next.events.length > 0) {
          setEvents(next.events);
          playSoundsForEvents(next.events, settings);
        }
        versionRef.current = next.version;
      }
    } finally {
      setActionBusy(false);
    }
  }

  function copyInvite() {
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0d0e11] text-[#c8c1b4] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#d9ab4e]" />
        Connecting to room...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 text-center space-y-4">
            <h1 className="font-display text-2xl font-semibold">Sign in to join</h1>
            <p className="text-sm text-[#a59e92]">
              Create or sign in to an account to take a seat at this online table.
            </p>
            <Link
              href={`/auth/login?next=/play/room/${roomId}`}
              className="inline-flex w-full justify-center items-center h-11 rounded-xl bg-[#d9ab4e] text-[#14110b] font-semibold"
            >
              Sign in
            </Link>
          </div>
        </main>
      </>
    );
  }

  if (!payload || !isValidGameSlug(payload.room.game_slug)) {
    return (
      <>
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#15171d] border border-white/12 p-7 text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
            <h1 className="font-display text-2xl font-semibold">Room Unavailable</h1>
            <p className="text-sm text-[#a59e92]">{error || "This room could not be found."}</p>
            <Link
              href="/lobby"
              className="inline-flex justify-center items-center px-5 h-10 rounded-xl bg-white/10 text-sm font-medium"
            >
              Back to Lobby
            </Link>
          </div>
        </main>
      </>
    );
  }

  const meta = getGameMeta(payload.room.game_slug)!;
  const { room, players, mySeatId, isHost, view, legalActions } = payload;

  const chatPanel = mySeatId ? (
    <RoomChat
      roomId={room.id}
      userId={user.id}
      senderName={profile?.display_name || "Player"}
    />
  ) : undefined;

  // LIVE GAMEPLAY VIEW
  if ((room.status === "playing" || room.status === "finished") && view) {
    const isMyTurn = Boolean(mySeatId && view.currentPlayerIds.includes(mySeatId) && !view.result);
    const seatConfigs: SeatConfig[] = players.map((p) => ({
      id: p.is_ai ? p.id : p.user_id ?? p.id,
      name: p.display_name,
      seatIndex: p.seat_index,
      avatarUrl: p.avatar_url,
      avatarColor: p.avatar_color,
      isAI: p.is_ai,
      aiDifficulty: p.ai_difficulty ?? undefined,
    }));

    return (
      <GameRoomShell
        meta={meta}
        statusText={error ? `${error} — ${view.statusText}` : view.statusText}
        modeLabel={room.visibility === "private" ? "Private Online" : "Public Online"}
        roomCode={room.code}
        connectionStatus={connStatus}
        settings={settings}
        onSettingsChange={(next) => {
          setSettings(next);
          saveRoomSettings(next);
        }}
        backHref="/lobby"
        chatPanel={chatPanel}
      >
        <GameBoardRenderer
          slug={meta.slug}
          view={view}
          viewerId={mySeatId}
          isMyTurn={isMyTurn}
          canAct={isMyTurn && !actionBusy}
          legalActions={legalActions}
          onAction={handleMove}
          events={events}
          settings={settings}
          isSpectator={!mySeatId}
        />

        <VictoryOverlay
          result={view.result}
          players={seatConfigs}
          dismissed={victoryDismissed}
          onDismiss={() => setVictoryDismissed(true)}
          onPlayAgain={isHost ? () => handleStart(false) : undefined}
          onExit={() => router.push("/lobby")}
        />
      </GameRoomShell>
    );
  }

  // WAITING LOBBY VIEW
  const canStart = players.length >= meta.minPlayers;
  const hasOpenSeats = players.length < room.max_players;

  return (
    <>
      <Navbar />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="rounded-3xl bg-[#15171d] border border-white/12 overflow-hidden shadow-2xl">
          <div className="relative h-36 sm:h-40">
            <GameArtwork slug={meta.slug} className="w-full h-full" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#15171d] via-[#15171d]/40 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[#f0c975] font-semibold">
                  {room.visibility === "private" ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                  {room.visibility} Waiting Room
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#f5f0e6]">
                  {meta.name}
                </h1>
              </div>

              <button
                onClick={copyInvite}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black/60 hover:bg-black/80 border border-[#d9ab4e]/45 text-sm font-mono font-bold tracking-widest text-[#f5e1b5] cursor-pointer"
              >
                <span>{room.code}</span>
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {error && (
              <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-400/30 text-xs text-rose-200">
                {error}
              </div>
            )}

            {/* Seated Players */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs uppercase tracking-wider text-[#a9a295] font-semibold">
                  Players ({players.length} / {room.max_players})
                </h2>
                {isHost && hasOpenSeats && (
                  <div className="flex items-center gap-2">
                    <select
                      value={botDiff}
                      onChange={(e) => setBotDiff(e.target.value as AIDifficulty)}
                      className="h-8 px-2 rounded-lg bg-black/35 border border-white/12 text-xs text-[#f5f0e6]"
                    >
                      <option value="easy" className="bg-[#15171d]">Easy AI</option>
                      <option value="medium" className="bg-[#15171d]">Medium AI</option>
                      <option value="hard" className="bg-[#15171d]">Hard AI</option>
                    </select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => updateSettings({ addBot: botDiff })}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Add AI
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: room.max_players }).map((_, idx) => {
                  const p = players[idx];
                  if (!p) {
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-center h-16 rounded-2xl border border-dashed border-white/15 bg-black/20 text-xs text-[#767067]"
                      >
                        Open Seat {idx + 1}
                      </div>
                    );
                  }
                  const isOnline = p.is_ai || (p.user_id && onlineIds.has(p.user_id));
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-4 h-16 rounded-2xl bg-black/30 border border-white/10"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={p.display_name}
                          src={p.avatar_url}
                          color={p.avatar_color}
                          size="sm"
                          isAI={p.is_ai}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-[#f5f0e6] truncate">
                            {p.display_name}
                            {p.user_id === room.host_id && (
                              <Crown className="w-3.5 h-3.5 text-[#d9ab4e] shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#9d968a] flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOnline ? "bg-emerald-400" : "bg-amber-400"
                              }`}
                            />
                            {p.is_ai ? `AI • ${p.ai_difficulty}` : isOnline ? "Connected" : "Away"}
                          </div>
                        </div>
                      </div>
                      {isHost && p.is_ai && (
                        <button
                          onClick={() => updateSettings({ removeBotId: p.id })}
                          className="p-1.5 rounded-lg text-[#8d867b] hover:text-rose-400 hover:bg-white/8 cursor-pointer"
                          title="Remove AI"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Host Visibility Toggle & Config */}
            {isHost && (
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/8 text-xs">
                <span className="text-[#a9a295] font-semibold uppercase tracking-wider">
                  Room Access:
                </span>
                <button
                  onClick={() =>
                    updateSettings({
                      visibility: room.visibility === "private" ? "public" : "private",
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-[#f5f0e6] cursor-pointer"
                >
                  Switch to {room.visibility === "private" ? "Public" : "Private"}
                </button>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/8">
              <Button variant="ghost" onClick={handleLeave}>
                <LogOut className="w-4 h-4" />
                Leave Room
              </Button>

              {!mySeatId ? (
                <Button size="lg" onClick={handleJoinRoom} disabled={actionBusy || !hasOpenSeats}>
                  <UserPlus className="w-4 h-4" />
                  {hasOpenSeats ? "Take a Seat" : "Room Full"}
                </Button>
              ) : isHost ? (
                <div className="flex flex-wrap gap-2">
                  {hasOpenSeats && (
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={actionBusy}
                      onClick={() => handleStart(true)}
                    >
                      <Bot className="w-4 h-4" />
                      Fill with AI &amp; Start
                    </Button>
                  )}
                  <Button
                    size="lg"
                    disabled={actionBusy || !canStart}
                    onClick={() => handleStart(false)}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {canStart ? "Start Game" : `Need ${meta.minPlayers} Players`}
                  </Button>
                </div>
              ) : (
                <span className="text-sm text-[#b8b1a5] inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#d9ab4e]" />
                  Waiting for host to start...
                </span>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
