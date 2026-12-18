"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownUp,
  Layers,
  PlusCircle,
  Send,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { CardHand, OpponentHand } from "@/components/playing-cards/CardHand";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { Button } from "@/components/ui/Button";
import {
  cardLabel,
  sortCards,
  type Card,
} from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { canLayOff, isValidMeld, MAX_STOCK_RECYCLES } from "./engine";
import type {
  RummyAction,
  RummyMeld,
  RummyPlayerView,
  RummyView,
} from "./types";

function getOwnerName(
  players: readonly RummyPlayerView[],
  ownerId: string,
  viewerId: string | null
): string {
  if (viewerId !== null && ownerId === viewerId) return "You";
  return players.find((p) => p.id === ownerId)?.name ?? "Player";
}

function MeldGroup({
  meld,
  ownerName,
  isTargetable,
  isRecent,
  onClick,
}: {
  meld: RummyMeld;
  ownerName: string;
  isTargetable: boolean;
  isRecent: boolean;
  onClick?: () => void;
}) {
  const overlapClass = meld.cards.length >= 6 ? "-ml-8 sm:-ml-9" : "-ml-7 sm:-ml-8";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9 }}
      whileHover={isTargetable ? { y: -4, scale: 1.03 } : undefined}
      whileTap={isTargetable ? { scale: 0.98 } : undefined}
      onClick={isTargetable ? onClick : undefined}
      onKeyDown={
        isTargetable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      role={isTargetable ? "button" : undefined}
      tabIndex={isTargetable ? 0 : undefined}
      aria-label={
        isTargetable
          ? `Lay off selected card onto ${meld.type} (${meld.cards.map(cardLabel).join(" ")})`
          : `${meld.type} by ${ownerName}: ${meld.cards.map(cardLabel).join(" ")}`
      }
      className={cn(
        "relative flex flex-col items-center gap-1 rounded-2xl px-2.5 py-2 border transition-all duration-150 shrink-0",
        isTargetable
          ? "cursor-pointer bg-amber-300/16 border-[#f4c761] ring-2 ring-[#f4c761]/55 shadow-[0_0_24px_rgba(244,199,97,0.38)]"
          : isRecent
            ? "bg-emerald-400/12 border-emerald-300/45 shadow-[0_0_16px_rgba(110,231,183,0.2)]"
            : "bg-black/26 border-[#d6b872]/20"
      )}
    >
      <div className="flex items-center">
        {meld.cards.map((card, idx) => (
          <div
            key={card.id}
            className={cn(idx > 0 && overlapClass, "relative")}
            style={{ zIndex: idx + 1 }}
          >
            <PlayingCard card={card} size="sm" backVariant="crimson" />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-1.5 text-[10px] leading-none">
        <span
          className={cn(
            "px-1.5 py-0.5 rounded-full font-semibold uppercase tracking-wider border",
            isTargetable
              ? "bg-[#f4c761] text-[#171208] border-[#f4c761]"
              : meld.type === "set"
                ? "bg-amber-200/12 text-amber-100/90 border-amber-200/25"
                : "bg-lime-200/12 text-lime-100/90 border-lime-200/25"
          )}
        >
          {isTargetable ? "+ Lay Off" : meld.type}
        </span>
        <span className="text-[#e8dfc8]/60 truncate max-w-[68px]">
          {ownerName}
        </span>
      </div>
    </motion.div>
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
}: GameBoardProps<RummyView, RummyAction>) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<"rank" | "suit">("rank");

  const effectiveViewerId = isSpectator ? null : (viewerId ?? view.viewerId);
  const activeTurn = isMyTurn && canAct && view.phase !== "finished";
  const activeDraw = activeTurn && view.phase === "draw";
  const activePlay = activeTurn && view.phase === "play";

  const drawStockAction = useMemo(
    () => legalActions.find((a) => a.type === "draw_stock") ?? null,
    [legalActions]
  );
  const drawDiscardAction = useMemo(
    () => legalActions.find((a) => a.type === "draw_discard") ?? null,
    [legalActions]
  );

  // Order opponents clockwise relative to the viewer
  const { viewerSeat, opponents } = useMemo(() => {
    if (effectiveViewerId === null) {
      return { viewerSeat: null, opponents: view.players };
    }
    const idx = view.players.findIndex((p) => p.id === effectiveViewerId);
    if (idx === -1) {
      return { viewerSeat: null, opponents: view.players };
    }
    const ordered: RummyPlayerView[] = [];
    for (let i = 1; i < view.players.length; i++) {
      ordered.push(view.players[(idx + i) % view.players.length]);
    }
    return { viewerSeat: view.players[idx], opponents: ordered };
  }, [effectiveViewerId, view.players]);

  const sortedHand = useMemo(
    () => sortCards(view.myHand, sortMode, false),
    [view.myHand, sortMode]
  );

  // Derive valid selection against current hand without setState inside effects
  const effectiveSelectedIds = useMemo(() => {
    if (!activePlay || selectedIds.length === 0) return [];
    const inHand = new Set(view.myHand.map((c) => c.id));
    return selectedIds.filter((id) => inHand.has(id));
  }, [activePlay, selectedIds, view.myHand]);

  const selectedCards = useMemo(() => {
    if (effectiveSelectedIds.length === 0) return [];
    const byId = new Map(view.myHand.map((c) => [c.id, c]));
    const cards: Card[] = [];
    for (const id of effectiveSelectedIds) {
      const card = byId.get(id);
      if (card) cards.push(card);
    }
    return cards;
  }, [effectiveSelectedIds, view.myHand]);

  const validMeldType = useMemo(
    () => (selectedCards.length >= 3 ? isValidMeld(selectedCards) : null),
    [selectedCards]
  );

  const singleSelectedCard =
    selectedCards.length === 1 ? selectedCards[0] : null;

  const matchingLayOffMelds = useMemo(() => {
    if (!activePlay || !singleSelectedCard) return [];
    return view.melds.filter((meld) => canLayOff(singleSelectedCard, meld));
  }, [activePlay, singleSelectedCard, view.melds]);

  const matchingLayOffIds = useMemo(
    () => new Set(matchingLayOffMelds.map((m) => m.id)),
    [matchingLayOffMelds]
  );

  const isBlockedDiscard = Boolean(
    singleSelectedCard &&
      singleSelectedCard.id === view.drawnFromDiscardId &&
      view.myHand.length > 1
  );

  const canDiscardSelected = Boolean(
    activePlay && singleSelectedCard && !isBlockedDiscard
  );

  const canDrawStock = activeDraw && drawStockAction !== null;
  const canDrawDiscard =
    activeDraw && drawDiscardAction !== null && view.discardTop !== null;

  const currentPlayerName = view.currentPlayerId
    ? getOwnerName(view.players, view.currentPlayerId, effectiveViewerId)
    : null;

  const bannerDuration = animDuration(settings.animationSpeed, 0.25);

  function handleToggleCard(card: Card) {
    if (!activePlay) return;
    setSelectedIds((prev) =>
      prev.includes(card.id)
        ? prev.filter((id) => id !== card.id)
        : [...prev, card.id]
    );
  }

  function handleDrawStock() {
    if (!canDrawStock || !drawStockAction) return;
    setSelectedIds([]);
    onAction(drawStockAction);
  }

  function handleDrawDiscard() {
    if (!canDrawDiscard || !drawDiscardAction) return;
    setSelectedIds([]);
    onAction(drawDiscardAction);
  }

  function handleMeldSelected() {
    if (!activePlay || !validMeldType) return;
    onAction({ type: "meld", cardIds: effectiveSelectedIds });
    setSelectedIds([]);
  }

  function handleLayOffOnto(meldId: string) {
    if (!activePlay || !singleSelectedCard) return;
    if (!matchingLayOffIds.has(meldId)) return;
    onAction({
      type: "layoff",
      cardId: singleSelectedCard.id,
      meldId,
    });
    setSelectedIds([]);
  }

  function handleLayOffButton() {
    if (matchingLayOffMelds.length === 0) return;
    handleLayOffOnto(matchingLayOffMelds[0].id);
  }

  function handleDiscardSelected() {
    if (!canDiscardSelected || !singleSelectedCard) return;
    onAction({ type: "discard", cardId: singleSelectedCard.id });
    setSelectedIds([]);
  }

  const hintMessage = useMemo(() => {
    if (!activeTurn) return null;
    if (view.phase === "draw") {
      if (canDrawStock && canDrawDiscard && view.discardTop) {
        return `Draw from the stock or take ${cardLabel(view.discardTop)} from the discard pile.`;
      }
      if (canDrawDiscard && view.discardTop) {
        return `Stock is empty — take ${cardLabel(view.discardTop)} to continue.`;
      }
      return "Draw a card from the stock to begin your turn.";
    }

    if (validMeldType) {
      return `Valid ${validMeldType === "set" ? "Set" : "Run"}! Press Meld Selected to lay it down.`;
    }
    if (isBlockedDiscard) {
      return "You cannot discard the card just drawn from the discard pile this turn (meld or lay it off instead).";
    }
    if (matchingLayOffMelds.length > 0 && singleSelectedCard) {
      return matchingLayOffMelds.length === 1
        ? `${cardLabel(singleSelectedCard)} fits a highlighted meld — click it or press Lay Off.`
        : `${cardLabel(singleSelectedCard)} fits ${matchingLayOffMelds.length} melds — click one to lay off.`;
    }
    if (selectedCards.length === 1 && singleSelectedCard) {
      return `Press Discard to shed ${cardLabel(singleSelectedCard)}, or select more cards to build a meld.`;
    }
    if (selectedCards.length === 2) {
      return "Select at least 1 more card to form a valid 3+ card set or run.";
    }
    if (selectedCards.length >= 3) {
      return "Selected cards must be 3–4 of the same rank or 3+ consecutive of the same suit (Ace low).";
    }
    return "Select 3+ cards to meld, or 1 card to lay off or discard.";
  }, [
    activeTurn,
    view.phase,
    view.discardTop,
    canDrawStock,
    canDrawDiscard,
    validMeldType,
    isBlockedDiscard,
    matchingLayOffMelds.length,
    singleSelectedCard,
    selectedCards.length,
  ]);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Warm Walnut Parlor Rail */}
      <div
        className={cn(
          "relative w-full max-w-6xl flex-1 min-h-[580px] sm:min-h-[640px] rounded-[28px] sm:rounded-[38px] p-[7px] sm:p-[11px]",
          "bg-gradient-to-b from-[#6b482f] via-[#4a301e] to-[#2e1c11]",
          "shadow-[0_26px_68px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,228,184,0.3)]"
        )}
      >
        {/* Brass Inlay Trim + Classic Olive Parlor Baize */}
        <div
          className={cn(
            "relative w-full h-full rounded-[21px] sm:rounded-[27px] overflow-hidden flex flex-col justify-between",
            "felt-olive border border-[#d6b872]/35 table-rail"
          )}
        >
          {/* Subtle woven baize grain */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 felt-grain opacity-75"
          />

          {/* Decorative brass parlor pinstripe */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 sm:inset-5 rounded-[18px] sm:rounded-[22px] border border-[#d6b872]/14"
          />

          {/* TOP: Opponents */}
          <section
            aria-label="Opponents"
            className="relative z-10 w-full px-3 pt-3 sm:px-6 sm:pt-4"
          >
            <div className="flex flex-wrap items-start justify-center gap-3 sm:gap-6">
              {opponents.map((opp) => {
                const isOppTurn = view.currentPlayerId === opp.id;
                const isWinner = Boolean(view.result?.winners.includes(opp.id));
                const cardWord = opp.handCount === 1 ? "card" : "cards";

                return (
                  <div
                    key={opp.id}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <TableSeat
                      player={opp}
                      isActive={isOppTurn}
                      isDealer={view.dealerId === opp.id}
                      compact
                      subtitle={
                        opp.deadwood !== null
                          ? `${opp.handCount} ${cardWord} · ${opp.deadwood} dw`
                          : `${opp.handCount} ${cardWord}`
                      }
                      badge={isWinner ? "Winner" : undefined}
                      className="bg-[#161c10]/82 border-[#d6b872]/20"
                    />
                    {opp.handCount > 0 ? (
                      <OpponentHand
                        count={opp.handCount}
                        backVariant="crimson"
                        maxVisible={7}
                      />
                    ) : (
                      <span className="h-14 flex items-center text-[10px] uppercase tracking-wider text-amber-200/70 font-medium">
                        Went out!
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* CENTER: Stock/Discard + Sort Toggle (Upper) & Table Melds Tray (Lower) */}
          <section className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-3 px-3 sm:px-6 py-2">
            {/* Live Action / Result Ribbon */}
            <div className="w-full max-w-xl flex items-center justify-center min-h-[32px]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={
                    view.result
                      ? "rummy-result"
                      : `rummy-act-${view.actionCount}`
                  }
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: bannerDuration, ease: "easeOut" }}
                  className={cn(
                    "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border backdrop-blur-md text-xs sm:text-[13px] font-medium text-center shadow-md",
                    view.result
                      ? "bg-[#d6b872]/22 border-[#f4c761]/60 text-amber-50"
                      : "bg-[#141a0f]/74 border-[#d6b872]/22 text-[#f0e9d8]"
                  )}
                >
                  {view.result && (
                    <Trophy className="w-3.5 h-3.5 text-[#f4c761] shrink-0" />
                  )}
                  <span>
                    {view.result
                      ? view.result.summary
                      : (view.lastActionText ?? view.statusText)}
                  </span>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Center-Upper: Stock + Discard + Sort Toggle */}
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10">
              {/* Stock Pile */}
              <div className="relative flex flex-col items-center">
                <AnimatePresence>
                  {canDrawStock && (
                    <motion.div
                      key="stock-glow"
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: [0.3, 0.8, 0.3],
                        scale: [0.98, 1.07, 0.98],
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        duration: animDuration(settings.animationSpeed, 1.7),
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="pointer-events-none absolute -inset-2 bottom-5 rounded-2xl border-2 border-[#f4c761]/80 shadow-[0_0_28px_rgba(244,199,97,0.45)]"
                    />
                  )}
                </AnimatePresence>
                <CardDeck
                  count={view.stockCount}
                  label={
                    view.stockCount === 0 && canDrawStock
                      ? "Reshuffle"
                      : canDrawStock
                        ? "Draw Stock"
                        : "Stock"
                  }
                  size="md"
                  backVariant="crimson"
                  clickable={canDrawStock}
                  onClick={handleDrawStock}
                />
                {view.stockRecycles > 0 && (
                  <span className="mt-0.5 text-[10px] font-mono text-[#e5d2a1]/60">
                    Recycle {view.stockRecycles}/{MAX_STOCK_RECYCLES}
                  </span>
                )}
              </div>

              {/* Discard Pile */}
              <div className="relative flex flex-col items-center gap-1.5">
                <div className="relative">
                  <AnimatePresence>
                    {canDrawDiscard && (
                      <motion.div
                        key="discard-glow"
                        initial={{ opacity: 0 }}
                        animate={{
                          opacity: [0.25, 0.72, 0.25],
                          scale: [0.98, 1.06, 0.98],
                        }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: animDuration(settings.animationSpeed, 1.9),
                          repeat: Infinity,
                          ease: "easeInOut",
                        }}
                        className="pointer-events-none absolute -inset-2 rounded-2xl border-2 border-emerald-300/75 shadow-[0_0_24px_rgba(110,231,183,0.38)]"
                      />
                    )}
                  </AnimatePresence>

                  {view.discardTop ? (
                    <div className="relative">
                      <PlayingCard
                        key={view.discardTop.id}
                        card={view.discardTop}
                        size="md"
                        backVariant="crimson"
                        playable={canDrawDiscard}
                        disabled={!canDrawDiscard}
                        onClick={canDrawDiscard ? handleDrawDiscard : undefined}
                      />
                      <span className="absolute -bottom-2 -right-2 px-1.5 py-0.5 rounded-full bg-[#0d0e11]/90 border border-white/20 text-[10px] font-mono font-semibold text-[#f5f0e6] shadow">
                        {view.discardCount}
                      </span>
                    </div>
                  ) : (
                    <div className="w-[72px] h-[104px] sm:w-20 sm:h-[114px] rounded-xl border-2 border-dashed border-[#d6b872]/25 bg-black/15 flex items-center justify-center text-xs text-[#e8dfc8]/40 font-medium">
                      Empty
                    </div>
                  )}
                </div>
                <span className="text-[11px] uppercase tracking-wider text-white/60 font-medium">
                  {canDrawDiscard ? "Take Discard" : "Discard"}
                </span>
              </div>

              {/* Sort Toggle */}
              {viewerSeat && (
                <div className="flex flex-col items-center gap-1.5 sm:ml-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSortMode((m) => (m === "rank" ? "suit" : "rank"))
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer",
                      "bg-[#161c10]/78 text-[#f0e6ce] border-[#d6b872]/30 hover:border-[#f4c761]/65 hover:bg-[#1e2616]/90 shadow-sm"
                    )}
                    title="Toggle hand sort order"
                  >
                    <ArrowDownUp className="w-3.5 h-3.5 text-[#d6b872]" />
                    <span>Sort: {sortMode === "rank" ? "Rank" : "Suit"}</span>
                  </button>
                  <span className="text-[10px] text-[#e8dfc8]/45">
                    Ace low (A–K)
                  </span>
                </div>
              )}
            </div>

            {/* Center-Lower: Table Melds Tray */}
            <div className="w-full max-w-5xl rounded-2xl bg-[#11170d]/52 border border-[#d6b872]/20 backdrop-blur-xs px-3 py-2.5 sm:px-4 sm:py-3 shadow-inner">
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-semibold text-[#d6b872]/85">
                  <Layers className="w-3 h-3" />
                  Table Melds
                </span>
                <span className="text-[10px] font-mono text-[#e8dfc8]/50">
                  {view.melds.length}{" "}
                  {view.melds.length === 1 ? "meld" : "melds"}
                </span>
              </div>

              {view.melds.length === 0 ? (
                <div className="min-h-[82px] flex items-center justify-center text-xs text-[#e8dfc8]/40 italic text-center">
                  No melds on the table yet — lay down 3–4 of a kind or 3+ suited
                  cards in sequence.
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 max-h-[168px] overflow-y-auto py-0.5">
                  <AnimatePresence initial={false}>
                    {view.melds.map((meld) => (
                      <MeldGroup
                        key={meld.id}
                        meld={meld}
                        ownerName={getOwnerName(
                          view.players,
                          meld.ownerId,
                          effectiveViewerId
                        )}
                        isTargetable={matchingLayOffIds.has(meld.id)}
                        isRecent={view.lastMeldId === meld.id}
                        onClick={() => handleLayOffOnto(meld.id)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </section>

          {/* BOTTOM: Viewer Info, Contextual Action Bar, and Multi-Select CardHand */}
          <section className="relative z-10 w-full px-3 pb-3 sm:px-6 sm:pb-4 flex flex-col items-center gap-2">
            {/* Contextual Action Bar */}
            {viewerSeat && view.phase !== "finished" && (
              <div className="w-full max-w-4xl flex flex-col items-center gap-1.5">
                <div className="w-full flex flex-wrap items-center justify-center sm:justify-between gap-2 rounded-2xl bg-[#13190e]/84 border border-[#d6b872]/26 backdrop-blur-md px-3 py-2 shadow-lg">
                  {/* Left: Viewer Seat & Deadwood Pill */}
                  <div className="flex items-center gap-2">
                    <TableSeat
                      player={viewerSeat}
                      isActive={view.currentPlayerId === viewerSeat.id}
                      isDealer={view.dealerId === viewerSeat.id}
                      compact
                      subtitle={`${view.myHand.length} ${view.myHand.length === 1 ? "card" : "cards"}`}
                      className="bg-black/35 border-[#d6b872]/20"
                    />
                    <span
                      title="Total deadwood points currently in your hand (A=1, 2–10=face, J/Q/K=10)"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#d6b872]/14 border border-[#d6b872]/35 text-[11px] font-mono font-semibold text-[#f3dfb0]"
                    >
                      Deadwood: {view.myDeadwood}
                    </span>
                  </div>

                  {/* Right: Phase-specific Controls */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {activeDraw ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!canDrawStock}
                          onClick={handleDrawStock}
                        >
                          Draw Stock
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!canDrawDiscard}
                          onClick={handleDrawDiscard}
                          className={cn(
                            canDrawDiscard &&
                              "border-emerald-300/35 hover:border-emerald-300/60"
                          )}
                        >
                          {view.discardTop
                            ? `Take ${cardLabel(view.discardTop)}`
                            : "Take Discard"}
                        </Button>
                      </>
                    ) : activePlay ? (
                      <>
                        {effectiveSelectedIds.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedIds([])}
                            className="px-2 text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                            Clear
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant={validMeldType ? "primary" : "secondary"}
                          disabled={!validMeldType}
                          onClick={handleMeldSelected}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Meld Selected</span>
                          {validMeldType && (
                            <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#171208]/25 text-[#171208] text-[10px] font-bold uppercase tracking-wide leading-none">
                              {validMeldType === "set" ? "Set!" : "Run!"}
                            </span>
                          )}
                        </Button>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={matchingLayOffMelds.length === 0}
                          onClick={handleLayOffButton}
                          className={cn(
                            matchingLayOffMelds.length > 0 &&
                              "border-[#f4c761]/60 bg-amber-300/18 text-amber-50 hover:bg-amber-300/28"
                          )}
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Lay Off</span>
                        </Button>

                        <Button
                          size="sm"
                          variant={
                            canDiscardSelected &&
                            !validMeldType &&
                            matchingLayOffMelds.length === 0
                              ? "primary"
                              : "outline"
                          }
                          disabled={!canDiscardSelected}
                          onClick={handleDiscardSelected}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {singleSelectedCard
                              ? `Discard ${cardLabel(singleSelectedCard)}`
                              : "Discard"}
                          </span>
                        </Button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 px-2 py-1 text-xs text-[#e8dfc8]/80">
                        <span className="w-2 h-2 rounded-full bg-[#d6b872] animate-pulse" />
                        <span>
                          {currentPlayerName
                            ? `Waiting for ${currentPlayerName}…`
                            : view.statusText}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Hint Message */}
                {settings.showHints && hintMessage && (
                  <p className="text-[11px] sm:text-xs text-[#f0e5c8]/80 text-center px-3">
                    {hintMessage}
                  </p>
                )}
              </div>
            )}

            {/* Finished Footer Bar */}
            {viewerSeat && view.phase === "finished" && (
              <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-1.5 rounded-full bg-[#13190e]/80 border border-[#d6b872]/35 text-xs text-[#f3e6c4]">
                <span className="font-semibold">
                  {view.result?.winners.includes(viewerSeat.id)
                    ? "Victory!"
                    : "Hand Complete"}
                </span>
                <span className="text-[#d6b872]/50">·</span>
                <span className="font-mono">
                  Your deadwood: {view.myDeadwood}
                </span>
                <span className="text-[#d6b872]/50">·</span>
                <span className="font-mono">
                  Score: {view.scores[viewerSeat.id] ?? 0} pts
                </span>
              </div>
            )}

            {/* Spectator Pill */}
            {!viewerSeat && view.phase !== "finished" && (
              <div className="px-3.5 py-1.5 rounded-full bg-[#13190e]/78 border border-[#d6b872]/25 text-xs text-[#f0e5c8]/80">
                Spectating — {view.statusText}
              </div>
            )}

            {/* Viewer's Multi-Select Fanned Hand */}
            {viewerSeat && (
              <div className="w-full flex justify-center min-h-[126px] sm:min-h-[138px]">
                {sortedHand.length > 0 ? (
                  <CardHand
                    cards={sortedHand}
                    selectedIds={effectiveSelectedIds}
                    size="md"
                    backVariant="crimson"
                    fan
                    onCardClick={activePlay ? handleToggleCard : undefined}
                  />
                ) : (
                  <div className="flex items-center justify-center text-xs text-amber-100/60 italic">
                    {view.phase === "finished"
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
