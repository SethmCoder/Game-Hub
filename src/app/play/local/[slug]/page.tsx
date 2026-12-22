"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { getDefaultConfig, getGameMeta, isValidGameSlug } from "@/games/metadata";
import { getGameAI, getGameEngine } from "@/games/registry";
import { GameBoardRenderer } from "@/games/boards";
import { GameRoomShell } from "@/components/game-room/GameRoomShell";
import { PassDeviceOverlay } from "@/components/game-room/PassDeviceOverlay";
import { VictoryOverlay } from "@/components/game-room/VictoryOverlay";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  appendLocalHistory,
  deleteSavedGame,
  getSavedGame,
  loadRoomSettings,
  recordRecentSlug,
  saveRoomSettings,
  upsertSavedGame,
} from "@/lib/game-engine/storage";
import { playSoundsForEvents } from "@/lib/game-engine/eventSound";
import { randomSeed } from "@/lib/game-engine/rng";
import { AVATAR_COLORS, randomId } from "@/lib/utils";
import type {
  AIDifficulty,
  GameAction,
  GameEvent,
  GameMode,
  GameSlug,
  RoomSettings,
  SeatConfig,
} from "@/lib/game-engine/types";
import { Loader2 } from "lucide-react";

const AI_NAMES = ["Arthur", "Clara", "Julian", "Margot", "Victor", "Nora"];

function buildSeats(
  mode: Extract<GameMode, "single" | "local">,
  count: number,
  difficulty: AIDifficulty,
  humanName: string,
  humanAvatar?: string | null,
  humanColor?: string
): SeatConfig[] {
  const seats: SeatConfig[] = [];
  for (let i = 0; i < count; i++) {
    if (mode === "single") {
      if (i === 0) {
        seats.push({
          id: "p_0",
          name: humanName,
          seatIndex: 0,
          avatarUrl: humanAvatar ?? null,
          avatarColor: humanColor ?? AVATAR_COLORS[0],
          isAI: false,
        });
      } else {
        seats.push({
          id: `ai_${i}`,
          name: AI_NAMES[(i - 1) % AI_NAMES.length],
          seatIndex: i,
          avatarColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
          isAI: true,
          aiDifficulty: difficulty,
        });
      }
    } else {
      seats.push({
        id: `p_${i}`,
        name: i === 0 ? humanName : `Player ${i + 1}`,
        seatIndex: i,
        avatarUrl: i === 0 ? humanAvatar ?? null : null,
        avatarColor: i === 0 ? humanColor ?? AVATAR_COLORS[0] : AVATAR_COLORS[i % AVATAR_COLORS.length],
        isAI: false,
      });
    }
  }
  return seats;
}

function LocalGameContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, profile } = useAuth();

  const rawSlug = params.slug;
  const meta = getGameMeta(rawSlug);
  const slug: GameSlug | null = isValidGameSlug(rawSlug) ? rawSlug : null;

  const [settings, setSettings] = useState<RoomSettings>(() => loadRoomSettings());
  const [saveId, setSaveId] = useState<string>("");
  const [mode, setMode] = useState<Extract<GameMode, "single" | "local">>("single");
  const [difficulty, setDifficulty] = useState<AIDifficulty>("medium");
  const [players, setPlayers] = useState<SeatConfig[]>([]);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [gameState, setGameState] = useState<unknown>(null);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [startedAt, setStartedAt] = useState<string>(() => new Date().toISOString());
  const [revealedViewerId, setRevealedViewerId] = useState<string | null>(null);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);

  const recordedResultRef = useRef(false);
  const engine = useMemo(() => (slug ? getGameEngine(slug) : null), [slug]);
  const ai = useMemo(() => (slug ? getGameAI(slug) : null), [slug]);

  const startFresh = useCallback(
    (
      nextMode: Extract<GameMode, "single" | "local">,
      count: number,
      nextDiff: AIDifficulty,
      nextConfig: Record<string, unknown>
    ) => {
      if (!meta || !engine) return;
      const humanName =
        profile?.display_name || (nextMode === "local" ? "Player 1" : "You");
      const seats = buildSeats(
        nextMode,
        count,
        nextDiff,
        humanName,
        profile?.avatar_url,
        profile?.avatar_color
      );
      const { state, events: initEvents } = engine.createInitialState(
        seats,
        nextConfig,
        randomSeed()
      );
      const id = randomId("save");
      const now = new Date().toISOString();
      setSaveId(id);
      setMode(nextMode);
      setDifficulty(nextDiff);
      setPlayers(seats);
      setConfig(nextConfig);
      setGameState(state);
      setEvents(initEvents);
      setStartedAt(now);
      setVictoryDismissed(false);
      recordedResultRef.current = false;
      const active = engine.getActivePlayerIds(state);
      const firstHuman = active.find((aid) => !seats.find((s) => s.id === aid)?.isAI) ?? seats[0].id;
      setRevealedViewerId(firstHuman);
      recordRecentSlug(meta.slug);
      playSoundsForEvents(initEvents, settings);
    },
    [meta, engine, profile, settings]
  );

  // Initialize from URL or saved game once
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current || !meta || !engine) return;
    initializedRef.current = true;

    const resumeId = searchParams.get("resume");
    if (resumeId) {
      const saved = getSavedGame(resumeId);
      if (saved && saved.slug === meta.slug) {
        setSaveId(saved.id);
        setMode(saved.mode);
        setDifficulty(saved.difficulty);
        setPlayers(saved.players);
        setConfig(saved.config);
        setGameState(saved.state);
        setStartedAt(saved.startedAt);
        setEvents([]);
        const active = engine.getActivePlayerIds(saved.state);
        const firstHuman =
          active.find((aid) => !saved.players.find((s) => s.id === aid)?.isAI) ??
          saved.players[0]?.id ??
          null;
        setRevealedViewerId(firstHuman);
        recordRecentSlug(meta.slug);
        return;
      }
    }

    const qMode = searchParams.get("mode") === "local" && meta.modes.includes("local") ? "local" : "single";
    const qPlayers = Number(searchParams.get("players")) || meta.defaultPlayers;
    const clampedPlayers = Math.max(meta.minPlayers, Math.min(meta.maxPlayers, qPlayers));
    const qDiffRaw = searchParams.get("difficulty");
    const qDiff: AIDifficulty =
      qDiffRaw === "easy" || qDiffRaw === "medium" || qDiffRaw === "hard"
        ? qDiffRaw
        : "medium";
    let qConfig = getDefaultConfig(meta);
    try {
      const rawCfg = searchParams.get("config");
      if (rawCfg) qConfig = { ...qConfig, ...JSON.parse(rawCfg) };
    } catch {
      // ignore malformed config query
    }

    startFresh(qMode, clampedPlayers, qDiff, qConfig);
  }, [meta, engine, searchParams, startFresh]);

  const activeIds = useMemo(() => {
    if (!engine || !gameState) return [];
    return engine.getActivePlayerIds(gameState);
  }, [engine, gameState]);

  const result = useMemo(() => {
    if (!engine || !gameState) return null;
    return engine.getResult(gameState);
  }, [engine, gameState]);

  // Determine which player is currently viewing the screen
  const activeHumanId = useMemo(() => {
    return activeIds.find((id) => {
      const p = players.find((s) => s.id === id);
      return p && !p.isAI;
    }) ?? null;
  }, [activeIds, players]);

  const viewerId = useMemo(() => {
    if (mode === "single") return players[0]?.id ?? null;
    if (meta?.hasHiddenInfo) {
      return revealedViewerId ?? activeHumanId ?? players[0]?.id ?? null;
    }
    return activeHumanId ?? players[0]?.id ?? null;
  }, [mode, meta, players, revealedViewerId, activeHumanId]);

  const needsPassShield = Boolean(
    mode === "local" &&
      meta?.hasHiddenInfo &&
      !result &&
      activeHumanId &&
      revealedViewerId !== activeHumanId
  );

  const nextPassPlayer = needsPassShield
    ? players.find((p) => p.id === activeHumanId) ?? null
    : null;

  const view = useMemo(() => {
    if (!engine || !gameState) return null;
    return engine.sanitizeState(gameState, viewerId);
  }, [engine, gameState, viewerId]);

  const legalActions = useMemo(() => {
    if (!engine || !gameState || !viewerId || result) return [];
    if (!activeIds.includes(viewerId)) return [];
    return engine.getLegalActions(gameState, viewerId);
  }, [engine, gameState, viewerId, activeIds, result]);

  const dispatchAction = useCallback(
    (actorId: string, action: GameAction) => {
      if (!engine || !meta) return;
      setGameState((prev: unknown) => {
        if (!prev) return prev;
        const check = engine.validateAction(prev, actorId, action);
        if (!check.valid) return prev;
        const { state: next, events: nextEvents } = engine.applyAction(
          prev,
          actorId,
          action
        );
        setEvents(nextEvents);
        playSoundsForEvents(nextEvents, settings);

        const nextRes = engine.getResult(next);
        if (nextRes) {
          if (saveId) deleteSavedGame(saveId);
        } else if (saveId && !meta.isRealtimeArcade) {
          const nextView = engine.sanitizeState(next, players[0]?.id ?? null);
          upsertSavedGame({
            id: saveId,
            slug: meta.slug,
            mode,
            players,
            config,
            difficulty,
            state: next,
            statusText: nextView.statusText,
            updatedAt: new Date().toISOString(),
            startedAt,
          });
        }
        return next;
      });
    },
    [engine, meta, settings, saveId, mode, players, config, difficulty, startedAt]
  );

  // Record finished match stats once
  useEffect(() => {
    if (!result || !meta || recordedResultRef.current) return;
    recordedResultRef.current = true;
    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - new Date(startedAt).getTime()) / 1000)
    );
    const primaryId = players[0]?.id ?? "p_0";
    const outcome: "win" | "loss" | "draw" = result.isDraw
      ? "draw"
      : result.winners.includes(primaryId)
        ? "win"
        : "loss";

    appendLocalHistory({
      id: randomId("rec"),
      slug: meta.slug,
      mode,
      outcome,
      summary: result.summary,
      durationSeconds,
      finishedAt: new Date().toISOString(),
    });

    if (user && mode === "single") {
      fetch("/api/profile/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameSlug: meta.slug,
          mode,
          outcome,
          summary: result.summary,
          scores: result.scores,
          participants: players.map((p) => ({
            id: p.id,
            name: p.name,
            isAI: p.isAI,
          })),
          durationSeconds,
        }),
      }).catch(() => {});
    }
  }, [result, meta, startedAt, players, mode, user]);

  // Drive AI turns automatically using strictly sanitized AI view
  const aiTurnKey = `${activeIds.join(",")}:${view?.turnNumber ?? 0}:${view?.phase ?? ""}`;
  useEffect(() => {
    if (!engine || !ai || !gameState || result || mode !== "single" || meta?.isRealtimeArcade) return;
    // Wait if a human is ALSO able to act in a simultaneous phase like betting/claims?
    // Actually if activeIds contains an AI and NO human is waiting (or for betting/claims, let AI act smoothly right away!).
    const aiActorId = activeIds.find((id) => players.find((p) => p.id === id)?.isAI);
    if (!aiActorId) return;

    // In showdown/next_hand where human is also in activeIds, let human click next hand!
    const humanAlsoActive = activeIds.some(
      (id) => !players.find((p) => p.id === id)?.isAI
    );
    if (
      humanAlsoActive &&
      (view?.phase === "showdown" || view?.phase === "payout" || view?.phase === "round_end")
    ) {
      return;
    }

    const aiSeat = players.find((p) => p.id === aiActorId)!;
    const delayMs =
      settings.animationSpeed === "fast"
        ? 260
        : settings.animationSpeed === "relaxed"
          ? 900
          : 520;

    let cancelled = false;
    setAiThinking(true);
    const timer = setTimeout(async () => {
      try {
        const sanitized = engine.sanitizeState(gameState, aiActorId);
        const legal = engine.getLegalActions(gameState, aiActorId);
        if (legal.length === 0 || cancelled) return;
        const chosen = await ai.chooseAction(
          sanitized,
          aiActorId,
          aiSeat.aiDifficulty ?? difficulty,
          legal
        );
        if (!cancelled && chosen) {
          dispatchAction(aiActorId, chosen);
        }
      } catch (err) {
        console.error("AI error:", err);
      } finally {
        if (!cancelled) setAiThinking(false);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setAiThinking(false);
    };
  }, [aiTurnKey, engine, ai, gameState, result, mode, meta?.isRealtimeArcade, activeIds, players, view?.phase, settings.animationSpeed, difficulty, dispatchAction]);

  function handleSettingsChange(next: RoomSettings) {
    setSettings(next);
    saveRoomSettings(next);
  }

  if (!meta || !slug) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0d0e11] text-[#f5f0e6]">
        Game not found.
      </div>
    );
  }

  if (!view) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0d0e11] text-[#c8c1b4] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#d9ab4e]" />
        Setting the table...
      </div>
    );
  }

  const isMyTurn = Boolean(viewerId && activeIds.includes(viewerId) && !result);
  const canAct = isMyTurn && !needsPassShield && !(aiThinking && !activeHumanId);

  return (
    <GameRoomShell
      meta={meta}
      statusText={aiThinking && !activeHumanId ? `${view.statusText} (thinking...)` : view.statusText}
      modeLabel={
        mode === "single"
          ? meta.maxPlayers === 1
            ? meta.slug === "parlor-rush"
              ? "Video Game · Arcade"
              : meta.category === "video"
              ? "Video Game"
              : meta.category === "card"
              ? "Card Game"
              : meta.category === "gambling"
              ? "Casino"
              : meta.category === "board"
              ? "Board Game"
              : meta.category === "casual"
              ? "Casual"
              : meta.isRealtimeArcade
              ? "Arcade"
              : "Solo"
            : `vs AI • ${difficulty}`
          : meta.isRealtimeArcade
            ? "Local 2P"
            : "Pass & Play"
      }
      settings={settings}
      onSettingsChange={handleSettingsChange}
      onRestart={() => startFresh(mode, players.length || meta.defaultPlayers, difficulty, config)}
      backHref={`/games/${meta.slug}`}
    >
      <GameBoardRenderer
        key={saveId || slug}
        slug={slug}
        view={view}
        viewerId={viewerId}
        isMyTurn={isMyTurn}
        canAct={canAct}
        legalActions={legalActions}
        onAction={(action) => {
          if (viewerId) dispatchAction(viewerId, action);
        }}
        events={events}
        settings={settings}
        isLocalMultiplayer={mode === "local"}
      />

      <PassDeviceOverlay
        nextPlayer={nextPassPlayer}
        onReveal={() => setRevealedViewerId(activeHumanId)}
      />

      <VictoryOverlay
        result={result}
        players={players}
        dismissed={victoryDismissed}
        onDismiss={() => setVictoryDismissed(true)}
        onPlayAgain={() =>
          startFresh(mode, players.length || meta.defaultPlayers, difficulty, config)
        }
        onExit={() => router.push(`/games/${meta.slug}`)}
      />
    </GameRoomShell>
  );
}

export default function LocalPlayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0d0e11] text-[#c8c1b4] gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#d9ab4e]" />
          Loading table...
        </div>
      }
    >
      <LocalGameContent />
    </Suspense>
  );
}
