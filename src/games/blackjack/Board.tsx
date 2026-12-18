"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CopyPlus,
  Hand,
  Plus,
  RotateCcw,
  Sparkles,
  Split,
  Trophy,
} from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { PlayingCard, type CardSize } from "@/components/playing-cards/PlayingCard";
import { ChipStackBadge, PokerChip } from "@/components/playing-cards/PokerChip";
import { Button } from "@/components/ui/Button";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type {
  BlackjackAction,
  BlackjackHandOutcome,
  BlackjackHandView,
  BlackjackSeatView,
  BlackjackView,
} from "./types";

function formatSignedDollars(amount: number): string {
  if (amount > 0) return `+$${amount.toLocaleString()}`;
  if (amount < 0) return `-$${Math.abs(amount).toLocaleString()}`;
  return "$0";
}

function outcomeStyle(outcome: BlackjackHandOutcome): {
  label: string;
  className: string;
} | null {
  switch (outcome) {
    case "blackjack":
      return {
        label: "BLACKJACK",
        className:
          "bg-amber-400 text-[#161006] border-amber-100 shadow-[0_0_24px_rgba(244,199,97,0.65)]",
      };
    case "win":
      return {
        label: "WIN",
        className:
          "bg-emerald-500 text-[#042116] border-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.5)]",
      };
    case "push":
      return {
        label: "PUSH",
        className:
          "bg-slate-200/95 text-slate-900 border-white shadow-[0_0_16px_rgba(255,255,255,0.28)]",
      };
    case "bust":
      return {
        label: "BUST",
        className:
          "bg-rose-600 text-white border-rose-200/80 shadow-[0_0_18px_rgba(225,29,72,0.5)]",
      };
    case "lose":
      return {
        label: "LOSE",
        className:
          "bg-rose-950/90 text-rose-200 border-rose-400/45 shadow-lg",
      };
    default:
      return null;
  }
}

function seatArcOffset(index: number, total: number): string {
  if (total === 3) {
    return index === 1 ? "sm:translate-y-4" : "sm:-translate-y-1";
  }
  if (total === 4) {
    return index === 1 || index === 2 ? "lg:translate-y-4" : "lg:-translate-y-1";
  }
  return "";
}

function seatGridClass(total: number): string {
  if (total <= 1) return "grid-cols-1 max-w-md";
  if (total === 2) return "grid-cols-1 sm:grid-cols-2 max-w-3xl";
  if (total === 3) return "grid-cols-1 sm:grid-cols-3 max-w-5xl";
  return "grid-cols-2 lg:grid-cols-4 max-w-6xl";
}

interface HandDisplayProps {
  hand: BlackjackHandView;
  handIndex: number;
  isSplit: boolean;
  isActiveHand: boolean;
  roundNumber: number;
  seatId: string;
  cardSize: CardSize;
  stepDelay: number;
  showOutcome: boolean;
}

function HandDisplay({
  hand,
  handIndex,
  isSplit,
  isActiveHand,
  roundNumber,
  seatId,
  cardSize,
  stepDelay,
  showOutcome,
}: HandDisplayProps) {
  const stamp = showOutcome || hand.busted ? outcomeStyle(hand.outcome) : null;
  const overlapClass =
    cardSize === "sm" ? "-ml-6 first:ml-0" : "-ml-8 sm:-ml-9 first:ml-0";
  const netDelta = hand.payout - hand.bet;

  return (
    <motion.div
      layout
      className={cn(
        "relative flex flex-col items-center rounded-2xl px-2.5 pt-2.5 pb-2 transition-all duration-200",
        isActiveHand &&
          "bg-amber-300/10 ring-2 ring-[#f4c761] shadow-[0_0_28px_rgba(244,199,97,0.3)]",
        !isActiveHand && isSplit && "bg-black/20 border border-white/10"
      )}
    >
      {/* Active indicator pill */}
      {isActiveHand && isSplit && (
        <span className="mb-1 text-[9px] font-semibold uppercase tracking-widest text-amber-200">
          Hand {handIndex + 1}
        </span>
      )}

      {/* Cards */}
      <div className="relative flex items-center justify-center min-h-[84px] sm:min-h-[114px]">
        <AnimatePresence initial={false}>
          {hand.cards.map((card, cardIdx) => (
            <div
              key={`${roundNumber}-${seatId}-${handIndex}-${card.id}-${cardIdx}`}
              className={cn(overlapClass, "relative")}
              style={{
                zIndex: cardIdx + 1,
                transform: `translateY(${cardIdx * -2}px)`,
              }}
            >
              <PlayingCard
                card={card}
                size={cardSize}
                backVariant="emerald"
                dimmed={hand.busted && showOutcome}
                delay={cardIdx < 2 ? cardIdx * stepDelay : 0}
              />
            </div>
          ))}
        </AnimatePresence>

        {/* Outcome Stamp */}
        <AnimatePresence>
          {stamp && (
            <motion.div
              key={`stamp-${hand.outcome}`}
              initial={{ scale: 0.55, opacity: 0, rotate: -10 }}
              animate={{ scale: 1, opacity: 1, rotate: -4 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ type: "spring", stiffness: 460, damping: 24 }}
              className={cn(
                "absolute z-30 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-md border font-display font-bold text-[11px] sm:text-xs tracking-wider whitespace-nowrap pointer-events-none",
                stamp.className
              )}
            >
              {stamp.label}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Hand total + wager */}
      <div className="mt-2 flex items-center gap-1.5 flex-wrap justify-center">
        <span
          className={cn(
            "px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border shadow-sm",
            hand.isBlackjack
              ? "bg-amber-400/90 text-[#181106] border-amber-200"
              : hand.busted
                ? "bg-rose-600/85 text-white border-rose-300/60"
                : hand.total === 21
                  ? "bg-emerald-500/85 text-[#041f14] border-emerald-200/70"
                  : "bg-black/60 text-[#f5f0e6] border-white/15"
          )}
        >
          {hand.isBlackjack
            ? "BJ 21"
            : hand.busted
              ? `BUST ${hand.total}`
              : `${hand.soft ? "Soft " : ""}${hand.total}`}
        </span>

        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-black/45 text-amber-200 border border-amber-300/30">
          ${hand.bet.toLocaleString()}
          {hand.doubled ? " · 2×" : ""}
        </span>

        {showOutcome && (
          <span
            className={cn(
              "text-[11px] font-mono font-bold",
              netDelta > 0
                ? "text-emerald-300"
                : netDelta < 0
                  ? "text-rose-300"
                  : "text-slate-300"
            )}
          >
            {formatSignedDollars(netDelta)}
          </span>
        )}
      </div>
    </motion.div>
  );
}

interface SeatSpotProps {
  seat: BlackjackSeatView;
  view: BlackjackView;
  isViewer: boolean;
  isActingBetSeat: boolean;
  stagedBet: number;
  cardSize: CardSize;
  stepDelay: number;
  arcClass: string;
}

function SeatSpot({
  seat,
  view,
  isViewer,
  isActingBetSeat,
  stagedBet,
  cardSize,
  stepDelay,
  arcClass,
}: SeatSpotProps) {
  const showOutcome = view.phase === "payout" || view.phase === "finished";
  const isSplit = seat.hands.length > 1;
  const effectiveCardSize: CardSize = isSplit ? "sm" : cardSize;
  const isActiveSpot =
    (view.phase === "playing" && seat.isActive) ||
    (view.phase === "betting" && seat.isActive && !seat.hasBet);

  let seatBadge: string | undefined;
  if (seat.eliminated) {
    seatBadge = "OUT";
  } else if (view.phase === "betting") {
    seatBadge = seat.hasBet ? "BET IN" : seat.isActive ? "BETTING" : undefined;
  } else if (showOutcome && seat.totalBet > 0) {
    seatBadge = formatSignedDollars(seat.netRoundDelta);
  } else if (isViewer && view.seats.length > 1) {
    seatBadge = "YOU";
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-end gap-2.5 transition-transform duration-300",
        arcClass
      )}
    >
      {/* Hands or betting circle */}
      {seat.hands.length > 0 ? (
        <div className="flex items-end justify-center gap-2 sm:gap-3 flex-wrap">
          {seat.hands.map((hand, idx) => (
            <HandDisplay
              key={`${view.roundNumber}-${seat.playerId}-h${idx}`}
              hand={hand}
              handIndex={idx}
              isSplit={isSplit}
              isActiveHand={
                view.phase === "playing" &&
                seat.isActive &&
                seat.activeHandIndex === idx
              }
              roundNumber={view.roundNumber}
              seatId={seat.playerId}
              cardSize={effectiveCardSize}
              stepDelay={stepDelay}
              showOutcome={showOutcome}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center min-h-[104px] sm:min-h-[120px]">
          <motion.div
            animate={
              isActiveSpot
                ? {
                    boxShadow: [
                      "0 0 0 0 rgba(244,199,97,0.35)",
                      "0 0 0 10px rgba(244,199,97,0)",
                    ],
                  }
                : undefined
            }
            transition={{ duration: 1.8, repeat: Infinity }}
            className={cn(
              "w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-dashed flex flex-col items-center justify-center transition-colors",
              seat.eliminated
                ? "border-white/10 bg-black/20 text-white/30"
                : seat.hasBet
                  ? "border-amber-300/70 bg-amber-400/12"
                  : isActiveSpot
                    ? "border-[#f4c761] bg-amber-300/10"
                    : "border-amber-200/25 bg-black/18"
            )}
          >
            {seat.eliminated ? (
              <span className="text-[10px] font-mono uppercase tracking-wider">
                No Chips
              </span>
            ) : seat.hasBet ? (
              <ChipStackBadge amount={seat.currentBet} className="px-2 py-1 text-xs" />
            ) : isActingBetSeat && stagedBet > 0 ? (
              <div className="flex flex-col items-center">
                <span className="font-mono text-sm font-bold text-amber-200">
                  ${stagedBet.toLocaleString()}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-amber-200/65">
                  Wager
                </span>
              </div>
            ) : (
              <span className="text-[10px] uppercase tracking-widest text-amber-100/45 font-medium">
                Bet
              </span>
            )}
          </motion.div>
        </div>
      )}

      {/* Player Seat Pill */}
      <TableSeat
        player={seat.player}
        isActive={isActiveSpot}
        isFolded={seat.eliminated}
        subtitle={`$${seat.chips.toLocaleString()}`}
        badge={seatBadge}
        compact={view.seats.length >= 4}
        className={cn(
          isViewer && !isActiveSpot && "border-amber-200/30 bg-black/58"
        )}
      />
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
}: GameBoardProps<BlackjackView, BlackjackAction>) {
  const stepDelay = animDuration(settings.animationSpeed, 0.08);
  const legalTypes = useMemo(
    () => new Set(legalActions.map((a) => a.type)),
    [legalActions]
  );

  // Identify the seat currently being controlled by the local user
  const actingSeat = useMemo(() => {
    if (!canAct) return null;
    if (viewerId && view.currentPlayerIds.includes(viewerId)) {
      return view.seats.find((s) => s.playerId === viewerId) ?? null;
    }
    if (isMyTurn && view.currentPlayerIds.length > 0) {
      return (
        view.seats.find((s) => s.playerId === view.currentPlayerIds[0]) ?? null
      );
    }
    return null;
  }, [canAct, isMyTurn, view.currentPlayerIds, view.seats, viewerId]);

  const viewerSeat = useMemo(() => {
    if (viewerId) {
      return view.seats.find((s) => s.playerId === viewerId) ?? null;
    }
    return view.seats[0] ?? null;
  }, [view.seats, viewerId]);

  const minAllowedBet = actingSeat
    ? Math.min(view.minBet, actingSeat.chips)
    : view.minBet;
  const maxAllowedBet = actingSeat?.chips ?? 0;

  const [stagedBet, setStagedBet] = useState<number>(() => {
    if (!actingSeat) return view.minBet;
    const initial = actingSeat.lastBet > 0 ? actingSeat.lastBet : 25;
    return Math.min(Math.max(minAllowedBet, initial), actingSeat.chips);
  });

  const actingSeatId = actingSeat?.playerId ?? null;
  const actingSeatChips = actingSeat?.chips ?? 0;
  const actingSeatLastBet = actingSeat?.lastBet ?? 0;

  // Reset staged bet when a new round or new active betting seat begins
  useEffect(() => {
    if (view.phase !== "betting" || !actingSeatId) return;
    const minB = Math.min(view.minBet, actingSeatChips);
    const preferred = actingSeatLastBet > 0 ? actingSeatLastBet : 25;
    setStagedBet(Math.min(Math.max(minB, preferred), actingSeatChips));
  }, [
    view.phase,
    view.roundNumber,
    view.minBet,
    actingSeatId,
    actingSeatChips,
    actingSeatLastBet,
  ]);

  // Keyboard shortcuts during active play / payout
  useEffect(() => {
    if (!canAct || isSpectator) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (view.phase === "playing") {
        if (key === "h" && legalTypes.has("hit")) {
          e.preventDefault();
          onAction({ type: "hit" });
        } else if (key === "s" && legalTypes.has("stand")) {
          e.preventDefault();
          onAction({ type: "stand" });
        } else if (key === "d" && legalTypes.has("double")) {
          e.preventDefault();
          onAction({ type: "double" });
        } else if (key === "p" && legalTypes.has("split")) {
          e.preventDefault();
          onAction({ type: "split" });
        }
      } else if (view.phase === "payout") {
        if ((key === "enter" || key === " ") && legalTypes.has("next_round")) {
          e.preventDefault();
          onAction({ type: "next_round" });
        }
      } else if (view.phase === "betting" && actingSeat) {
        if (
          key === "enter" &&
          stagedBet >= minAllowedBet &&
          stagedBet <= maxAllowedBet &&
          legalTypes.has("bet")
        ) {
          e.preventDefault();
          onAction({ type: "bet", amount: stagedBet });
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    actingSeat,
    canAct,
    isSpectator,
    legalTypes,
    maxAllowedBet,
    minAllowedBet,
    onAction,
    stagedBet,
    view.phase,
  ]);

  const cardSize: CardSize = view.seats.length >= 4 ? "sm" : "md";
  const isFinalHand =
    view.roundNumber >= view.maxRounds ||
    view.seats.every((s) => s.chips <= 0);

  const dealerPill = useMemo(() => {
    if (view.dealerCards.length === 0) return null;
    if (view.dealerHoleHidden) {
      return {
        text: `${view.dealerTotal} + ?`,
        className: "bg-black/60 text-amber-100 border-white/20",
      };
    }
    if (view.dealerIsBlackjack) {
      return {
        text: "BLACKJACK",
        className: "bg-amber-400 text-[#181106] border-amber-100",
      };
    }
    if (view.dealerIsBust) {
      return {
        text: `BUST · ${view.dealerTotal}`,
        className: "bg-rose-600 text-white border-rose-200/70",
      };
    }
    return {
      text: `${view.dealerSoft ? "Soft " : ""}${view.dealerTotal}`,
      className: "bg-black/65 text-[#f5f0e6] border-white/20",
    };
  }, [
    view.dealerCards.length,
    view.dealerHoleHidden,
    view.dealerIsBlackjack,
    view.dealerIsBust,
    view.dealerSoft,
    view.dealerTotal,
  ]);

  const activePlayerName = useMemo(() => {
    if (view.phase !== "playing" || view.activeSeatIndex < 0) return null;
    return view.seats[view.activeSeatIndex]?.player.name ?? null;
  }, [view.activeSeatIndex, view.phase, view.seats]);

  function addChip(value: number) {
    if (!actingSeat) return;
    setStagedBet((prev) => Math.min(actingSeat.chips, prev + value));
  }

  function submitBet() {
    if (!actingSeat) return;
    const clamped = Math.min(
      Math.max(minAllowedBet, Math.floor(stagedBet)),
      actingSeat.chips
    );
    if (clamped <= 0) return;
    onAction({ type: "bet", amount: clamped });
  }

  const runningCountFormatted =
    view.runningCount > 0 ? `+${view.runningCount}` : `${view.runningCount}`;
  const trueCountFormatted =
    view.trueCount > 0 ? `+${view.trueCount.toFixed(1)}` : view.trueCount.toFixed(1);

  return (
    <div className="relative flex-1 flex flex-col justify-between min-h-full overflow-hidden select-none">
      {/* Semicircular midnight-green felt accent & subtle rail vignette */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 -top-[34%] -translate-x-1/2 w-[150%] max-w-[1400px] aspect-[1.65/1] rounded-b-[100%] border-b-2 border-amber-200/14"
          style={{
            background:
              "radial-gradient(ellipse at 50% 48%, rgba(20, 108, 92, 0.28) 0%, rgba(7, 45, 39, 0.25) 65%, rgba(3, 18, 16, 0.52) 100%)",
            boxShadow: "0 24px 80px rgba(0, 0, 0, 0.45)",
          }}
        />
        <div className="absolute left-1/2 -top-[30%] -translate-x-1/2 w-[134%] max-w-[1220px] aspect-[1.68/1] rounded-b-[100%] border-b border-amber-200/8" />

        {/* Curved gold table inscription */}
        <svg
          viewBox="0 0 1000 320"
          className="absolute left-1/2 top-[29%] sm:top-[27%] -translate-x-1/2 w-[92%] max-w-[880px] h-auto opacity-85"
          aria-hidden="true"
        >
          <defs>
            <path
              id="bj-felt-arc"
              d="M 80,60 A 480,300 0 0,0 920,60"
              fill="none"
            />
            <path
              id="bj-felt-arc-inner"
              d="M 150,92 A 420,255 0 0,0 850,92"
              fill="none"
            />
          </defs>
          <use
            href="#bj-felt-arc"
            stroke="rgba(226, 184, 87, 0.16)"
            strokeWidth="1"
          />
          <use
            href="#bj-felt-arc-inner"
            stroke="rgba(226, 184, 87, 0.1)"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
          <text
            fill="rgba(232, 198, 118, 0.48)"
            fontSize="15"
            fontWeight="600"
            letterSpacing="5.2"
            dy="-10"
          >
            <textPath href="#bj-felt-arc" startOffset="50%" textAnchor="middle">
              BLACKJACK PAYS 3 TO 2 • DEALER STANDS ON ALL 17s
            </textPath>
          </text>
        </svg>
      </div>

      {/* Top HUD & Dealer Zone */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 flex items-start justify-between gap-3">
        {/* Left: Hand progress + optional Hi-Lo count */}
        <div className="flex flex-col gap-1.5 min-w-[96px] sm:min-w-[132px]">
          <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-black/45 border border-amber-200/20 backdrop-blur-sm text-[11px] font-mono text-amber-100">
            <span className="text-amber-300/75 uppercase tracking-wider text-[10px]">
              Hand
            </span>
            <span className="font-bold">
              {view.roundNumber} / {view.maxRounds}
            </span>
          </div>

          {settings.showHints && (
            <div
              title="Public Hi-Lo count of visible dealt cards (2–6: +1, 7–9: 0, 10–A: -1)"
              className="inline-flex items-center gap-2 self-start px-2.5 py-1 rounded-full bg-black/38 border border-white/12 backdrop-blur-sm text-[10px] font-mono text-white/80"
            >
              <span>
                RC{" "}
                <strong
                  className={cn(
                    view.runningCount > 0
                      ? "text-emerald-300"
                      : view.runningCount < 0
                        ? "text-rose-300"
                        : "text-white"
                  )}
                >
                  {runningCountFormatted}
                </strong>
              </span>
              <span className="text-white/25">|</span>
              <span>
                TC <strong className="text-amber-200">{trueCountFormatted}</strong>
              </span>
            </div>
          )}

          {view.shuffledThisRound && view.phase === "betting" && (
            <span className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-300/30 text-[10px] text-emerald-200">
              <Sparkles className="w-2.5 h-2.5" />
              Fresh Shoe
            </span>
          )}
        </div>

        {/* Center: Dealer Cards */}
        <div className="flex flex-col items-center">
          <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.26em] text-amber-200/70 mb-2">
            Dealer
          </span>

          <div className="relative flex items-center justify-center min-h-[104px] sm:min-h-[118px]">
            {view.dealerCards.length === 0 ? (
              <div className="flex items-center gap-2">
                <div className="w-14 h-20 sm:w-20 sm:h-[114px] rounded-xl border border-dashed border-amber-200/20 bg-black/15" />
                <div className="w-14 h-20 sm:w-20 sm:h-[114px] rounded-xl border border-dashed border-amber-200/20 bg-black/15" />
              </div>
            ) : (
              <div className="flex items-center justify-center">
                {view.dealerCards.map((card, idx) => (
                  <div
                    key={`dealer-${view.roundNumber}-${idx}`}
                    className={cn(idx > 0 && "-ml-6 sm:-ml-8", "relative")}
                    style={{ zIndex: idx + 1 }}
                  >
                    <PlayingCard
                      card={card}
                      faceDown={card === null || (idx === 1 && view.dealerHoleHidden)}
                      size="md"
                      backVariant="emerald"
                      delay={idx < 2 ? idx * stepDelay : 0}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-2 h-6 flex items-center justify-center">
            <AnimatePresence mode="wait">
              {dealerPill && (
                <motion.span
                  key={dealerPill.text}
                  initial={{ opacity: 0, y: 4, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className={cn(
                    "px-3 py-0.5 rounded-full border text-xs font-mono font-bold shadow-md backdrop-blur-sm",
                    dealerPill.className
                  )}
                >
                  {dealerPill.text}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: 6-Deck Shoe */}
        <div className="flex justify-end min-w-[96px] sm:min-w-[132px]">
          <CardDeck
            count={view.shoeRemaining}
            label="Shoe"
            size="sm"
            backVariant="emerald"
            shuffling={view.shuffledThisRound && view.phase === "betting"}
          />
        </div>
      </div>

      {/* Middle: Player Spots */}
      <div className="relative z-10 flex-1 flex items-center justify-center w-full px-3 sm:px-6 py-4 sm:py-6">
        <div
          className={cn(
            "grid gap-4 sm:gap-5 w-full mx-auto items-end",
            seatGridClass(view.seats.length)
          )}
        >
          {view.seats.map((seat, idx) => (
            <SeatSpot
              key={seat.playerId}
              seat={seat}
              view={view}
              isViewer={viewerId === seat.playerId}
              isActingBetSeat={
                view.phase === "betting" && actingSeat?.playerId === seat.playerId
              }
              stagedBet={stagedBet}
              cardSize={cardSize}
              stepDelay={stepDelay}
              arcClass={seatArcOffset(idx, view.seats.length)}
            />
          ))}
        </div>
      </div>

      {/* Bottom Contextual Dock */}
      <div className="relative z-20 shrink-0 w-full bg-[#071614]/82 backdrop-blur-md border-t border-amber-200/18 px-3 py-3 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-center gap-3 min-h-[48px]">
          {view.phase === "betting" && (
            <>
              {actingSeat && !isSpectator && legalTypes.has("bet") ? (
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 w-full">
                  <div className="flex items-center gap-2">
                    {view.betPresets.map((denom) => {
                      const disabled = stagedBet + denom > maxAllowedBet;
                      return (
                        <PokerChip
                          key={denom}
                          value={denom}
                          size="md"
                          disabled={disabled}
                          onClick={() => addChip(denom)}
                        />
                      );
                    })}
                  </div>

                  <div className="h-7 w-px bg-white/15 hidden sm:block" />

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={stagedBet === 0}
                      onClick={() => setStagedBet(0)}
                      title="Clear wager"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Clear
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={stagedBet === maxAllowedBet || maxAllowedBet === 0}
                      onClick={() => setStagedBet(maxAllowedBet)}
                    >
                      All-In
                    </Button>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    disabled={stagedBet < minAllowedBet || stagedBet > maxAllowedBet}
                    onClick={submitBet}
                    className="min-w-[136px] font-semibold"
                  >
                    Deal · ${stagedBet.toLocaleString()}
                  </Button>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-amber-100/80 font-medium text-center">
                  {viewerSeat?.eliminated
                    ? "You are out of chips — watching the remaining seats."
                    : viewerSeat?.hasBet
                      ? `Wager of $${viewerSeat.currentBet.toLocaleString()} locked in — waiting for the table…`
                      : "Waiting for players to place their wagers…"}
                </p>
              )}
            </>
          )}

          {view.phase === "playing" && (
            <>
              {canAct && !isSpectator && legalActions.length > 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={!legalTypes.has("hit")}
                    onClick={() => onAction({ type: "hit" })}
                    className="min-w-[100px] font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    Hit
                    <kbd className="hidden sm:inline ml-1 text-[10px] font-mono opacity-60">
                      H
                    </kbd>
                  </Button>

                  <Button
                    variant="secondary"
                    size="md"
                    disabled={!legalTypes.has("stand")}
                    onClick={() => onAction({ type: "stand" })}
                    className="min-w-[104px] font-semibold"
                  >
                    <Hand className="w-4 h-4" />
                    Stand
                    <kbd className="hidden sm:inline ml-1 text-[10px] font-mono opacity-60">
                      S
                    </kbd>
                  </Button>

                  <Button
                    variant="outline"
                    size="md"
                    disabled={!legalTypes.has("double")}
                    onClick={() => onAction({ type: "double" })}
                    className="min-w-[108px]"
                  >
                    <CopyPlus className="w-4 h-4" />
                    Double
                    <kbd className="hidden sm:inline ml-1 text-[10px] font-mono opacity-60">
                      D
                    </kbd>
                  </Button>

                  <Button
                    variant="outline"
                    size="md"
                    disabled={!legalTypes.has("split")}
                    onClick={() => onAction({ type: "split" })}
                    className="min-w-[96px]"
                  >
                    <Split className="w-4 h-4" />
                    Split
                    <kbd className="hidden sm:inline ml-1 text-[10px] font-mono opacity-60">
                      P
                    </kbd>
                  </Button>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-amber-100/80 font-medium text-center">
                  {activePlayerName
                    ? `${activePlayerName} is deciding…`
                    : "Dealer is resolving the hand…"}
                </p>
              )}
            </>
          )}

          {view.phase === "payout" && (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-center sm:text-left mx-auto sm:mx-0">
                <span className="text-xs sm:text-sm font-semibold text-[#f5f0e6]">
                  {view.statusText}
                </span>
                {viewerSeat && viewerSeat.totalBet > 0 && view.seats.length > 1 && (
                  <span
                    className={cn(
                      "text-xs font-mono font-bold",
                      viewerSeat.netRoundDelta > 0
                        ? "text-emerald-300"
                        : viewerSeat.netRoundDelta < 0
                          ? "text-rose-300"
                          : "text-slate-300"
                    )}
                  >
                    Your net: {formatSignedDollars(viewerSeat.netRoundDelta)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 mx-auto sm:mx-0">
                <span className="text-[11px] font-mono text-amber-200/70">
                  Round {view.roundNumber} / {view.maxRounds}
                </span>
                {!isSpectator && legalTypes.has("next_round") && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => onAction({ type: "next_round" })}
                    className="min-w-[138px] font-semibold"
                  >
                    {isFinalHand ? (
                      <>
                        <Trophy className="w-4 h-4" />
                        Finish Session
                      </>
                    ) : (
                      <>
                        Next Hand
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}

          {view.phase === "finished" && (
            <div className="flex items-center justify-center gap-2 text-amber-100 text-sm font-semibold">
              <Trophy className="w-4 h-4 text-amber-300" />
              <span>{view.result?.summary ?? "Session complete."}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
