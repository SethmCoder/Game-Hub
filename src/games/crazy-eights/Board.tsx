"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, RefreshCw, SkipForward, Sparkles, X } from "lucide-react";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { CardHand, OpponentHand } from "@/components/playing-cards/CardHand";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import {
  cardLabel,
  isRedSuit,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  SUITS,
  type Card,
  type Suit,
} from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type {
  CrazyEightsAction,
  CrazyEightsLastAction,
  CrazyEightsPlayAction,
  CrazyEightsPlayerView,
  CrazyEightsView,
} from "./types";

function isPlayAction(
  action: CrazyEightsAction
): action is CrazyEightsPlayAction {
  return action.type === "play";
}

function displayName(
  players: readonly CrazyEightsPlayerView[],
  id: string,
  viewerId: string | null
): string {
  if (viewerId !== null && id === viewerId) return "You";
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function formatLastAction(
  last: CrazyEightsLastAction,
  players: readonly CrazyEightsPlayerView[],
  viewerId: string | null
): string {
  const actor = displayName(players, last.playerId, viewerId);
  if (last.type === "play" && last.card) {
    if (last.card.rank === "8" && last.chosenSuit) {
      return `${actor} played ${cardLabel(last.card)} — switched suit to ${SUIT_NAMES[last.chosenSuit]}!`;
    }
    return `${actor} played ${cardLabel(last.card)}.`;
  }
  if (last.type === "draw") {
    const reshufflePrefix = last.reshuffled ? "Reshuffled stock — " : "";
    if (last.keptTurn) {
      return `${reshufflePrefix}${actor} drew a playable card!`;
    }
    return `${reshufflePrefix}${actor} drew a card.`;
  }
  return `${actor} passed — no playable card.`;
}

function discardTilt(cardId: string, actionCount: number): number {
  let hash = actionCount * 17;
  for (let i = 0; i < cardId.length; i++) {
    hash = (hash * 31 + cardId.charCodeAt(i)) | 0;
  }
  const offset = ((Math.abs(hash) % 9) - 4) * 1.1;
  return offset;
}

function SuitMedallion({
  suit,
  wildActive,
  pulseKey,
  speed,
}: {
  suit: Suit;
  wildActive: boolean;
  pulseKey: string;
  speed: GameBoardProps<CrazyEightsView, CrazyEightsAction>["settings"]["animationSpeed"];
}) {
  const red = isRedSuit(suit);
  const symbol = SUIT_SYMBOLS[suit];
  const name = SUIT_NAMES[suit];

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div className="relative flex items-center justify-center">
        {wildActive && (
          <motion.div
            key={`aura-${pulseKey}`}
            initial={{ opacity: 0.35, scale: 0.92 }}
            animate={{
              opacity: [0.35, 0.85, 0.35],
              scale: [0.96, 1.16, 0.96],
            }}
            transition={{
              duration: animDuration(speed, 1.9),
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="pointer-events-none absolute -inset-2.5 rounded-full bg-[#f4c761]/25 border border-[#f4c761]/70 blur-[2px]"
          />
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={pulseKey}
            initial={{ scale: 0.72, rotate: -16, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            exit={{ scale: 0.78, rotate: 16, opacity: 0 }}
            transition={{
              type: "spring",
              stiffness: 420,
              damping: 24,
            }}
            aria-label={`Active suit: ${name}${wildActive ? " (set by wild 8)" : ""}`}
            className={cn(
              "relative w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] rounded-full flex items-center justify-center",
              "bg-gradient-to-br from-[#fffaf0] via-[#f7ecd7] to-[#e7d3af]",
              "border-2 shadow-[0_10px_28px_rgba(0,0,0,0.48),inset_0_1px_2px_rgba(255,255,255,0.85)]",
              wildActive
                ? "border-[#f4c761] ring-2 ring-[#f4c761]/60 shadow-[0_0_30px_rgba(244,199,97,0.48)]"
                : "border-[#d8b775]/80"
            )}
          >
            <div className="absolute inset-1 rounded-full border border-[#8c6428]/25 pointer-events-none" />
            <span
              className={cn(
                "text-3xl sm:text-4xl leading-none drop-shadow-xs",
                red ? "text-[#b91c1c]" : "text-[#17191e]"
              )}
            >
              {symbol}
            </span>
          </motion.div>
        </AnimatePresence>

        {wildActive && (
          <span className="absolute -top-2.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#d9ab4e] to-[#f4c761] text-[#1a1206] text-[9px] font-bold uppercase tracking-wider shadow-md border border-[#fff2cc]/70">
            <Sparkles className="w-2.5 h-2.5" />
            Wild 8
          </span>
        )}
      </div>

      <div className="flex flex-col items-center leading-tight">
        <span className="text-[11px] font-semibold tracking-wide text-[#f7ecd7]">
          {name}
        </span>
        <span className="text-[9px] uppercase tracking-widest text-[#e6c480]/70">
          Active Suit
        </span>
      </div>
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
}: GameBoardProps<CrazyEightsView, CrazyEightsAction>) {
  const [pendingEightId, setPendingEightId] = useState<string | null>(null);
  const [hintNotice, setHintNotice] = useState<string | null>(null);

  const effectiveViewerId = isSpectator ? null : (viewerId ?? view.viewerId);
  const activeTurn = isMyTurn && canAct && view.phase === "playing";
  const isFinished = view.phase === "finished";

  const playActions = useMemo(
    () => legalActions.filter(isPlayAction),
    [legalActions]
  );

  const drawAction = useMemo(
    () => legalActions.find((a) => a.type === "draw") ?? null,
    [legalActions]
  );

  const passAction = useMemo(
    () => legalActions.find((a) => a.type === "pass") ?? null,
    [legalActions]
  );

  const { playableCardIds, eightCardIds } = useMemo(() => {
    const playableSet = new Set<string>();
    const eightSet = new Set<string>();
    for (const action of playActions) {
      playableSet.add(action.cardId);
      if (action.chosenSuit !== undefined) {
        eightSet.add(action.cardId);
      }
    }
    return {
      playableCardIds: [...playableSet],
      eightCardIds: eightSet,
    };
  }, [playActions]);

  // Derive active wild-8 selection without cascading effects.
  const effectivePendingEightId =
    activeTurn &&
    pendingEightId !== null &&
    eightCardIds.has(pendingEightId)
      ? pendingEightId
      : null;

  // Allow dismissing the suit picker with Escape.
  useEffect(() => {
    if (effectivePendingEightId === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPendingEightId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [effectivePendingEightId]);

  // Order opponents clockwise relative to the viewer.
  const { viewerSeat, opponents } = useMemo(() => {
    if (effectiveViewerId === null) {
      return { viewerSeat: null, opponents: view.players };
    }
    const idx = view.players.findIndex((p) => p.id === effectiveViewerId);
    if (idx === -1) {
      return { viewerSeat: null, opponents: view.players };
    }
    const ordered: CrazyEightsPlayerView[] = [];
    for (let i = 1; i < view.players.length; i++) {
      ordered.push(view.players[(idx + i) % view.players.length]!);
    }
    return { viewerSeat: view.players[idx] ?? null, opponents: ordered };
  }, [effectiveViewerId, view.players]);

  // Count non-8 cards in viewer's remaining hand for the suit picker helper badges.
  const remainingSuitCounts = useMemo(() => {
    const counts: Record<Suit, number> = {
      spades: 0,
      hearts: 0,
      clubs: 0,
      diamonds: 0,
    };
    for (const card of view.myHand) {
      if (card.id === effectivePendingEightId || card.rank === "8") continue;
      counts[card.suit] += 1;
    }
    return counts;
  }, [view.myHand, effectivePendingEightId]);

  const canDraw = Boolean(activeTurn && drawAction);
  const canPass = Boolean(activeTurn && passAction);
  const mustDraw = canDraw && playableCardIds.length === 0;
  const didJustReshuffle = Boolean(view.lastAction?.reshuffled);

  const calloutDuration = animDuration(settings.animationSpeed, 0.24);
  const currentPlayerName = view.currentPlayerId
    ? displayName(view.players, view.currentPlayerId, effectiveViewerId)
    : null;

  const topDiscard = view.topDiscard;
  const topTilt = topDiscard
    ? discardTilt(topDiscard.id, view.actionCount)
    : 0;
  const suitPulseKey = `${view.activeSuit}-${
    view.wildSuitActive ? `w-${topDiscard?.id ?? "none"}` : "n"
  }`;

  function handleCardClick(card: Card) {
    if (!activeTurn) return;
    setHintNotice(null);

    if (!playableCardIds.includes(card.id)) {
      const rankHint =
        topDiscard && !view.wildSuitActive ? ` or ${topDiscard.rank}` : "";
      setHintNotice(
        `Play a ${SUIT_NAMES[view.activeSuit]}${rankHint}, or any 8.`
      );
      return;
    }

    if (eightCardIds.has(card.id)) {
      setPendingEightId((prev) => (prev === card.id ? null : card.id));
      return;
    }

    const match = playActions.find(
      (a) => a.cardId === card.id && a.chosenSuit === undefined
    );
    if (match) {
      setPendingEightId(null);
      onAction(match);
    }
  }

  function handleChooseSuit(suit: Suit) {
    if (!activeTurn || effectivePendingEightId === null) return;
    const match = playActions.find(
      (a) => a.cardId === effectivePendingEightId && a.chosenSuit === suit
    );
    if (match) {
      setPendingEightId(null);
      setHintNotice(null);
      onAction(match);
    }
  }

  function handleDraw() {
    if (!canDraw || !drawAction) return;
    setPendingEightId(null);
    setHintNotice(null);
    onAction(drawAction);
  }

  function handlePass() {
    if (!canPass || !passAction) return;
    setPendingEightId(null);
    setHintNotice(null);
    onAction(passAction);
  }

  const activeHintNotice = activeTurn ? hintNotice : null;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Rosewood-Mahogany Parlor Table Rail */}
      <div
        className={cn(
          "relative w-full max-w-6xl flex-1 min-h-[540px] sm:min-h-[600px] rounded-[28px] sm:rounded-[38px] p-[6px] sm:p-[10px]",
          "bg-gradient-to-b from-[#6b3c33] via-[#4a2621] to-[#2e1513]",
          "shadow-[0_24px_64px_rgba(0,0,0,0.68),inset_0_1px_1px_rgba(255,228,190,0.28)]"
        )}
      >
        {/* Inner Brass Trim + Rich Burgundy Felt Surface */}
        <div
          className={cn(
            "relative w-full h-full rounded-[22px] sm:rounded-[28px] overflow-hidden flex flex-col justify-between",
            "bg-[radial-gradient(ellipse_at_50%_40%,rgba(146,42,68,0.88)_0%,rgba(80,21,37,0.96)_54%,rgba(36,9,17,1)_100%)]",
            "border border-[#e6c480]/30 table-rail"
          )}
        >
          {/* Subtle Parlor Diamond Lattice Motif */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.075] pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern
                id="crazy-eights-damask"
                width="36"
                height="36"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 18 2 L 34 18 L 18 34 L 2 18 Z"
                  fill="none"
                  stroke="#f4d89b"
                  strokeWidth="0.9"
                />
                <circle cx="18" cy="18" r="1.4" fill="#f4d89b" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#crazy-eights-damask)" />
          </svg>

          {/* Soft Gold Oval Inner Rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-8 rounded-[999px] border border-[#f4d89b]/14"
          />

          {/* TOP: Opponents */}
          <section
            aria-label="Opponents"
            className="relative z-10 w-full px-3 pt-3 sm:px-6 sm:pt-4"
          >
            <div className="flex flex-wrap items-start justify-center gap-3 sm:gap-6">
              {opponents.map((opp) => {
                const isOppTurn = view.currentPlayerId === opp.id;
                const revealedPts = view.revealedHandPoints?.[opp.id] ?? null;
                const cardWord = opp.handCount === 1 ? "card" : "cards";

                return (
                  <div
                    key={opp.id}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <TableSeat
                      player={opp}
                      isActive={isOppTurn}
                      compact
                      subtitle={
                        isFinished && revealedPts !== null
                          ? `${revealedPts} ${revealedPts === 1 ? "pt" : "pts"} left`
                          : undefined
                      }
                      badge={
                        opp.handCount === 1 && view.phase === "playing"
                          ? "Last!"
                          : undefined
                      }
                      className={cn(
                        "bg-[#210910]/82",
                        isOppTurn && "border-[#f4c761]"
                      )}
                    >
                      {/* Card Count Pill */}
                      <span
                        title={`${opp.name} has ${opp.handCount} ${cardWord}`}
                        className={cn(
                          "ml-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0",
                          opp.handCount === 1 && view.phase === "playing"
                            ? "bg-amber-400/25 text-amber-100 border-amber-300/60"
                            : "bg-[#f4d89b]/12 text-[#f7ecd7] border-[#e6c480]/30"
                        )}
                      >
                        <Layers className="w-2.5 h-2.5 text-[#e6c480]" />
                        {opp.handCount}
                      </span>
                    </TableSeat>

                    {/* Subtle public memory of suits opponent recently drew on */}
                    {view.phase === "playing" && opp.failedSuits.length > 0 && (
                      <div
                        title={`${opp.name} recently drew on ${opp.failedSuits
                          .map((s) => SUIT_NAMES[s])
                          .join(", ")}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/35 border border-white/10 text-[9px] text-[#e7dccb]/70"
                      >
                        <span className="uppercase tracking-wider">Drew:</span>
                        {opp.failedSuits.map((suit) => (
                          <span
                            key={suit}
                            className={cn(
                              "text-[11px] leading-none",
                              isRedSuit(suit)
                                ? "text-rose-300"
                                : "text-stone-200"
                            )}
                          >
                            {SUIT_SYMBOLS[suit]}
                          </span>
                        ))}
                      </div>
                    )}

                    {opp.handCount > 0 ? (
                      <OpponentHand
                        count={opp.handCount}
                        backVariant="crimson"
                        maxVisible={7}
                        className="mt-0.5"
                      />
                    ) : (
                      <span className="h-14 flex items-center text-[10px] uppercase tracking-wider text-amber-200/75 font-semibold">
                        Empty hand
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* CENTER: Stock Deck, Animated Discard Pile, Active-Suit Medallion */}
          <section className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-4 px-3 sm:px-6 py-2">
            <div className="flex items-center justify-center gap-6 sm:gap-12">
              {/* Stock Pile */}
              <div className="relative flex flex-col items-center">
                {mustDraw && (
                  <motion.div
                    initial={{ opacity: 0.3, scale: 0.94 }}
                    animate={{
                      opacity: [0.3, 0.85, 0.3],
                      scale: [0.97, 1.12, 0.97],
                    }}
                    transition={{
                      duration: animDuration(settings.animationSpeed, 1.6),
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                    className="pointer-events-none absolute -top-2.5 -left-2.5 -right-2.5 bottom-5 rounded-2xl border-2 border-[#f4c761]/85 shadow-[0_0_28px_rgba(244,199,97,0.5)]"
                  />
                )}
                <div
                  className={cn(
                    view.stockCount === 0 &&
                      canDraw &&
                      "rounded-xl ring-2 ring-[#f4c761]/75"
                  )}
                >
                  <CardDeck
                    count={view.stockCount}
                    label={
                      view.stockCount === 0 && view.canReshuffle
                        ? "Reshuffle"
                        : "Stock"
                    }
                    size="md"
                    backVariant="crimson"
                    clickable={canDraw}
                    shuffling={didJustReshuffle}
                    onClick={handleDraw}
                  />
                </div>
              </div>

              {/* Animated Discard Pile */}
              <div className="flex flex-col items-center gap-1.5 select-none">
                <div className="relative w-[72px] h-[104px] sm:w-20 sm:h-[114px] flex items-center justify-center">
                  {/* Subtle felt resting slot */}
                  <div className="absolute inset-0 rounded-xl border border-dashed border-[#f4d89b]/25 bg-black/20" />

                  {/* Fanned previous discard card underneath */}
                  {view.previousDiscard && (
                    <div
                      key={`prev-${view.previousDiscard.id}`}
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none opacity-80"
                      style={{
                        transform: "translate(-10px, 4px) rotate(-8deg)",
                      }}
                    >
                      <PlayingCard
                        card={view.previousDiscard}
                        size="md"
                        backVariant="crimson"
                      />
                    </div>
                  )}

                  {/* Top discard card */}
                  <AnimatePresence mode="popLayout">
                    {topDiscard && (
                      <motion.div
                        key={topDiscard.id}
                        initial={{ opacity: 0, y: -26, scale: 1.08, rotate: topTilt - 8 }}
                        animate={{ opacity: 1, y: 0, scale: 1, rotate: topTilt }}
                        exit={{ opacity: 0, scale: 0.94 }}
                        transition={{
                          type: "spring",
                          stiffness: 400,
                          damping: 28,
                        }}
                        className="relative z-10"
                      >
                        <PlayingCard
                          card={topDiscard}
                          size="md"
                          backVariant="crimson"
                          className={cn(
                            view.wildSuitActive &&
                              "rounded-xl ring-2 ring-[#f4c761]/75 shadow-[0_0_24px_rgba(244,199,97,0.38)]"
                          )}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <span className="absolute -bottom-2 -right-2 z-20 px-1.5 py-0.5 rounded-full bg-[#1a070d]/92 border border-[#e6c480]/30 text-[10px] font-mono font-semibold text-[#f7ecd7] shadow">
                    {view.discardCount}
                  </span>
                </div>
                <span className="text-[11px] uppercase tracking-wider text-white/60 font-medium">
                  Discard
                </span>
              </div>

              {/* Active-Suit Medallion */}
              <SuitMedallion
                suit={view.activeSuit}
                wildActive={view.wildSuitActive}
                pulseKey={suitPulseKey}
                speed={settings.animationSpeed}
              />
            </div>

            {/* Live Action Callout Banner */}
            <div className="min-h-[38px] flex items-center justify-center w-full max-w-md px-2">
              <AnimatePresence mode="wait">
                <motion.div
                  key={
                    view.result
                      ? "callout-over"
                      : activeHintNotice
                        ? `hint-${activeHintNotice}`
                        : view.lastAction
                          ? `act-${view.lastAction.id}`
                          : "callout-start"
                  }
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: calloutDuration, ease: "easeOut" }}
                  className={cn(
                    "rounded-full px-4 py-1.5 border backdrop-blur-md shadow-md text-center text-xs sm:text-[13px] font-medium",
                    view.result
                      ? "bg-[#d9ab4e]/22 border-[#f4c761]/55 text-amber-50"
                      : activeHintNotice
                        ? "bg-rose-950/85 border-rose-300/45 text-rose-100"
                        : view.lastAction?.chosenSuit
                          ? "bg-[#3a1220]/88 border-[#f4c761]/55 text-amber-100"
                          : "bg-[#220911]/78 border-[#e6c480]/22 text-[#f7ecd7]"
                  )}
                >
                  {view.result
                    ? view.result.summary
                    : activeHintNotice
                      ? activeHintNotice
                      : view.lastAction
                        ? formatLastAction(
                            view.lastAction,
                            view.players,
                            effectiveViewerId
                          )
                        : view.statusText}
                </motion.div>
              </AnimatePresence>
            </div>
          </section>

          {/* BOTTOM: Suit Picker Overlay, Viewer Action Bar, Fanned Hand */}
          <section className="relative z-10 w-full px-3 pb-3 sm:px-6 sm:pb-4 flex flex-col items-center gap-2">
            {/* Animated 4-Suit Picker Overlay (when viewer clicks an 8) */}
            <AnimatePresence>
              {effectivePendingEightId !== null && (
                <motion.div
                  key="suit-picker"
                  initial={{ opacity: 0, y: 14, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 28,
                  }}
                  role="dialog"
                  aria-label="Choose a suit for your wild 8"
                  className="w-full max-w-sm rounded-2xl bg-[#1f0810]/94 backdrop-blur-xl border border-[#f4c761]/55 shadow-[0_18px_48px_rgba(0,0,0,0.65),0_0_32px_rgba(244,199,97,0.2)] px-4 py-3"
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#f4c761]" />
                      <span className="text-xs font-semibold tracking-wide text-[#f7ecd7]">
                        Choose New Suit
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingEightId(null)}
                      aria-label="Cancel wild 8 selection"
                      className="p-1 rounded-lg text-[#d8cbb8]/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {SUITS.map((suit) => {
                      const red = isRedSuit(suit);
                      const count = remainingSuitCounts[suit];
                      return (
                        <motion.button
                          key={suit}
                          type="button"
                          whileHover={{ y: -3, scale: 1.04 }}
                          whileTap={{ scale: 0.96 }}
                          onClick={() => handleChooseSuit(suit)}
                          className={cn(
                            "flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-xl cursor-pointer",
                            "bg-gradient-to-b from-[#fffbf2] to-[#efe2c6] border border-[#d9be89]",
                            "hover:ring-2 hover:ring-[#f4c761] hover:shadow-[0_6px_18px_rgba(244,199,97,0.35)] transition-shadow"
                          )}
                        >
                          <span
                            className={cn(
                              "text-2xl leading-none",
                              red ? "text-[#b91c1c]" : "text-[#17191e]"
                            )}
                          >
                            {SUIT_SYMBOLS[suit]}
                          </span>
                          <span className="text-[10px] font-semibold text-[#2d2418]">
                            {SUIT_NAMES[suit]}
                          </span>
                          <span className="text-[9px] font-mono text-[#6b5a42]">
                            {count} in hand
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Viewer Status + Draw / Pass Action Bar */}
            {viewerSeat && (
              <div className="w-full max-w-3xl flex flex-wrap items-center justify-center sm:justify-between gap-2 rounded-2xl bg-[#200810]/80 border border-[#e6c480]/22 backdrop-blur-md px-3 py-2 shadow-lg">
                <div className="flex items-center gap-2 min-w-0">
                  <TableSeat
                    player={viewerSeat}
                    isActive={view.currentPlayerId === viewerSeat.id}
                    compact
                    subtitle={
                      isFinished && view.revealedHandPoints
                        ? `${view.revealedHandPoints[viewerSeat.id] ?? 0} pts left`
                        : `${view.myHand.length} ${
                            view.myHand.length === 1 ? "card" : "cards"
                          }`
                    }
                    className="bg-black/30 border-white/10 py-1 px-2"
                  />
                </div>

                {view.phase === "playing" && (
                  <div className="flex items-center gap-2.5">
                    {activeTurn ? (
                      <>
                        <span className="hidden md:inline text-xs text-[#efe3ce]/85">
                          {effectivePendingEightId !== null
                            ? "Pick a suit above"
                            : view.drawsThisTurn > 0
                              ? "Play your matching card"
                              : mustDraw
                                ? "No match — draw from stock"
                                : canPass
                                  ? "No match & stock empty"
                                  : `Match ${SUIT_NAMES[view.activeSuit]}${
                                      topDiscard && !view.wildSuitActive
                                        ? ` or ${topDiscard.rank}`
                                        : ""
                                    }, or play an 8`}
                        </span>

                        {canDraw && (
                          <Button
                            size="sm"
                            variant={mustDraw ? "primary" : "secondary"}
                            onClick={handleDraw}
                          >
                            {view.stockCount === 0 && view.canReshuffle ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5" />
                                Reshuffle &amp; Draw
                              </>
                            ) : (
                              <>
                                <Layers className="w-3.5 h-3.5" />
                                Draw Card
                              </>
                            )}
                          </Button>
                        )}

                        {canPass && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={handlePass}
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                            Pass Turn
                          </Button>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center gap-2 px-1 text-xs text-[#efe3ce]/80">
                        <span className="w-2 h-2 rounded-full bg-[#f4c761] animate-pulse" />
                        <span>
                          {currentPlayerName
                            ? `Waiting for ${currentPlayerName}…`
                            : view.statusText}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Spectator Pill */}
            {!viewerSeat && view.phase === "playing" && (
              <div className="px-3.5 py-1.5 rounded-full bg-[#200810]/80 border border-[#e6c480]/22 text-xs text-[#efe3ce]/85">
                Spectating — {view.statusText}
              </div>
            )}

            {/* Viewer's Fanned CardHand */}
            {viewerSeat && (
              <div className="w-full flex justify-center min-h-[126px] sm:min-h-[138px]">
                {view.myHand.length > 0 ? (
                  <CardHand
                    cards={view.myHand}
                    selectedIds={
                      effectivePendingEightId !== null
                        ? [effectivePendingEightId]
                        : []
                    }
                    playableIds={
                      activeTurn && settings.showHints
                        ? playableCardIds
                        : undefined
                    }
                    size="md"
                    backVariant="crimson"
                    fan
                    onCardClick={
                      activeTurn && playableCardIds.length > 0
                        ? handleCardClick
                        : undefined
                    }
                  />
                ) : (
                  <div className="flex items-center justify-center text-xs text-amber-200/70 italic">
                    {isFinished
                      ? "Hand cleared!"
                      : "Your hand is empty."}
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
