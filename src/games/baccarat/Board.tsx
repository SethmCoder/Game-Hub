"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { PokerChip } from "@/components/playing-cards/PokerChip";
import { Button } from "@/components/ui/Button";
import type { Card } from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  BACCARAT_CHIP_DENOMS,
  type BaccaratAction,
  type BaccaratRoadEntry,
  type BaccaratSeatView,
  type BaccaratSide,
  type BaccaratView,
} from "./types";

const BEAD_ROWS = 6;
const BEAD_MIN_COLS = 8;

const SIDE_META: Record<
  BaccaratSide,
  {
    title: string;
    odds: string;
    note?: string;
    shortcut: string;
    selectedClass: string;
    hoverClass: string;
    winnerClass: string;
    labelClass: string;
  }
> = {
  player: {
    title: "PLAYER",
    odds: "1:1",
    shortcut: "P",
    selectedClass:
      "border-[#f4c761] bg-gradient-to-b from-sky-900/65 to-blue-950/75 shadow-[0_0_28px_rgba(244,199,97,0.34),inset_0_0_22px_rgba(96,165,250,0.22)]",
    hoverClass: "hover:border-amber-200/65 hover:bg-sky-950/45",
    winnerClass:
      "border-sky-300 bg-sky-900/55 shadow-[0_0_30px_rgba(56,189,248,0.45)]",
    labelClass: "text-sky-100",
  },
  tie: {
    title: "TIE",
    odds: "8:1",
    note: "P & B push",
    shortcut: "T",
    selectedClass:
      "border-[#f4c761] bg-gradient-to-b from-emerald-900/65 to-emerald-950/75 shadow-[0_0_28px_rgba(244,199,97,0.34),inset_0_0_22px_rgba(52,211,153,0.22)]",
    hoverClass: "hover:border-amber-200/65 hover:bg-emerald-950/45",
    winnerClass:
      "border-emerald-300 bg-emerald-900/55 shadow-[0_0_30px_rgba(52,211,153,0.45)]",
    labelClass: "text-emerald-100",
  },
  banker: {
    title: "BANKER",
    odds: "0.95:1",
    note: "5% comm.",
    shortcut: "B",
    selectedClass:
      "border-[#f4c761] bg-gradient-to-b from-rose-900/65 to-[#3d0810]/80 shadow-[0_0_28px_rgba(244,199,97,0.34),inset_0_0_22px_rgba(244,199,97,0.18)]",
    hoverClass: "hover:border-amber-200/65 hover:bg-rose-950/45",
    winnerClass:
      "border-[#f4c761] bg-rose-900/60 shadow-[0_0_30px_rgba(244,199,97,0.48)]",
    labelClass: "text-amber-100",
  },
};

function formatSignedDollars(amount: number): string {
  if (amount > 0) return `+$${amount.toLocaleString()}`;
  if (amount < 0) return `-$${Math.abs(amount).toLocaleString()}`;
  return "$0";
}

function sideShort(side: BaccaratSide): string {
  if (side === "player") return "P";
  if (side === "banker") return "B";
  return "T";
}

function BeadRoad({ history }: { history: BaccaratRoadEntry[] }) {
  const cols = Math.max(
    BEAD_MIN_COLS,
    Math.ceil(history.length / BEAD_ROWS)
  );
  const totalSlots = cols * BEAD_ROWS;

  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-black/48 border border-amber-300/25 px-2.5 py-2 shadow-lg backdrop-blur-sm max-w-[52vw] sm:max-w-[340px]">
      <div className="flex items-center justify-between w-full gap-3 px-0.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-amber-200/75">
          Bead Road
        </span>
        <span className="flex items-center gap-1 text-[9px] text-amber-100/55">
          <span className="w-1.5 h-1.5 rounded-full bg-[#f4c761] inline-block" />
          Natural
        </span>
      </div>
      <div className="overflow-x-auto max-w-full pb-0.5">
        <div
          className="grid grid-flow-col gap-1"
          style={{
            gridTemplateRows: `repeat(${BEAD_ROWS}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: totalSlots }).map((_, idx) => {
            const entry = history[idx];
            if (!entry) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border border-amber-200/12 bg-black/25"
                />
              );
            }
            const isLatest = idx === history.length - 1;
            const colorClass =
              entry.winner === "player"
                ? "bg-blue-600 border-sky-200/80 text-white"
                : entry.winner === "banker"
                  ? "bg-red-700 border-amber-300/80 text-amber-50"
                  : "bg-emerald-600 border-emerald-200/80 text-white";

            return (
              <motion.div
                key={`bead-${entry.round}`}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 460, damping: 24 }}
                title={`Coup ${entry.round}: ${entry.winner.toUpperCase()} (${entry.playerTotal}–${entry.bankerTotal})${entry.isNatural ? " · Natural" : ""}`}
                className={cn(
                  "relative w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border text-[8px] sm:text-[9px] font-bold flex items-center justify-center leading-none shadow-sm",
                  colorClass,
                  isLatest && "ring-1 ring-[#f4c761] ring-offset-1 ring-offset-black/70"
                )}
              >
                {sideShort(entry.winner)}
                {entry.isNatural && (
                  <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#f4c761] ring-1 ring-black/70" />
                )}
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface CardZoneProps {
  side: "player" | "banker";
  cards: Card[];
  total: number;
  isWinner: boolean;
  isTie: boolean;
  isNatural: boolean;
  hasOutcome: boolean;
  roundNumber: number;
  stepDelay: number;
}

function CardZone({
  side,
  cards,
  total,
  isWinner,
  isTie,
  isNatural,
  hasOutcome,
  roundNumber,
  stepDelay,
}: CardZoneProps) {
  const isPlayer = side === "player";
  const hasCards = cards.length > 0;
  const thirdCard = cards.length >= 3 ? cards[2] : null;
  const baseCards = cards.slice(0, 2);
  const showNatural = hasCards && isNatural && total >= 8;

  // Player's third card sits horizontally on the outer-left; Banker's on the outer-right.
  const thirdCardNode = thirdCard ? (
    <motion.div
      key={`r${roundNumber}-${side}-c2-${thirdCard.id}`}
      initial={{
        opacity: 0,
        x: isPlayer ? -26 : 26,
        rotate: isPlayer ? -20 : 20,
      }}
      animate={{
        opacity: 1,
        x: 0,
        rotate: isPlayer ? -90 : 90,
      }}
      transition={{
        type: "spring",
        stiffness: 320,
        damping: 26,
        delay: (isPlayer ? 4 : 5) * stepDelay,
      }}
      className="mx-3 sm:mx-4 shrink-0"
    >
      <PlayingCard card={thirdCard} size="md" backVariant="crimson" />
    </motion.div>
  ) : null;

  return (
    <motion.div
      animate={{
        scale: isWinner ? 1.02 : 1,
      }}
      transition={{ duration: 0.25 }}
      className={cn(
        "relative flex-1 flex flex-col items-center justify-between rounded-3xl border px-3 py-4 sm:px-5 sm:py-5 backdrop-blur-[2px] transition-all duration-300 min-w-0",
        isPlayer
          ? "bg-gradient-to-b from-sky-950/38 via-blue-950/24 to-black/32 border-sky-300/22"
          : "bg-gradient-to-b from-amber-950/32 via-rose-950/26 to-black/32 border-amber-300/25",
        isWinner &&
          (isPlayer
            ? "border-sky-300/85 shadow-[0_0_40px_rgba(56,189,248,0.32),inset_0_0_28px_rgba(56,189,248,0.14)]"
            : "border-[#f4c761] shadow-[0_0_40px_rgba(244,199,97,0.36),inset_0_0_28px_rgba(244,199,97,0.14)]"),
        isTie &&
          "border-emerald-300/65 shadow-[0_0_28px_rgba(52,211,153,0.22)]",
        hasOutcome && !isWinner && !isTie && "opacity-78"
      )}
    >
      {/* Inner gold hairline */}
      <div className="pointer-events-none absolute inset-1.5 rounded-[20px] border border-amber-200/10" />

      {/* Header */}
      <div className="relative z-10 flex items-center gap-2 mb-3">
        <span
          className={cn(
            "font-display text-xs sm:text-sm font-bold uppercase tracking-[0.28em]",
            isPlayer ? "text-sky-200" : "text-amber-200"
          )}
        >
          {isPlayer ? "Player" : "Banker"}
        </span>
        {isPlayer ? (
          <span className="text-[10px] font-medium uppercase tracking-widest text-sky-200/45 hidden sm:inline">
            Punto
          </span>
        ) : (
          <span className="text-[10px] font-medium uppercase tracking-widest text-amber-200/45 hidden sm:inline">
            Banco
          </span>
        )}
      </div>

      {/* Cards Row */}
      <div className="relative z-10 flex items-center justify-center min-h-[112px] sm:min-h-[128px] w-full">
        {!hasCards ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-[68px] h-[98px] sm:w-20 sm:h-[114px] rounded-xl border border-dashed border-amber-200/22 bg-black/18" />
            <div className="w-[68px] h-[98px] sm:w-20 sm:h-[114px] rounded-xl border border-dashed border-amber-200/22 bg-black/18" />
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 flex-nowrap">
            {isPlayer && thirdCardNode}
            {baseCards.map((card, idx) => {
              const dealOrder = isPlayer ? idx * 2 : idx * 2 + 1;
              return (
                <div
                  key={`r${roundNumber}-${side}-c${idx}-${card.id}`}
                  className="shrink-0"
                >
                  <PlayingCard
                    card={card}
                    size="md"
                    backVariant="crimson"
                    delay={dealOrder * stepDelay}
                  />
                </div>
              );
            })}
            {!isPlayer && thirdCardNode}
          </div>
        )}
      </div>

      {/* Point Total Medallion */}
      <div className="relative z-10 mt-3 flex flex-col items-center justify-center min-h-[48px]">
        <AnimatePresence mode="wait">
          {hasCards ? (
            <motion.div
              key={`total-${roundNumber}-${side}-${total}-${cards.length}`}
              initial={{ scale: 0.72, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
              className="flex items-center gap-2"
            >
              <div
                className={cn(
                  "w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 flex items-center justify-center font-display text-xl sm:text-2xl font-bold shadow-lg",
                  isWinner
                    ? isPlayer
                      ? "bg-sky-400 text-[#041426] border-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.55)]"
                      : "bg-[#f4c761] text-[#1a0e03] border-amber-100 shadow-[0_0_20px_rgba(244,199,97,0.6)]"
                    : isTie
                      ? "bg-emerald-400 text-[#041f14] border-emerald-100"
                      : isPlayer
                        ? "bg-[#0a1b33]/90 text-sky-100 border-sky-300/45"
                        : "bg-[#2a070d]/90 text-amber-100 border-amber-300/45"
                )}
              >
                {total}
              </div>
              {showNatural && (
                <span className="px-2 py-0.5 rounded-full bg-[#f4c761] text-[#1a0e03] border border-amber-100 text-[10px] font-bold uppercase tracking-widest shadow">
                  Natural
                </span>
              )}
              {!showNatural && thirdCard && (
                <span className="px-2 py-0.5 rounded-full bg-black/50 text-amber-100/80 border border-white/15 text-[10px] font-medium uppercase tracking-wider">
                  3rd Card
                </span>
              )}
            </motion.div>
          ) : (
            <span className="text-[11px] uppercase tracking-[0.2em] text-amber-100/35">
              Awaiting Deal
            </span>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

interface BettingPadProps {
  side: BaccaratSide;
  selected: boolean;
  interactive: boolean;
  isWinningSide: boolean;
  isPushSide: boolean;
  placedSeats: BaccaratSeatView[];
  stagedAmount: number | null;
  onSelect: () => void;
}

function BettingPad({
  side,
  selected,
  interactive,
  isWinningSide,
  isPushSide,
  placedSeats,
  stagedAmount,
  onSelect,
}: BettingPadProps) {
  const meta = SIDE_META[side];
  const isTie = side === "tie";

  return (
    <motion.button
      type="button"
      disabled={!interactive}
      onClick={interactive ? onSelect : undefined}
      whileHover={interactive ? { scale: 1.02, y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.98 } : undefined}
      className={cn(
        "relative flex flex-col items-center justify-center rounded-full border-2 px-3 py-3 sm:px-5 sm:py-4 transition-all duration-200 min-h-[78px] sm:min-h-[92px]",
        isTie ? "flex-[0.82]" : "flex-1",
        "border-amber-300/38 bg-black/30 backdrop-blur-[2px] shadow-md",
        interactive ? cn("cursor-pointer", meta.hoverClass) : "cursor-default",
        selected && interactive && meta.selectedClass,
        isWinningSide && meta.winnerClass
      )}
    >
      {/* Inner dashed gold oval */}
      <div className="pointer-events-none absolute inset-1.5 rounded-full border border-dashed border-amber-200/18" />

      <div className="relative z-10 flex items-baseline gap-1.5">
        <span
          className={cn(
            "font-display text-xs sm:text-base font-bold tracking-[0.18em]",
            meta.labelClass
          )}
        >
          {meta.title}
        </span>
        <span className="font-mono text-[10px] sm:text-xs font-semibold text-amber-200/85">
          {meta.odds}
        </span>
      </div>

      {meta.note && placedSeats.length === 0 && stagedAmount === null && (
        <span className="relative z-10 text-[9px] uppercase tracking-wider text-amber-100/45 mt-0.5">
          {meta.note}
        </span>
      )}

      {/* Placed seat chip markers */}
      {(placedSeats.length > 0 || stagedAmount !== null) && (
        <div className="relative z-10 mt-1.5 flex items-center justify-center gap-1 flex-wrap">
          {placedSeats.map((seat) => (
            <span
              key={seat.playerId}
              title={`${seat.player.name}: $${seat.betAmount.toLocaleString()}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/72 border border-amber-300/50 text-[10px] font-mono font-bold text-amber-100 shadow"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                style={{ backgroundColor: seat.player.avatarColor }}
              />
              ${seat.betAmount.toLocaleString()}
            </span>
          ))}
          {stagedAmount !== null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f4c761] text-[#1a0e03] border border-amber-100 text-[10px] font-mono font-bold shadow">
              ${stagedAmount.toLocaleString()}
            </span>
          )}
        </div>
      )}

      {/* Outcome corner chip */}
      {isWinningSide && (
        <span className="absolute -top-2.5 px-2 py-0.5 rounded-full bg-[#f4c761] text-[#1a0e03] border border-amber-100 text-[9px] font-bold uppercase tracking-widest shadow">
          Wins
        </span>
      )}
      {!isWinningSide && isPushSide && placedSeats.length > 0 && (
        <span className="absolute -top-2.5 px-2 py-0.5 rounded-full bg-slate-200 text-slate-900 border border-white text-[9px] font-bold uppercase tracking-widest shadow">
          Push
        </span>
      )}
    </motion.button>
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
}: GameBoardProps<BaccaratView, BaccaratAction>) {
  const stepDelay = animDuration(settings.animationSpeed, 0.085);
  const legalTypes = useMemo(
    () => new Set(legalActions.map((a) => a.type)),
    [legalActions]
  );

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

  const canPlaceBet =
    view.phase === "betting" &&
    Boolean(actingSeat) &&
    !isSpectator &&
    legalTypes.has("bet");

  const minAllowedBet = actingSeat
    ? Math.min(view.minBet, actingSeat.chips)
    : view.minBet;
  const maxAllowedBet = actingSeat?.chips ?? 0;

  const [selectedSide, setSelectedSide] = useState<BaccaratSide>(
    () => actingSeat?.lastSide ?? "banker"
  );
  const [stagedBet, setStagedBet] = useState<number>(() => {
    if (!actingSeat) return view.minBet;
    const preferred = actingSeat.lastBet > 0 ? actingSeat.lastBet : 50;
    return Math.min(Math.max(minAllowedBet, preferred), actingSeat.chips);
  });

  const actingSeatId = actingSeat?.playerId ?? null;
  const actingSeatChips = actingSeat?.chips ?? 0;
  const actingSeatLastBet = actingSeat?.lastBet ?? 0;
  const actingSeatLastSide = actingSeat?.lastSide ?? "banker";

  useEffect(() => {
    if (view.phase !== "betting" || !actingSeatId) return;
    const minB = Math.min(view.minBet, actingSeatChips);
    const preferred = actingSeatLastBet > 0 ? actingSeatLastBet : 50;
    setStagedBet(Math.min(Math.max(minB, preferred), actingSeatChips));
    setSelectedSide(actingSeatLastSide);
  }, [
    view.phase,
    view.roundNumber,
    view.minBet,
    actingSeatId,
    actingSeatChips,
    actingSeatLastBet,
    actingSeatLastSide,
  ]);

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
      if (view.phase === "betting" && actingSeat && legalTypes.has("bet")) {
        if (key === "p" || key === "1") {
          e.preventDefault();
          setSelectedSide("player");
        } else if (key === "t" || key === "2") {
          e.preventDefault();
          setSelectedSide("tie");
        } else if (key === "b" || key === "3") {
          e.preventDefault();
          setSelectedSide("banker");
        } else if (
          key === "enter" &&
          stagedBet >= minAllowedBet &&
          stagedBet <= maxAllowedBet
        ) {
          e.preventDefault();
          onAction({ type: "bet", side: selectedSide, amount: stagedBet });
        }
      } else if (view.phase === "payout") {
        if ((key === "enter" || key === " ") && legalTypes.has("next_round")) {
          e.preventDefault();
          onAction({ type: "next_round" });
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
    selectedSide,
    stagedBet,
    view.phase,
  ]);

  const counts = useMemo(() => {
    let player = 0;
    let banker = 0;
    let tie = 0;
    for (const entry of view.roadHistory) {
      if (entry.winner === "player") player += 1;
      else if (entry.winner === "banker") banker += 1;
      else tie += 1;
    }
    return { player, banker, tie };
  }, [view.roadHistory]);

  const placedBySide = useMemo(() => {
    const map: Record<BaccaratSide, BaccaratSeatView[]> = {
      player: [],
      banker: [],
      tie: [],
    };
    for (const seat of view.seats) {
      if (seat.hasBet && seat.betSide && seat.betAmount > 0) {
        map[seat.betSide].push(seat);
      }
    }
    return map;
  }, [view.seats]);

  const hasOutcome = view.phase === "payout" || view.phase === "finished";
  const isFinalCoup =
    view.roundNumber >= view.maxRounds ||
    view.seats.every((s) => s.chips <= 0);

  const winnerBanner = useMemo(() => {
    if (!hasOutcome || !view.winner) return null;
    const nat = view.isNatural ? " · NATURAL" : "";
    if (view.winner === "banker") {
      return {
        text: `BANKER WINS ${view.bankerTotal}–${view.playerTotal}${nat}`,
        className:
          "bg-gradient-to-r from-[#5a0d18]/95 via-[#7c1322]/95 to-[#5a0d18]/95 border-[#f4c761] text-amber-100 shadow-[0_0_32px_rgba(244,199,97,0.45)]",
      };
    }
    if (view.winner === "player") {
      return {
        text: `PLAYER WINS ${view.playerTotal}–${view.bankerTotal}${nat}`,
        className:
          "bg-gradient-to-r from-blue-950/95 via-sky-900/95 to-blue-950/95 border-sky-300 text-sky-100 shadow-[0_0_32px_rgba(56,189,248,0.45)]",
      };
    }
    return {
      text: `TIE ${view.playerTotal}–${view.bankerTotal}${nat} · PUSH`,
      className:
        "bg-gradient-to-r from-emerald-950/95 via-emerald-900/95 to-emerald-950/95 border-emerald-300 text-emerald-100 shadow-[0_0_32px_rgba(52,211,153,0.42)]",
    };
  }, [hasOutcome, view.bankerTotal, view.isNatural, view.playerTotal, view.winner]);

  function addChip(denom: number) {
    if (!actingSeat) return;
    setStagedBet((prev) => Math.min(actingSeat.chips, prev + denom));
  }

  function submitBet() {
    if (!actingSeat) return;
    const clamped = Math.min(
      Math.max(minAllowedBet, Math.floor(stagedBet)),
      actingSeat.chips
    );
    if (clamped <= 0) return;
    onAction({ type: "bet", side: selectedSide, amount: clamped });
  }

  function seatOutcomeBadge(seat: BaccaratSeatView): {
    text: string;
    tone: "win" | "lose" | "push" | "neutral";
  } | null {
    if (seat.eliminated) return { text: "OUT", tone: "neutral" };
    if (view.phase === "betting") {
      if (seat.hasBet && seat.betSide) {
        return {
          text: `${sideShort(seat.betSide)} $${seat.betAmount.toLocaleString()}`,
          tone: "neutral",
        };
      }
      return seat.isActive ? { text: "BETTING", tone: "neutral" } : null;
    }
    if (hasOutcome && seat.betAmount > 0) {
      if (seat.outcome === "push") return { text: "PUSH", tone: "push" };
      if (seat.netDelta > 0) {
        return { text: formatSignedDollars(seat.netDelta), tone: "win" };
      }
      if (seat.netDelta < 0) {
        return { text: formatSignedDollars(seat.netDelta), tone: "lose" };
      }
      return { text: "WIN", tone: "win" };
    }
    return null;
  }

  return (
    <div className="felt-monaco relative flex-1 flex flex-col justify-between min-h-full overflow-hidden select-none">
      {/* Subtle grain & curved gold hairline salon borders */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 felt-grain opacity-75" />
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[138%] max-w-[1360px] aspect-[1.85/1] rounded-[50%] border-2 border-amber-300/18"
          style={{
            boxShadow:
              "inset 0 0 90px rgba(244, 199, 97, 0.08), 0 0 80px rgba(0, 0, 0, 0.55)",
          }}
        />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[126%] max-w-[1240px] aspect-[1.9/1] rounded-[50%] border border-amber-200/10" />
        <svg
          viewBox="0 0 1000 180"
          className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[88%] max-w-[820px] h-auto opacity-45"
          aria-hidden="true"
        >
          <defs>
            <path
              id="bac-salon-arc"
              d="M 90,30 A 470,220 0 0,0 910,30"
              fill="none"
            />
          </defs>
          <use
            href="#bac-salon-arc"
            stroke="rgba(243, 201, 105, 0.22)"
            strokeWidth="1"
          />
          <text
            fill="rgba(243, 201, 105, 0.42)"
            fontSize="13"
            fontWeight="600"
            letterSpacing="7"
            dy="-8"
          >
            <textPath href="#bac-salon-arc" startOffset="50%" textAnchor="middle">
              PUNTO BANCO • SALON PRIVÉ • MONACO
            </textPath>
          </text>
        </svg>
      </div>

      {/* Top Bar: Coup Counter, Bead Road, Shoe */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 flex items-start justify-between gap-2 sm:gap-4">
        {/* Left: Coup X / Y + Tally */}
        <div className="flex flex-col gap-1.5 min-w-[88px] sm:min-w-[140px]">
          <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-black/50 border border-amber-300/28 backdrop-blur-sm text-[11px] font-mono text-amber-100 shadow">
            <span className="text-amber-300/75 uppercase tracking-wider text-[10px]">
              Coup
            </span>
            <span className="font-bold">
              {view.roundNumber} / {view.maxRounds}
            </span>
          </div>

          {view.roadHistory.length > 0 && (
            <div className="inline-flex items-center gap-2 self-start px-2.5 py-1 rounded-full bg-black/42 border border-white/12 backdrop-blur-sm text-[10px] font-mono">
              <span className="text-sky-300 font-bold">P {counts.player}</span>
              <span className="text-white/20">·</span>
              <span className="text-amber-300 font-bold">B {counts.banker}</span>
              <span className="text-white/20">·</span>
              <span className="text-emerald-300 font-bold">T {counts.tie}</span>
            </div>
          )}

          {view.shuffledThisRound && view.phase === "betting" && (
            <span className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[10px] text-amber-200">
              <Sparkles className="w-2.5 h-2.5" />
              Fresh Shoe
            </span>
          )}
        </div>

        {/* Center: Bead Road */}
        <div className="flex justify-center">
          <BeadRoad history={view.roadHistory} />
        </div>

        {/* Right: 8-Deck Shoe */}
        <div className="flex justify-end min-w-[76px] sm:min-w-[140px]">
          <CardDeck
            count={view.shoeRemaining}
            label="Shoe"
            size="sm"
            backVariant="crimson"
            shuffling={view.shuffledThisRound && view.phase === "betting"}
          />
        </div>
      </div>

      {/* Center: Dual Velvet Card Zones + Winner Banner + Betting Pads */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center w-full max-w-5xl mx-auto px-3 sm:px-6 py-3 sm:py-5 gap-3 sm:gap-5">
        {/* Dual Card Zones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5 w-full">
          <CardZone
            side="player"
            cards={view.playerCards}
            total={view.playerTotal}
            isWinner={hasOutcome && view.winner === "player"}
            isTie={hasOutcome && view.winner === "tie"}
            isNatural={view.isNatural}
            hasOutcome={hasOutcome}
            roundNumber={view.roundNumber}
            stepDelay={stepDelay}
          />
          <CardZone
            side="banker"
            cards={view.bankerCards}
            total={view.bankerTotal}
            isWinner={hasOutcome && view.winner === "banker"}
            isTie={hasOutcome && view.winner === "tie"}
            isNatural={view.isNatural}
            hasOutcome={hasOutcome}
            roundNumber={view.roundNumber}
            stepDelay={stepDelay}
          />
        </div>

        {/* Winner Banner */}
        <div className="min-h-[34px] flex items-center justify-center">
          <AnimatePresence mode="wait">
            {winnerBanner && (
              <motion.div
                key={`banner-${view.roundNumber}-${winnerBanner.text}`}
                initial={{ opacity: 0, scale: 0.85, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -4 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
                className={cn(
                  "px-5 py-1.5 rounded-full border font-display text-xs sm:text-sm font-bold uppercase tracking-[0.22em] backdrop-blur-md",
                  winnerBanner.className
                )}
              >
                {winnerBanner.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Betting Oval Pads */}
        <div className="flex items-stretch justify-center gap-2 sm:gap-4 w-full max-w-3xl">
          {(["player", "tie", "banker"] as const).map((side) => (
            <BettingPad
              key={side}
              side={side}
              selected={selectedSide === side}
              interactive={canPlaceBet}
              isWinningSide={hasOutcome && view.winner === side}
              isPushSide={
                hasOutcome && view.winner === "tie" && side !== "tie"
              }
              placedSeats={placedBySide[side]}
              stagedAmount={
                canPlaceBet && selectedSide === side && stagedBet > 0
                  ? stagedBet
                  : null
              }
              onSelect={() => setSelectedSide(side)}
            />
          ))}
        </div>
      </div>

      {/* Bottom Dock: Seated Players + Chips / Actions */}
      <div className="relative z-20 shrink-0 w-full bg-[#160407]/88 backdrop-blur-md border-t border-amber-300/22 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="max-w-6xl mx-auto flex flex-col gap-2.5">
          {/* Seated Bankrolls */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
            {view.seats.map((seat) => {
              const badgeInfo = seatOutcomeBadge(seat);
              const isViewer = viewerId === seat.playerId;
              return (
                <TableSeat
                  key={seat.playerId}
                  player={seat.player}
                  isActive={view.phase === "betting" && seat.isActive}
                  isFolded={seat.eliminated}
                  subtitle={`$${seat.chips.toLocaleString()}`}
                  compact={view.seats.length >= 3}
                  className={cn(
                    "bg-black/52",
                    isViewer &&
                      !(view.phase === "betting" && seat.isActive) &&
                      "border-amber-200/35"
                  )}
                >
                  {badgeInfo && (
                    <span
                      className={cn(
                        "ml-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wide border shrink-0",
                        badgeInfo.tone === "win" &&
                          "bg-emerald-500/22 text-emerald-200 border-emerald-300/45",
                        badgeInfo.tone === "lose" &&
                          "bg-rose-600/24 text-rose-200 border-rose-400/40",
                        badgeInfo.tone === "push" &&
                          "bg-slate-200/20 text-slate-100 border-slate-200/40",
                        badgeInfo.tone === "neutral" &&
                          "bg-white/10 text-amber-100 border-amber-200/20"
                      )}
                    >
                      {badgeInfo.text}
                    </span>
                  )}
                </TableSeat>
              );
            })}
          </div>

          {/* Contextual Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 min-h-[44px]">
            {view.phase === "betting" && (
              <>
                {canPlaceBet ? (
                  <>
                    <div className="flex items-center gap-2">
                      {BACCARAT_CHIP_DENOMS.map((denom) => {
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

                    <div className="h-7 w-px bg-amber-200/18 hidden sm:block" />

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
                        disabled={
                          stagedBet === maxAllowedBet || maxAllowedBet === 0
                        }
                        onClick={() => setStagedBet(maxAllowedBet)}
                      >
                        All-In
                      </Button>
                    </div>

                    <Button
                      variant="primary"
                      size="md"
                      disabled={
                        stagedBet < minAllowedBet || stagedBet > maxAllowedBet
                      }
                      onClick={submitBet}
                      className="min-w-[164px] font-semibold"
                    >
                      Deal Coup · ${stagedBet.toLocaleString()}
                    </Button>
                  </>
                ) : (
                  <p className="text-xs sm:text-sm text-amber-100/80 font-medium text-center">
                    {viewerSeat?.eliminated
                      ? "You are out of chips — watching the remaining seats."
                      : viewerSeat?.hasBet && viewerSeat.betSide
                        ? `Wager of $${viewerSeat.betAmount.toLocaleString()} locked on ${SIDE_META[viewerSeat.betSide].title} — waiting for the table…`
                        : "Waiting for players to place their wagers…"}
                  </p>
                )}
              </>
            )}

            {view.phase === "payout" && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <span className="text-xs sm:text-sm font-medium text-amber-100/85 text-center">
                  {view.statusText}
                </span>
                {!isSpectator && legalTypes.has("next_round") && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => onAction({ type: "next_round" })}
                    className="min-w-[144px] font-semibold"
                  >
                    {isFinalCoup ? (
                      <>
                        <Trophy className="w-4 h-4" />
                        Finish Session
                      </>
                    ) : (
                      <>
                        Next Coup
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}

            {view.phase === "finished" && (
              <div className="flex items-center justify-center gap-2 text-amber-100 text-sm font-semibold">
                <Trophy className="w-4 h-4 text-[#f4c761]" />
                <span>{view.result?.summary ?? "Session complete."}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
