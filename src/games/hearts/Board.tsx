"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Heart,
  History,
  Minus,
  Moon,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { CardHand, OpponentHand } from "@/components/playing-cards/CardHand";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import {
  cardLabel,
  isRedSuit,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  type Card,
} from "@/lib/game-engine/cards";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type {
  HeartsAction,
  HeartsPlayAction,
  HeartsView,
  PassDirection,
} from "./types";

type SeatPosition = "south" | "west" | "north" | "east";

const SLIDE_OFFSETS: Record<SeatPosition, { x: number; y: number }> = {
  south: { x: 0, y: 42 },
  west: { x: -46, y: 0 },
  north: { x: 0, y: -42 },
  east: { x: 46, y: 0 },
};

const PASS_META: Record<
  PassDirection,
  { label: string; short: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  left: { label: "Pass 3 Cards Left", short: "Pass Left", Icon: ArrowLeft },
  right: { label: "Pass 3 Cards Right", short: "Pass Right", Icon: ArrowRight },
  across: { label: "Pass 3 Cards Across", short: "Pass Across", Icon: ArrowUp },
  none: { label: "Hold Hand (No Pass)", short: "Hold", Icon: Minus },
};

function isPlayAction(action: HeartsAction): action is HeartsPlayAction {
  return action.type === "play";
}

function scoreBadgeText(roundPts: number, totalPts: number): string {
  return `Round: +${roundPts} | Total: ${totalPts}`;
}

function displayName(
  players: readonly SeatConfig[],
  id: string,
  viewerId: string | null
): string {
  if (viewerId !== null && id === viewerId) return "You";
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function OpponentSlot({
  player,
  view,
  position,
  isActive,
}: {
  player: SeatConfig;
  view: HeartsView;
  position: "north" | "west" | "east";
  isActive: boolean;
}) {
  const count = view.handCount[player.id] ?? 0;
  const roundPts = view.roundPoints[player.id] ?? 0;
  const totalPts = view.totalScores[player.id] ?? 0;
  const hasPassed = Boolean(view.passedPlayerIds[player.id]);
  const isSide = position === "west" || position === "east";

  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0">
      <TableSeat
        player={player}
        isActive={isActive}
        compact
        subtitle={scoreBadgeText(roundPts, totalPts)}
        badge={
          view.phase === "passing" && hasPassed ? "Ready" : undefined
        }
        className={cn(
          "bg-[#160f2b]/84 border-[#e8b4a0]/25",
          isActive && "border-[#f3c6a5] shadow-[0_0_22px_rgba(243,198,165,0.3)]"
        )}
      />
      {view.phase === "passing" || view.phase === "playing" ? (
        count > 0 ? (
          <OpponentHand
            count={count}
            backVariant="navy"
            maxVisible={isSide ? 5 : 7}
            className="mt-0.5"
          />
        ) : (
          <span className="h-10 flex items-center text-[10px] uppercase tracking-wider text-rose-200/55 font-medium">
            No cards
          </span>
        )
      ) : null}
    </div>
  );
}

export default function Board({
  view,
  viewerId,
  isMyTurn,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<HeartsView, HeartsAction>) {
  const [passSelection, setPassSelection] = useState<{
    handNumber: number;
    ids: string[];
  }>({ handNumber: -1, ids: [] });
  const [hintNotice, setHintNotice] = useState<{
    turnNumber: number;
    text: string;
  } | null>(null);
  const [dismissedReceivedHand, setDismissedReceivedHand] = useState<number>(-1);
  const [showLastTrick, setShowLastTrick] = useState(false);

  const effectiveViewerId = isSpectator ? null : (viewerId ?? view.viewerId);

  // Arrange seats clockwise starting from viewer (South -> West -> North -> East)
  const seats = useMemo(() => {
    const baseIdx =
      effectiveViewerId !== null
        ? Math.max(
            0,
            view.players.findIndex((p) => p.id === effectiveViewerId)
          )
        : 0;
    const south = view.players[baseIdx]!;
    const west = view.players[(baseIdx + 1) % 4]!;
    const north = view.players[(baseIdx + 2) % 4]!;
    const east = view.players[(baseIdx + 3) % 4]!;
    const posById: Record<string, SeatPosition> = {
      [south.id]: "south",
      [west.id]: "west",
      [north.id]: "north",
      [east.id]: "east",
    };
    return { south, west, north, east, posById };
  }, [effectiveViewerId, view.players]);

  const myHandIdSet = useMemo(
    () => new Set(view.myHand.map((c) => c.id)),
    [view.myHand]
  );

  const hasSubmittedPass =
    effectiveViewerId !== null &&
    Boolean(view.passedPlayerIds[effectiveViewerId]);

  const canSelectPass =
    view.phase === "passing" &&
    effectiveViewerId !== null &&
    isMyTurn &&
    canAct &&
    !hasSubmittedPass;

  const selectedPassIds = useMemo(() => {
    if (view.phase !== "passing") return [];
    if (hasSubmittedPass) return view.myPendingPassIds;
    if (passSelection.handNumber !== view.handNumber) return [];
    return passSelection.ids.filter((id) => myHandIdSet.has(id)).slice(0, 3);
  }, [
    view.phase,
    view.handNumber,
    view.myPendingPassIds,
    hasSubmittedPass,
    passSelection,
    myHandIdSet,
  ]);

  const playActions = useMemo(
    () => legalActions.filter(isPlayAction),
    [legalActions]
  );

  const playableCardIds = useMemo(
    () => playActions.map((a) => a.cardId),
    [playActions]
  );

  const playableIdSet = useMemo(
    () => new Set(playableCardIds),
    [playableCardIds]
  );

  const nextHandAction = useMemo(
    () => legalActions.find((a) => a.type === "next_hand") ?? null,
    [legalActions]
  );

  const canPlay =
    view.phase === "playing" &&
    effectiveViewerId !== null &&
    isMyTurn &&
    canAct &&
    view.currentTurnId === effectiveViewerId;

  const activeHint =
    hintNotice && hintNotice.turnNumber === view.turnNumber
      ? hintNotice.text
      : null;

  const receivedCards = useMemo(() => {
    if (
      view.phase !== "playing" ||
      dismissedReceivedHand === view.handNumber ||
      view.receivedCardIds.length === 0
    ) {
      return [];
    }
    const idSet = new Set(view.receivedCardIds);
    return view.myHand.filter((c) => idSet.has(c.id));
  }, [
    view.phase,
    view.handNumber,
    view.receivedCardIds,
    view.myHand,
    dismissedReceivedHand,
  ]);

  const trickByPosition = useMemo(() => {
    const map: Partial<Record<SeatPosition, Card>> = {};
    for (const play of view.currentTrick) {
      const pos = seats.posById[play.playerId];
      if (pos) map[pos] = play.card;
    }
    return map;
  }, [view.currentTrick, seats.posById]);

  const passedCount = useMemo(
    () => Object.values(view.passedPlayerIds).filter(Boolean).length,
    [view.passedPlayerIds]
  );

  const standings = useMemo(() => {
    return [...view.players].sort(
      (a, b) => (view.totalScores[a.id] ?? 0) - (view.totalScores[b.id] ?? 0)
    );
  }, [view.players, view.totalScores]);

  const passMeta = PASS_META[view.passDirection];
  const PassIcon = passMeta.Icon;

  const ledSuit =
    view.currentTrick.length > 0 ? view.currentTrick[0]!.card.suit : null;

  const lastTrickWinnerName = view.lastTrick
    ? displayName(view.players, view.lastTrick.winnerId, effectiveViewerId)
    : null;

  const pulseDuration = animDuration(settings.animationSpeed, 1.8);

  function handleCardClick(card: Card) {
    if (canSelectPass) {
      setPassSelection((prev) => {
        const current =
          prev.handNumber === view.handNumber
            ? prev.ids.filter((id) => myHandIdSet.has(id))
            : [];
        if (current.includes(card.id)) {
          return {
            handNumber: view.handNumber,
            ids: current.filter((id) => id !== card.id),
          };
        }
        if (current.length >= 3) {
          setHintNotice({
            turnNumber: view.turnNumber,
            text: "3 cards selected — click Pass or deselect a card.",
          });
          return { handNumber: view.handNumber, ids: current };
        }
        setHintNotice(null);
        return {
          handNumber: view.handNumber,
          ids: [...current, card.id],
        };
      });
      return;
    }

    if (canPlay) {
      if (!playableIdSet.has(card.id)) {
        let reason = "That card cannot be played right now.";
        if (ledSuit) {
          if (view.myHand.some((c) => c.suit === ledSuit)) {
            reason = `You must follow suit (${SUIT_NAMES[ledSuit]}).`;
          } else if (view.trickNumber === 0) {
            reason = "No penalty cards may be played on the first trick.";
          }
        } else if (view.trickNumber === 0) {
          reason = "Lead with the 2♣ to start the hand.";
        } else if (!view.heartsBroken) {
          reason = "Hearts cannot be led until broken.";
        }
        setHintNotice({ turnNumber: view.turnNumber, text: reason });
        return;
      }

      setHintNotice(null);
      onAction({ type: "play", cardId: card.id });
    }
  }

  function handleConfirmPass() {
    if (!canSelectPass || selectedPassIds.length !== 3) return;
    setHintNotice(null);
    onAction({
      type: "pass",
      cardIds: [selectedPassIds[0]!, selectedPassIds[1]!, selectedPassIds[2]!],
    });
  }

  function handleClearPass() {
    setHintNotice(null);
    setPassSelection({ handNumber: view.handNumber, ids: [] });
  }

  function handleNextHand() {
    if (!canAct || !nextHandAction) return;
    setShowLastTrick(false);
    setHintNotice(null);
    onAction(nextHandAction);
  }

  const southRound = view.roundPoints[seats.south.id] ?? 0;
  const southTotal = view.totalScores[seats.south.id] ?? 0;
  const southIsActive =
    (view.phase === "playing" && view.currentTurnId === seats.south.id) ||
    (view.phase === "passing" && !view.passedPlayerIds[seats.south.id]);

  const isScoreboardPhase =
    view.phase === "round_end" || view.phase === "finished";

  const turnPrompt = (() => {
    if (view.phase === "passing") {
      if (hasSubmittedPass) {
        return `Pass locked in — waiting for others (${passedCount}/4)...`;
      }
      return `${passMeta.label} (${selectedPassIds.length}/3 selected)`;
    }
    if (view.phase === "playing") {
      if (canPlay) {
        if (!ledSuit) {
          return view.trickNumber === 0
            ? "Lead with the 2♣"
            : "Your turn — lead a card";
        }
        return `Your turn — follow ${SUIT_SYMBOLS[ledSuit]} ${SUIT_NAMES[ledSuit]}`;
      }
      if (view.currentTurnId) {
        return `Waiting for ${displayName(
          view.players,
          view.currentTurnId,
          effectiveViewerId
        )}...`;
      }
    }
    return view.statusText;
  })();

  const moonShooterName = view.moonShooterId
    ? displayName(view.players, view.moonShooterId, effectiveViewerId)
    : null;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Rose-Gold & Plum-Brass Parlor Rail */}
      <div
        className={cn(
          "relative w-full max-w-6xl flex-1 min-h-[580px] sm:min-h-[640px] rounded-[28px] sm:rounded-[38px] p-[6px] sm:p-[10px]",
          "bg-gradient-to-b from-[#7a4f5a] via-[#4f303b] to-[#281620]",
          "shadow-[0_24px_64px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(255,222,206,0.34)]"
        )}
      >
        {/* Royal Indigo Velvet Felt */}
        <div
          className={cn(
            "relative w-full h-full rounded-[22px] sm:rounded-[28px] overflow-hidden flex flex-col justify-between",
            "felt-indigo border border-[#e8b4a0]/35 table-rail"
          )}
        >
          {/* Subtle Rose-Gold Lattice Pattern */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.065] pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern
                id="hearts-indigo-lattice"
                width="38"
                height="38"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 19 2 L 36 19 L 19 36 L 2 19 Z"
                  fill="none"
                  stroke="#f3c6a5"
                  strokeWidth="0.9"
                />
                <circle cx="19" cy="19" r="1.4" fill="#f472b6" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#hearts-indigo-lattice)" />
          </svg>

          {/* Inner Rose-Gold Oval Trim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-7 rounded-[999px] border border-[#f3c6a5]/16"
          />

          {/* Top Corner HUD Pills */}
          <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-5 z-20 flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-full bg-[#130c26]/80 border border-[#e8b4a0]/25 text-[10px] sm:text-[11px] font-mono text-[#f5e7de] backdrop-blur-md">
              Hand {view.handNumber + 1}
              {view.phase === "playing" ? ` · Trick ${view.trickNumber + 1}/13` : ""}
            </span>
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-[#130c26]/70 border border-white/12 text-[10px] font-mono text-[#d8c7dc] backdrop-blur-md">
              To {view.targetScore} pts
            </span>
          </div>

          <div className="absolute top-3 right-3 sm:top-4 sm:right-5 z-20 flex items-center gap-1.5">
            {view.lastTrick && view.phase === "playing" && (
              <button
                type="button"
                onClick={() => setShowLastTrick((prev) => !prev)}
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-medium border backdrop-blur-md transition-colors cursor-pointer",
                  showLastTrick
                    ? "bg-[#f3c6a5]/25 border-[#f3c6a5]/60 text-amber-50"
                    : "bg-[#130c26]/80 border-[#e8b4a0]/25 text-[#f0dfea] hover:bg-white/10"
                )}
              >
                <History className="w-3 h-3 text-[#f3c6a5]" />
                <span className="hidden sm:inline">Last Trick</span>
              </button>
            )}

            <div
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-semibold border backdrop-blur-md",
                view.heartsBroken
                  ? "bg-rose-950/80 border-rose-400/55 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.3)]"
                  : "bg-[#130c26]/70 border-white/12 text-white/55"
              )}
            >
              <Heart
                className={cn(
                  "w-3 h-3",
                  view.heartsBroken
                    ? "fill-rose-500 text-rose-400"
                    : "text-white/40"
                )}
              />
              <span className="hidden sm:inline">
                {view.heartsBroken ? "Hearts Broken" : "Unbroken"}
              </span>
            </div>
          </div>

          {/* Last Trick Popover */}
          <AnimatePresence>
            {showLastTrick && view.lastTrick && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                className="absolute top-12 right-3 sm:top-14 sm:right-5 z-30 rounded-2xl bg-[#160e2c]/95 border border-[#f3c6a5]/40 backdrop-blur-xl p-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-4 mb-2">
                  <span className="text-[11px] font-semibold text-[#f5e7de]">
                    Trick {view.lastTrick.trickNumber + 1} · {lastTrickWinnerName}
                    {view.lastTrick.points > 0
                      ? ` (+${view.lastTrick.points})`
                      : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLastTrick(false)}
                    aria-label="Close last trick"
                    className="p-0.5 rounded text-white/60 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {view.lastTrick.plays.map((play) => {
                    const isWinner = play.playerId === view.lastTrick?.winnerId;
                    return (
                      <div
                        key={play.card.id}
                        className="flex flex-col items-center gap-1"
                      >
                        <PlayingCard
                          card={play.card}
                          size="xs"
                          className={cn(
                            isWinner && "ring-2 ring-[#f3c6a5] rounded-md"
                          )}
                        />
                        <span className="text-[9px] text-white/70 max-w-[44px] truncate">
                          {displayName(
                            view.players,
                            play.playerId,
                            effectiveViewerId
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* NORTH OPPONENT */}
          <section
            aria-label="North opponent"
            className="relative z-10 w-full flex justify-center pt-12 sm:pt-4 px-3"
          >
            <OpponentSlot
              player={seats.north}
              view={view}
              position="north"
              isActive={
                (view.phase === "playing" &&
                  view.currentTurnId === seats.north.id) ||
                (view.phase === "passing" && !view.passedPlayerIds[seats.north.id])
              }
            />
          </section>

          {/* MIDDLE ROW: WEST | CENTER TRICK ARENA | EAST */}
          <section className="relative z-10 flex-1 min-h-0 w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4 px-2 sm:px-6 py-2">
            {/* WEST */}
            <div className="flex justify-start sm:justify-center">
              <OpponentSlot
                player={seats.west}
                view={view}
                position="west"
                isActive={
                  (view.phase === "playing" &&
                    view.currentTurnId === seats.west.id) ||
                  (view.phase === "passing" && !view.passedPlayerIds[seats.west.id])
                }
              />
            </div>

            {/* CENTER ARENA */}
            <div className="relative flex flex-col items-center justify-center">
              {isScoreboardPhase ? (
                <motion.div
                  key={`scoreboard-${view.handNumber}-${view.phase}`}
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 360, damping: 26 }}
                  className="w-[270px] sm:w-[360px] rounded-2xl bg-[#150d2a]/94 border border-[#f3c6a5]/45 backdrop-blur-xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
                >
                  {moonShooterName && (
                    <motion.div
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500/30 via-fuchsia-500/30 to-amber-400/30 border border-[#f3c6a5]/60 px-3 py-2 text-center shadow-[0_0_24px_rgba(244,114,182,0.3)]"
                    >
                      <Moon className="w-4 h-4 text-[#f3c6a5] fill-[#f3c6a5]/30 shrink-0" />
                      <span className="text-xs font-bold tracking-wide text-amber-50">
                        Shoot the Moon! {moonShooterName} takes 0 (+26 to all!)
                      </span>
                      <Sparkles className="w-4 h-4 text-rose-300 shrink-0" />
                    </motion.div>
                  )}

                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-sm font-bold tracking-wide text-[#f7eae0] flex items-center gap-1.5">
                      {view.phase === "finished" && (
                        <Trophy className="w-4 h-4 text-[#f4c761]" />
                      )}
                      {view.phase === "finished"
                        ? "Final Standings"
                        : `Hand ${view.handNumber + 1} Summary`}
                    </h3>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#d9c3cf]/75">
                      Low score wins
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {standings.map((p, idx) => {
                      const delta =
                        view.lastRoundDeltas?.[p.id] ??
                        view.roundPoints[p.id] ??
                        0;
                      const total = view.totalScores[p.id] ?? 0;
                      const isWinner =
                        view.phase === "finished" &&
                        view.result?.winners.includes(p.id);
                      const isShooter = view.moonShooterId === p.id;
                      const isMe = effectiveViewerId === p.id;

                      return (
                        <div
                          key={p.id}
                          className={cn(
                            "flex items-center justify-between rounded-xl px-3 py-1.5 border text-xs",
                            isWinner
                              ? "bg-[#d9ab4e]/22 border-[#f4c761]/65 text-amber-50"
                              : isShooter
                                ? "bg-fuchsia-500/18 border-rose-300/45 text-rose-50"
                                : isMe
                                  ? "bg-white/10 border-[#f3c6a5]/30 text-[#f7eae0]"
                                  : "bg-black/28 border-white/10 text-[#e6d9e4]"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-4 text-[11px] font-mono text-white/55">
                              {idx + 1}.
                            </span>
                            <span className="font-semibold truncate">
                              {p.name}
                              {isMe ? " (You)" : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono shrink-0">
                            <span
                              className={cn(
                                "text-[11px]",
                                delta === 0
                                  ? "text-emerald-300"
                                  : delta >= 13
                                    ? "text-rose-300 font-bold"
                                    : "text-amber-200/90"
                              )}
                            >
                              +{delta}
                            </span>
                            <span className="font-bold text-sm w-8 text-right">
                              {total}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {view.phase === "round_end" && (
                    <div className="mt-3.5 flex justify-center">
                      <Button
                        size="md"
                        variant="primary"
                        disabled={!canAct || !nextHandAction}
                        onClick={handleNextHand}
                        className="w-full"
                      >
                        Deal Next Hand
                      </Button>
                    </div>
                  )}
                </motion.div>
              ) : (
                <div className="relative w-[196px] h-[186px] sm:w-[248px] sm:h-[224px] flex items-center justify-center">
                  {/* Soft circular felt emblem */}
                  <div className="absolute inset-3 rounded-full bg-black/18 border border-[#f3c6a5]/20 shadow-[inset_0_0_32px_rgba(0,0,0,0.35)]" />

                  {/* Center Heart / Pass Indicator */}
                  <div className="relative z-10 flex flex-col items-center justify-center pointer-events-none">
                    {view.phase === "passing" ? (
                      <div className="flex flex-col items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#160e2c]/86 border border-[#f3c6a5]/45 backdrop-blur-md shadow-xl">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#f3c6a5]/25 to-rose-400/25 border border-[#f3c6a5]/55 flex items-center justify-center">
                          <PassIcon className="w-4 h-4 text-[#f7d8c0]" />
                        </div>
                        <span className="text-xs font-bold tracking-wide text-[#f7eae0]">
                          {passMeta.short}
                        </span>
                        <span className="text-[10px] font-mono text-[#e8b4a0]/85">
                          {passedCount} / 4 ready
                        </span>
                      </div>
                    ) : view.heartsBroken ? (
                      <motion.div
                        animate={{
                          scale: [1, 1.18, 1],
                          opacity: [0.7, 1, 0.7],
                        }}
                        transition={{
                          duration: pulseDuration,
                          repeat: Infinity,
                          ease: "easeInOut",
                        }}
                        title="Hearts are broken"
                        className="w-10 h-10 rounded-full bg-rose-500/18 border border-rose-400/45 flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.4)]"
                      >
                        <Heart className="w-5 h-5 fill-rose-500 text-rose-300" />
                      </motion.div>
                    ) : (
                      <span className="text-2xl text-[#f3c6a5]/22 font-serif">
                        {SUIT_SYMBOLS.hearts}
                      </span>
                    )}
                  </div>

                  {/* 4 Directional Trick Card Slots */}
                  {(["north", "west", "east", "south"] as const).map((pos) => {
                    const card = trickByPosition[pos];
                    const slide = SLIDE_OFFSETS[pos];
                    const posClass =
                      pos === "north"
                        ? "top-0 left-1/2 -translate-x-1/2"
                        : pos === "south"
                          ? "bottom-0 left-1/2 -translate-x-1/2"
                          : pos === "west"
                            ? "left-0 top-1/2 -translate-y-1/2"
                            : "right-0 top-1/2 -translate-y-1/2";

                    return (
                      <div
                        key={pos}
                        className={cn(
                          "absolute w-14 h-20 rounded-lg border border-dashed border-[#f3c6a5]/20 flex items-center justify-center",
                          posClass
                        )}
                      >
                        <AnimatePresence mode="popLayout">
                          {card && (
                            <motion.div
                              key={card.id}
                              initial={{
                                opacity: 0,
                                x: slide.x,
                                y: slide.y,
                                scale: 0.85,
                              }}
                              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.78 }}
                              transition={{
                                type: "spring",
                                stiffness: 400,
                                damping: 28,
                              }}
                              className="z-20"
                            >
                              <PlayingCard
                                card={card}
                                size="sm"
                                backVariant="navy"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Subtle Last-Trick Caption between tricks */}
              {view.phase === "playing" &&
                view.currentTrick.length === 0 &&
                view.lastTrick &&
                lastTrickWinnerName && (
                  <motion.div
                    key={`lt-${view.lastTrick.trickNumber}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-1 px-3 py-0.5 rounded-full bg-[#130c26]/75 border border-[#e8b4a0]/22 text-[11px] text-[#f2dfe9]"
                  >
                    {lastTrickWinnerName} won trick{" "}
                    {view.lastTrick.trickNumber + 1}
                    {view.lastTrick.points > 0
                      ? ` (+${view.lastTrick.points} pts)`
                      : ""}
                  </motion.div>
                )}
            </div>

            {/* EAST */}
            <div className="flex justify-end sm:justify-center">
              <OpponentSlot
                player={seats.east}
                view={view}
                position="east"
                isActive={
                  (view.phase === "playing" &&
                    view.currentTurnId === seats.east.id) ||
                  (view.phase === "passing" && !view.passedPlayerIds[seats.east.id])
                }
              />
            </div>
          </section>

          {/* BOTTOM: VIEWER BAR, RECEIVED CARDS TAG, FANNED HAND */}
          <section className="relative z-10 w-full px-3 pb-3 sm:px-6 sm:pb-4 flex flex-col items-center gap-2">
            {/* Newly Received Pass Cards Tag */}
            <AnimatePresence>
              {receivedCards.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1b1136]/90 border border-[#f3c6a5]/50 shadow-md text-[11px]"
                >
                  <Sparkles className="w-3 h-3 text-[#f3c6a5]" />
                  <span className="text-[#f5e7de] font-medium">
                    Received from pass:
                  </span>
                  <div className="flex items-center gap-1">
                    {receivedCards.map((c) => (
                      <span
                        key={c.id}
                        className={cn(
                          "px-1.5 py-0.5 rounded bg-[#fffaf0] text-[10px] font-bold leading-none shadow-xs",
                          isRedSuit(c.suit) ? "text-[#b91c1c]" : "text-[#17191e]"
                        )}
                      >
                        {cardLabel(c)}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedReceivedHand(view.handNumber)}
                    aria-label="Dismiss received cards badge"
                    className="text-white/55 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Viewer Status & Pass Action Bar */}
            {effectiveViewerId !== null ? (
              <div className="w-full max-w-3xl flex flex-wrap items-center justify-center sm:justify-between gap-2 rounded-2xl bg-[#160e2c]/84 border border-[#e8b4a0]/28 backdrop-blur-md px-3 py-2 shadow-lg">
                <TableSeat
                  player={seats.south}
                  isActive={southIsActive}
                  compact
                  subtitle={scoreBadgeText(southRound, southTotal)}
                  badge={
                    view.phase === "passing" && hasSubmittedPass
                      ? "Ready"
                      : undefined
                  }
                  className="bg-black/30 border-white/10 py-1 px-2"
                />

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span
                    className={cn(
                      "text-xs font-medium",
                      activeHint
                        ? "text-rose-200"
                        : "text-[#f2e2dc]/90"
                    )}
                  >
                    {activeHint ?? turnPrompt}
                  </span>

                  {canSelectPass && (
                    <div className="flex items-center gap-1.5">
                      {selectedPassIds.length > 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={handleClearPass}
                        >
                          Clear
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={selectedPassIds.length !== 3}
                        onClick={handleConfirmPass}
                      >
                        {selectedPassIds.length === 3 && (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Pass 3 Cards →
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <OpponentSlot
                  player={seats.south}
                  view={view}
                  position="north"
                  isActive={southIsActive}
                />
                <span className="px-3 py-1 rounded-full bg-[#160e2c]/80 border border-[#e8b4a0]/25 text-xs text-[#f2e2dc]/85">
                  Spectating — {view.statusText}
                </span>
              </div>
            )}

            {/* Viewer's Fanned CardHand */}
            {effectiveViewerId !== null && (
              <div className="w-full flex justify-center min-h-[126px] sm:min-h-[138px]">
                {view.myHand.length > 0 ? (
                  <CardHand
                    cards={view.myHand}
                    selectedIds={selectedPassIds}
                    playableIds={
                      canPlay && settings.showHints
                        ? playableCardIds
                        : undefined
                    }
                    size="md"
                    backVariant="navy"
                    fan
                    onCardClick={
                      canSelectPass || (canPlay && playableCardIds.length > 0)
                        ? handleCardClick
                        : undefined
                    }
                  />
                ) : (
                  <div className="flex items-center justify-center text-xs text-[#e8b4a0]/70 italic">
                    {view.phase === "finished"
                      ? "Game complete."
                      : "All cards played."}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
