"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  RANK_ORDER_ACE_HIGH,
  rankDisplay,
  rankPlural,
  type Card,
} from "@/lib/game-engine/cards";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { ChipStackBadge } from "@/components/playing-cards/PokerChip";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Sparkles, Trophy, Play } from "lucide-react";
import type {
  PokerAction,
  PokerActionStatus,
  PokerPlayerView,
  PokerView,
} from "./types";

/**
 * Desktop percentage coordinates (left%, top%) around the oval poker rail
 * for 1..5 opponents ordered clockwise starting left of the bottom viewer seat.
 */
const OPPONENT_POSITIONS: Record<number, { left: string; top: string; betDir: "down" | "right" | "left" }[]> = {
  1: [{ left: "50%", top: "6%", betDir: "down" }],
  2: [
    { left: "26%", top: "10%", betDir: "down" },
    { left: "74%", top: "10%", betDir: "down" },
  ],
  3: [
    { left: "10%", top: "42%", betDir: "right" },
    { left: "50%", top: "5%", betDir: "down" },
    { left: "90%", top: "42%", betDir: "left" },
  ],
  4: [
    { left: "10%", top: "46%", betDir: "right" },
    { left: "30%", top: "7%", betDir: "down" },
    { left: "70%", top: "7%", betDir: "down" },
    { left: "90%", top: "46%", betDir: "left" },
  ],
  5: [
    { left: "9%", top: "50%", betDir: "right" },
    { left: "22%", top: "10%", betDir: "down" },
    { left: "50%", top: "4%", betDir: "down" },
    { left: "78%", top: "10%", betDir: "down" },
    { left: "91%", top: "50%", betDir: "left" },
  ],
  6: [
    { left: "50%", top: "94%", betDir: "down" },
    { left: "9%", top: "50%", betDir: "right" },
    { left: "22%", top: "10%", betDir: "down" },
    { left: "50%", top: "4%", betDir: "down" },
    { left: "78%", top: "10%", betDir: "down" },
    { left: "91%", top: "50%", betDir: "left" },
  ],
};

function preflopHintLabel(cards: readonly Card[] | null): string | null {
  if (!cards || cards.length !== 2) return null;
  const [a, b] = cards;
  const ra = RANK_ORDER_ACE_HIGH[a.rank];
  const rb = RANK_ORDER_ACE_HIGH[b.rank];
  const hi = ra >= rb ? a : b;
  const lo = ra >= rb ? b : a;
  if (hi.rank === lo.rank) {
    return `Pocket ${rankPlural(hi.rank)}`;
  }
  const suited = a.suit === b.suit ? "Suited" : "Offsuit";
  return `${rankDisplay(hi.rank)}–${rankDisplay(lo.rank)} ${suited}`;
}

function statusPillClasses(status: PokerActionStatus, busted: boolean): string {
  if (busted) return "bg-stone-800/80 text-stone-400 border-stone-600/40";
  switch (status) {
    case "win":
      return "bg-amber-400/25 text-amber-200 border-amber-300/60";
    case "all_in":
      return "bg-rose-600/35 text-rose-100 border-rose-400/60";
    case "raise":
    case "bet":
      return "bg-amber-500/20 text-amber-100 border-amber-400/40";
    case "call":
      return "bg-sky-500/20 text-sky-100 border-sky-400/40";
    case "check":
      return "bg-emerald-500/20 text-emerald-100 border-emerald-400/40";
    case "fold":
      return "bg-black/45 text-white/45 border-white/10";
    case "sb":
    case "bb":
      return "bg-white/10 text-white/75 border-white/15";
    default:
      return "";
  }
}

function BetPill({ amount, className }: { amount: number; className?: string }) {
  if (amount <= 0) return null;
  return (
    <motion.div
      key={amount}
      initial={{ scale: 0.75, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 450, damping: 26 }}
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/65 border border-amber-300/45 shadow-md backdrop-blur-sm",
        className
      )}
    >
      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-dashed border-amber-950 shrink-0" />
      <span className="font-mono text-[11px] font-bold text-amber-100">
        ${amount.toLocaleString()}
      </span>
    </motion.div>
  );
}

interface OpponentSeatCardProps {
  seat: SeatConfig;
  player: PokerPlayerView;
  winningCardIds: ReadonlySet<string>;
  isShowdown: boolean;
  compact?: boolean;
  betDir?: "down" | "right" | "left";
}

function OpponentSeatCard({
  seat,
  player,
  winningCardIds,
  isShowdown,
  compact = false,
  betDir = "down",
}: OpponentSeatCardProps) {
  const revealed = player.holeCards !== null && player.holeCards.length > 0;
  const showFaceDown = !revealed && player.holeCardCount > 0 && !player.busted;
  const isWinner = player.winningsThisHand > 0 && isShowdown;
  const badgeText = player.busted
    ? "Out"
    : player.lastActionLabel ?? (player.folded ? "Fold" : undefined);

  const cardSize = compact ? "xs" : revealed ? "sm" : "xs";

  return (
    <div
      className={cn(
        "relative flex flex-col items-center gap-1 select-none",
        player.busted && "opacity-45"
      )}
    >
      {/* Hole cards */}
      {(revealed || showFaceDown) && (
        <div
          className={cn(
            "flex items-center justify-center -mb-2.5 z-10",
            player.folded && "opacity-45 grayscale"
          )}
        >
          {revealed
            ? player.holeCards!.map((card, i) => (
                <div
                  key={card.id}
                  className={cn(i > 0 && "-ml-2.5")}
                  style={{
                    transform: `rotate(${i === 0 ? -5 : 5}deg)`,
                  }}
                >
                  <PlayingCard
                    card={card}
                    size={cardSize}
                    backVariant="crimson"
                    selected={isShowdown && winningCardIds.has(card.id)}
                    dimmed={
                      isShowdown &&
                      winningCardIds.size > 0 &&
                      !isWinner &&
                      !winningCardIds.has(card.id)
                    }
                  />
                </div>
              ))
            : Array.from({ length: player.holeCardCount }).map((_, i) => (
                <div
                  key={i}
                  className={cn(i > 0 && "-ml-3.5")}
                  style={{
                    transform: `rotate(${i === 0 ? -6 : 6}deg)`,
                  }}
                >
                  <PlayingCard faceDown size="xs" backVariant="crimson" />
                </div>
              ))}
        </div>
      )}

      {/* Seat plate */}
      <TableSeat
        player={seat}
        isActive={player.isActive}
        isDealer={player.isDealer}
        isFolded={player.folded && !player.busted}
        subtitle={`$${player.chips.toLocaleString()}`}
        compact={compact}
        className={cn(
          "min-w-[132px] sm:min-w-[148px] justify-between",
          isWinner &&
            "border-amber-300 shadow-[0_0_26px_rgba(244,199,97,0.45)] ring-1 ring-amber-300/50"
        )}
      >
        {badgeText && (
          <span
            className={cn(
              "ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wide border shrink-0 whitespace-nowrap",
              statusPillClasses(player.lastAction, player.busted)
            )}
          >
            {badgeText}
          </span>
        )}
      </TableSeat>

      {/* Showdown hand rank caption */}
      {isShowdown && player.handEval && !player.folded && (
        <span
          className={cn(
            "px-2 py-0.5 rounded-full text-[10px] font-medium border backdrop-blur-sm max-w-[175px] truncate",
            isWinner
              ? "bg-amber-400/20 text-amber-100 border-amber-300/50"
              : "bg-black/50 text-white/75 border-white/15"
          )}
          title={player.handEval.label}
        >
          {player.handEval.categoryName}
        </span>
      )}

      {/* Current street bet pill */}
      {player.currentBet > 0 && !compact && (
        <div
          className={cn(
            "absolute z-20 pointer-events-none",
            betDir === "down" && "top-full mt-1.5 left-1/2 -translate-x-1/2",
            betDir === "right" && "left-full ml-2 top-1/2 -translate-y-1/2",
            betDir === "left" && "right-full mr-2 top-1/2 -translate-y-1/2"
          )}
        >
          <BetPill amount={player.currentBet} />
        </div>
      )}
      {player.currentBet > 0 && compact && (
        <BetPill amount={player.currentBet} className="mt-0.5" />
      )}
    </div>
  );
}

export default function Board({
  view,
  viewerId,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<PokerView, PokerAction>) {
  const effectiveViewerId =
    !isSpectator && viewerId && view.pokerPlayers[viewerId] ? viewerId : null;

  const seatMap = useMemo(() => {
    const map = new Map<string, SeatConfig>();
    for (const s of view.players) map.set(s.id, s);
    return map;
  }, [view.players]);

  // Rotate seats clockwise so the viewer sits at index 0 (bottom)
  const { viewerPlayer, viewerSeat, opponents } = useMemo(() => {
    const order = view.seatOrder;
    const anchor = effectiveViewerId ?? order[0] ?? "";
    const anchorIdx = Math.max(0, order.indexOf(anchor));
    const rotated = [
      ...order.slice(anchorIdx),
      ...order.slice(0, anchorIdx),
    ];

    if (effectiveViewerId) {
      const opps = rotated
        .slice(1)
        .map((id) => ({
          seat: seatMap.get(id)!,
          player: view.pokerPlayers[id],
        }))
        .filter((o) => Boolean(o.seat) && Boolean(o.player));
      return {
        viewerPlayer: view.pokerPlayers[effectiveViewerId],
        viewerSeat: seatMap.get(effectiveViewerId) ?? null,
        opponents: opps,
      };
    }

    // Spectator: show everyone around the table
    const opps = rotated
      .map((id) => ({
        seat: seatMap.get(id)!,
        player: view.pokerPlayers[id],
      }))
      .filter((o) => Boolean(o.seat) && Boolean(o.player));
    return {
      viewerPlayer: null,
      viewerSeat: null,
      opponents: opps,
    };
  }, [view.seatOrder, view.pokerPlayers, effectiveViewerId, seatMap]);

  const winningCardSet = useMemo(
    () => new Set(view.winningCardIds),
    [view.winningCardIds]
  );

  const isShowdown = view.phase === "showdown" || view.phase === "finished";

  // Legal action lookups
  const hasFold = legalActions.some((a) => a.type === "fold");
  const hasCheck = legalActions.some((a) => a.type === "check");
  const hasCall = legalActions.some((a) => a.type === "call");
  const hasAllIn = legalActions.some((a) => a.type === "all_in");
  const hasNextHand = legalActions.some((a) => a.type === "next_hand");
  const hasBet = legalActions.some((a) => a.type === "bet");
  const hasRaise = legalActions.some((a) => a.type === "raise");
  const isOpeningBet = view.currentBet === 0;
  const canWager = (hasBet || hasRaise) && view.minBetOrRaiseTo > 0;
  const minWager = view.minBetOrRaiseTo;
  const maxWager = view.maxBetOrRaiseTo;
  const showSlider = canWager && minWager < maxWager;

  const [wagerAmount, setWagerAmount] = useState<number>(minWager);

  // Sync slider whenever turn / min / max changes
  useEffect(() => {
    if (canWager) {
      setWagerAmount((prev) => {
        if (prev < minWager || prev > maxWager) return minWager;
        return prev;
      });
    }
  }, [canWager, minWager, maxWager, view.turnNumber]);

  const clampedWager = Math.max(minWager, Math.min(maxWager, Math.round(wagerAmount)));
  const sliderStep =
    maxWager - minWager <= 20
      ? 1
      : view.config.smallBlind >= 5
        ? 5
        : 1;

  const toCall = viewerPlayer
    ? Math.max(0, view.currentBet - viewerPlayer.currentBet)
    : view.toCall;
  const isShortCallAllIn = Boolean(viewerPlayer && toCall > 0 && viewerPlayer.chips <= toCall);
  const allInTotal = viewerPlayer ? viewerPlayer.currentBet + viewerPlayer.chips : 0;

  const potAfterCall = view.pot + toCall;
  const halfPotTarget = Math.max(
    minWager,
    Math.min(maxWager, Math.round(view.currentBet + potAfterCall * 0.5))
  );
  const fullPotTarget = Math.max(
    minWager,
    Math.min(maxWager, Math.round(view.currentBet + potAfterCall))
  );

  function submitWager(amount: number) {
    if (!canAct || !canWager) return;
    const clamped = Math.max(minWager, Math.min(maxWager, Math.round(amount)));
    if (clamped >= maxWager && hasAllIn) {
      onAction({ type: "all_in" });
      return;
    }
    onAction({
      type: isOpeningBet ? "bet" : "raise",
      amount: clamped,
    });
  }

  const viewerHint =
    settings.showHints && viewerPlayer && !viewerPlayer.folded && !viewerPlayer.busted
      ? view.viewerHandEval?.label ??
        (view.phase === "preflop" ? preflopHintLabel(viewerPlayer.holeCards) : null)
      : null;

  const displayAwards = view.potAwards.filter(
    (a) => a.potLabel !== "Uncalled Bet"
  );

  const dealStepDelay = animDuration(settings.animationSpeed, 0.08);
  const desktopCoords =
    OPPONENT_POSITIONS[Math.min(6, Math.max(1, opponents.length))] ??
    OPPONENT_POSITIONS[1];

  const streetLabel =
    view.phase === "preflop"
      ? "Pre-Flop"
      : view.phase === "flop"
        ? "Flop"
        : view.phase === "turn"
          ? "Turn"
          : view.phase === "river"
            ? "River"
            : view.phase === "showdown"
              ? "Showdown"
              : "Final";

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full max-w-[1280px] mx-auto px-2.5 sm:px-6 py-2 sm:py-3 gap-2 select-none">
      {/* Mobile Opponents Row (< md) */}
      <div className="flex md:hidden flex-wrap items-start justify-center gap-2 pt-1">
        {opponents.map(({ seat, player }) => (
          <OpponentSeatCard
            key={seat.id}
            seat={seat}
            player={player}
            winningCardIds={winningCardSet}
            isShowdown={isShowdown}
            compact
          />
        ))}
      </div>

      {/* Main Oval Poker Table Stage */}
      <div className="relative flex-1 min-h-[250px] sm:min-h-[340px] flex items-center justify-center my-auto md:py-10 md:px-14">
        {/* Desktop Positioned Opponents around the rim */}
        <div className="hidden md:block absolute inset-0 pointer-events-none z-20">
          {opponents.slice(0, 6).map(({ seat, player }, idx) => {
            const pos = desktopCoords[idx];
            if (!pos) return null;
            return (
              <div
                key={seat.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto"
                style={{ left: pos.left, top: pos.top }}
              >
                <OpponentSeatCard
                  seat={seat}
                  player={player}
                  winningCardIds={winningCardSet}
                  isShowdown={isShowdown}
                  betDir={pos.betDir}
                />
              </div>
            );
          })}
        </div>

        {/* Mahogany + Brass Outer Rim */}
        <div
          className={cn(
            "relative w-full max-w-[860px] h-full min-h-[235px] sm:min-h-[300px] md:min-h-[330px] max-h-[430px]",
            "rounded-[52px] sm:rounded-[120px] md:rounded-[999px]",
            "p-2.5 sm:p-4 md:p-5",
            "bg-gradient-to-b from-[#5c3018] via-[#3b1c0c] to-[#210e05]",
            "ring-1 ring-[#d9ab4e]/45",
            "shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_2px_4px_rgba(255,222,168,0.22),inset_0_-6px_14px_rgba(0,0,0,0.65)]"
          )}
        >
          {/* Inner Emerald Oval Felt */}
          <div
            className={cn(
              "relative w-full h-full rounded-[42px] sm:rounded-[104px] md:rounded-[999px]",
              "bg-[radial-gradient(ellipse_at_50%_42%,#1c7c54_0%,#0e4f36_58%,#062c1d_100%)]",
              "shadow-[inset_0_10px_36px_rgba(0,0,0,0.6),inset_0_0_0_2px_rgba(0,0,0,0.35)]",
              "flex flex-col items-center justify-center gap-2.5 sm:gap-3.5 px-3 sm:px-10 py-4 sm:py-6 overflow-hidden"
            )}
          >
            {/* Subtle Felt Grain */}
            <div className="absolute inset-0 felt-grain opacity-75 pointer-events-none" />

            {/* Subtle Gold Inner Rail Line */}
            <div className="absolute inset-3 sm:inset-5 rounded-[34px] sm:rounded-[92px] md:rounded-[999px] border border-[#f4c761]/22 pointer-events-none" />

            {/* Hand & Blinds Pill */}
            <div className="relative z-10 flex items-center gap-2 text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-amber-100/60 font-medium">
              <span>Hand #{view.handNumber}</span>
              <span className="w-1 h-1 rounded-full bg-amber-300/40" />
              <span>{streetLabel}</span>
              <span className="w-1 h-1 rounded-full bg-amber-300/40" />
              <span className="font-mono">
                ${view.config.smallBlind}/${view.config.bigBlind}
              </span>
            </div>

            {/* Pot & Side Pots */}
            <div className="relative z-10 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <ChipStackBadge amount={view.pot} label="Pot" />
              {view.sidePots.length > 1 && Object.values(view.pokerPlayers).some((p) => p.allIn) && (
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {view.sidePots.map((sp) => (
                    <span
                      key={sp.label}
                      className="px-2 py-0.5 rounded-full bg-black/45 border border-amber-300/25 text-[10px] font-mono text-amber-100/85"
                    >
                      {sp.label}: ${sp.amount.toLocaleString()}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 5 Community Card Slots */}
            <div className="relative z-10 flex items-center justify-center gap-1.5 sm:gap-2.5">
              {Array.from({ length: 5 }).map((_, idx) => {
                const card = view.communityCards[idx];
                const isWinningCard = card ? winningCardSet.has(card.id) : false;
                const delay =
                  idx < 3 ? idx * dealStepDelay : 0.04;

                return (
                  <div
                    key={idx}
                    className="w-14 h-20 sm:w-[72px] sm:h-[104px] md:w-20 md:h-[114px] rounded-lg sm:rounded-xl border border-dashed border-[#f4c761]/22 bg-black/15 flex items-center justify-center shrink-0"
                  >
                    <AnimatePresence mode="wait">
                      {card && (
                        <PlayingCard
                          key={card.id}
                          card={card}
                          size="md"
                          backVariant="crimson"
                          delay={delay}
                          selected={isShowdown && isWinningCard}
                          dimmed={
                            isShowdown &&
                            view.reachedShowdown &&
                            winningCardSet.size > 0 &&
                            !isWinningCard
                          }
                          className="w-full h-full sm:w-full sm:h-full"
                        />
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {/* Last Action Log Line (or Showdown Banner) */}
            <AnimatePresence mode="wait">
              {view.phase === "showdown" && displayAwards.length > 0 ? (
                <motion.div
                  key={`showdown-${view.handNumber}`}
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="relative z-10 flex flex-col sm:flex-row items-center gap-2 sm:gap-3 px-3.5 py-2 rounded-2xl bg-black/70 border border-amber-300/45 shadow-xl backdrop-blur-md max-w-full"
                >
                  <div className="flex items-center gap-2 min-w-0 text-center sm:text-left">
                    <Trophy className="w-4 h-4 text-amber-300 shrink-0 hidden sm:block" />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      {displayAwards.map((award) => {
                        const names = award.winnerIds
                          .map((id) => view.pokerPlayers[id]?.name ?? "Player")
                          .join(" & ");
                        return (
                          <div
                            key={`${award.potLabel}-${award.winnerIds.join("-")}`}
                            className="text-xs sm:text-sm text-[#f5f0e6] leading-tight"
                          >
                            {displayAwards.length > 1 && (
                              <span className="text-[10px] uppercase tracking-wider text-amber-300/80 mr-1.5">
                                {award.potLabel}:
                              </span>
                            )}
                            <span className="font-semibold text-amber-200">
                              {names}
                            </span>{" "}
                            <span className="font-mono text-emerald-300 font-semibold">
                              +${award.amount.toLocaleString()}
                            </span>
                            {award.handLabel ? (
                              <span className="text-white/75 text-xs ml-1.5">
                                — {award.handLabel}
                              </span>
                            ) : (
                              <span className="text-white/60 text-xs ml-1.5">
                                — Opponents folded
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {canAct && hasNextHand ? (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => onAction({ type: "next_hand" })}
                      className="shrink-0 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Deal Next Hand
                    </Button>
                  ) : (
                    <span className="text-[11px] text-amber-200/70 italic shrink-0">
                      Next hand...
                    </span>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key={view.lastActionText}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="relative z-10 px-3 py-1 rounded-full bg-black/35 border border-white/10 text-[11px] sm:text-xs text-amber-50/85 max-w-full truncate"
                  title={view.lastActionText}
                >
                  {view.lastActionText}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Bottom Viewer Area */}
      {viewerPlayer && viewerSeat ? (
        <div className="shrink-0 flex flex-col lg:flex-row items-center justify-center lg:justify-between gap-2.5 sm:gap-4 rounded-2xl bg-black/38 border border-white/10 backdrop-blur-md px-3 sm:px-5 py-2.5 sm:py-3 shadow-2xl">
          {/* Left: Viewer Cards + Seat + Live Hand Rank */}
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="relative flex items-center -my-3 sm:-my-5">
              {viewerPlayer.holeCards && viewerPlayer.holeCards.length > 0 ? (
                viewerPlayer.holeCards.map((card, i) => (
                  <div
                    key={card.id}
                    className={cn(i > 0 && "-ml-3 sm:-ml-4")}
                    style={{
                      transform: `rotate(${i === 0 ? -5 : 5}deg)`,
                    }}
                  >
                    <PlayingCard
                      card={card}
                      size="md"
                      backVariant="crimson"
                      selected={isShowdown && winningCardSet.has(card.id)}
                      dimmed={
                        viewerPlayer.folded ||
                        (isShowdown &&
                          view.reachedShowdown &&
                          winningCardSet.size > 0 &&
                          viewerPlayer.winningsThisHand === 0 &&
                          !winningCardSet.has(card.id))
                      }
                      className="sm:w-[82px] sm:h-[118px]"
                    />
                  </div>
                ))
              ) : (
                <div className="flex items-center opacity-35">
                  <PlayingCard faceDown size="sm" backVariant="crimson" />
                  <PlayingCard
                    faceDown
                    size="sm"
                    backVariant="crimson"
                    className="-ml-3"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <TableSeat
                  player={viewerSeat}
                  isActive={viewerPlayer.isActive}
                  isDealer={viewerPlayer.isDealer}
                  isFolded={viewerPlayer.folded && !viewerPlayer.busted}
                  subtitle={`$${viewerPlayer.chips.toLocaleString()}`}
                  className={cn(
                    "bg-black/50 py-1.5",
                    isShowdown &&
                      viewerPlayer.winningsThisHand > 0 &&
                      "border-amber-300 shadow-[0_0_20px_rgba(244,199,97,0.4)]"
                  )}
                >
                  {viewerPlayer.lastActionLabel && (
                    <span
                      className={cn(
                        "ml-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border shrink-0",
                        statusPillClasses(
                          viewerPlayer.lastAction,
                          viewerPlayer.busted
                        )
                      )}
                    >
                      {viewerPlayer.lastActionLabel}
                    </span>
                  )}
                </TableSeat>
                <BetPill amount={viewerPlayer.currentBet} />
              </div>

              {viewerHint && (
                <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-300/35 text-[11px] font-medium text-emerald-100">
                  <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                  <span className="truncate max-w-[230px] sm:max-w-none">
                    {viewerHint}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Contextual Betting Controls */}
          <div className="flex flex-col items-stretch sm:items-end gap-2 w-full lg:w-auto">
            {canAct && view.phase !== "showdown" && view.phase !== "finished" ? (
              <>
                {/* Raise / Bet Slider + Quick Presets */}
                {showSlider && (
                  <div className="flex flex-wrap items-center justify-center sm:justify-end gap-1.5 sm:gap-2 bg-black/35 border border-white/10 rounded-xl px-2.5 py-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setWagerAmount(minWager)}
                        className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-medium text-[#f5f0e6] cursor-pointer transition-colors"
                      >
                        Min
                      </button>
                      <button
                        type="button"
                        onClick={() => setWagerAmount(halfPotTarget)}
                        className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-medium text-[#f5f0e6] cursor-pointer transition-colors"
                      >
                        ½ Pot
                      </button>
                      <button
                        type="button"
                        onClick={() => setWagerAmount(fullPotTarget)}
                        className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-medium text-[#f5f0e6] cursor-pointer transition-colors"
                      >
                        Pot
                      </button>
                      {hasAllIn && (
                        <button
                          type="button"
                          onClick={() => setWagerAmount(maxWager)}
                          className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/25 text-[11px] font-medium text-rose-100 cursor-pointer transition-colors"
                        >
                          All-In
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      aria-label={isOpeningBet ? "Bet amount" : "Raise to amount"}
                      min={minWager}
                      max={maxWager}
                      step={sliderStep}
                      value={clampedWager}
                      onChange={(e) => setWagerAmount(Number(e.target.value))}
                      className="w-28 sm:w-36 accent-[#d9ab4e] cursor-pointer"
                    />
                    <span className="font-mono text-xs font-bold text-amber-200 min-w-[54px] text-right">
                      ${clampedWager.toLocaleString()}
                    </span>
                  </div>
                )}

                {/* Primary Action Buttons */}
                <div className="flex items-center justify-center sm:justify-end gap-2 flex-wrap">
                  {hasFold && (
                    <Button
                      variant="danger"
                      size="md"
                      onClick={() => onAction({ type: "fold" })}
                      className="min-w-[78px]"
                    >
                      Fold
                    </Button>
                  )}

                  {hasCheck && (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => onAction({ type: "check" })}
                      className="min-w-[88px] border-emerald-300/25"
                    >
                      Check
                    </Button>
                  )}

                  {hasCall && (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => onAction({ type: "call" })}
                      className="min-w-[104px] border-sky-300/30"
                    >
                      Call{" "}
                      <span className="font-mono font-bold">
                        ${toCall.toLocaleString()}
                      </span>
                    </Button>
                  )}

                  {canWager && (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => submitWager(clampedWager)}
                      className={cn(
                        "min-w-[128px] font-semibold",
                        clampedWager >= maxWager &&
                          hasAllIn &&
                          "bg-rose-600 hover:bg-rose-500 text-white"
                      )}
                    >
                      {clampedWager >= maxWager && hasAllIn
                        ? "All-In"
                        : isOpeningBet
                          ? "Bet"
                          : "Raise to"}{" "}
                      <span className="font-mono font-bold">
                        ${clampedWager.toLocaleString()}
                      </span>
                    </Button>
                  )}

                  {hasAllIn && !canWager && (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => onAction({ type: "all_in" })}
                      className="min-w-[124px] bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                    >
                      {isShortCallAllIn ? "Call All-In" : "All-In"}{" "}
                      <span className="font-mono font-bold">
                        ${(isShortCallAllIn ? viewerPlayer.chips : allInTotal).toLocaleString()}
                      </span>
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-center sm:justify-end gap-2 px-3 py-2 text-xs sm:text-sm text-white/60">
                {view.phase === "showdown" ? (
                  canAct && hasNextHand && displayAwards.length === 0 ? (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => onAction({ type: "next_hand" })}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Deal Next Hand
                    </Button>
                  ) : (
                    <span>
                      {canAct && hasNextHand
                        ? "Hand complete — deal next hand above"
                        : "Showdown complete"}
                    </span>
                  )
                ) : view.phase === "finished" ? (
                  <span className="text-amber-200 font-medium">
                    Table finished
                  </span>
                ) : viewerPlayer.busted ? (
                  <span>You have been eliminated — watching table</span>
                ) : viewerPlayer.folded ? (
                  <span>Folded — waiting for next hand</span>
                ) : viewerPlayer.allIn ? (
                  <span className="text-rose-200 font-medium">
                    All-In — awaiting showdown
                  </span>
                ) : (
                  <span>
                    Waiting for{" "}
                    <span className="text-[#f5f0e6] font-medium">
                      {view.activePlayerId
                        ? view.pokerPlayers[view.activePlayerId]?.name
                        : "next player"}
                    </span>
                    ...
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="shrink-0 text-center py-2 text-xs text-white/60 bg-black/30 rounded-xl border border-white/10">
          Spectating table • {view.statusText}
        </div>
      )}
    </div>
  );
}
