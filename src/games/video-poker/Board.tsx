"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Coins,
  Crown,
  Lightbulb,
  Sparkles,
  Trophy,
} from "lucide-react";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { Button } from "@/components/ui/Button";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  MAX_COINS,
  PAYTABLE,
  PAYTABLE_ROWS,
  getRecommendedHold,
} from "./engine";
import type { VideoPokerAction, VideoPokerView } from "./types";

const COIN_COLUMNS = [1, 2, 3, 4, 5] as const;
const CARD_SLOTS = [0, 1, 2, 3, 4] as const;

function formatDollars(amount: number): string {
  return `$${amount.toLocaleString()}`;
}

export default function Board({
  view,
  canAct,
  onAction,
  settings,
}: GameBoardProps<VideoPokerView, VideoPokerAction>) {
  const maxCoins = Math.min(MAX_COINS, Math.max(0, view.credits));

  const [selectedCoins, setSelectedCoins] = useState<number>(() =>
    Math.min(MAX_COINS, Math.max(1, view.lastBet || MAX_COINS))
  );
  const [localHeld, setLocalHeld] = useState<boolean[]>([
    false,
    false,
    false,
    false,
    false,
  ]);
  const [hintVisible, setHintVisible] = useState(false);

  // Reset per-hand hold selection and hint highlight when moving between hands/phases
  useEffect(() => {
    setLocalHeld([false, false, false, false, false]);
    setHintVisible(false);
  }, [view.handNumber, view.phase]);

  const effectiveBet =
    view.phase === "betting"
      ? maxCoins > 0
        ? Math.min(Math.max(1, selectedCoins), maxCoins)
        : 0
      : view.currentBet;

  const recommendedHold = useMemo(() => {
    if (view.phase !== "holding" || view.hand.length !== 5) {
      return [false, false, false, false, false];
    }
    return getRecommendedHold(view.hand);
  }, [view.phase, view.hand]);

  const showHint = settings.showHints && hintVisible && view.phase === "holding";

  const winningIndexSet = useMemo(() => {
    if (
      (view.phase !== "result" && view.phase !== "finished") ||
      !view.evaluation ||
      view.evaluation.key === "none"
    ) {
      return new Set<number>();
    }
    return new Set<number>(view.evaluation.winningIndices);
  }, [view.phase, view.evaluation]);

  const replacedIndexSet = useMemo(
    () => new Set<number>(view.replacedIndices),
    [view.replacedIndices]
  );

  const isWinner =
    (view.phase === "result" || view.phase === "finished") &&
    view.lastWin > 0 &&
    view.evaluation !== null &&
    view.evaluation.key !== "none";

  const isLastHandOfSession =
    view.handNumber >= view.maxRounds || view.credits <= 0;

  const displayHandNumber =
    view.phase === "betting"
      ? Math.min(view.handNumber + 1, view.maxRounds)
      : Math.max(1, view.handNumber);

  const toggleHold = useCallback(
    (index: number) => {
      if (!canAct || view.phase !== "holding") return;
      setLocalHeld((prev) => {
        const next = [...prev];
        next[index] = !next[index];
        return next;
      });
    },
    [canAct, view.phase]
  );

  const handleBetOne = useCallback(() => {
    if (!canAct || view.phase !== "betting" || maxCoins < 1) return;
    setSelectedCoins((prev) => {
      const clamped = Math.min(Math.max(1, prev), maxCoins);
      return clamped >= maxCoins ? 1 : clamped + 1;
    });
  }, [canAct, view.phase, maxCoins]);

  const handleBetMax = useCallback(() => {
    if (!canAct || view.phase !== "betting" || maxCoins < 1) return;
    setSelectedCoins(maxCoins);
  }, [canAct, view.phase, maxCoins]);

  const handlePrimaryAction = useCallback(() => {
    if (!canAct) return;
    if (view.phase === "betting") {
      if (effectiveBet < 1) return;
      onAction({ type: "deal", coins: effectiveBet });
      return;
    }
    if (view.phase === "holding") {
      onAction({ type: "draw", held: [...localHeld] });
      return;
    }
    if (view.phase === "result") {
      onAction({ type: "next_hand" });
    }
  }, [canAct, view.phase, effectiveBet, localHeld, onAction]);

  // Keyboard shortcuts: 1–5 to toggle HOLD during holding, Space/Enter to Deal/Draw/Next Hand
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (view.phase === "holding" && canAct) {
        if (event.key >= "1" && event.key <= "5") {
          event.preventDefault();
          toggleHold(Number(event.key) - 1);
          return;
        }
      }

      if (event.key === " " || event.key === "Enter") {
        // Let focused buttons outside the cabinet's primary flow handle their own activation
        if (
          target &&
          (target.tagName === "BUTTON" || target.tagName === "A") &&
          !target.hasAttribute("data-vp-primary")
        ) {
          return;
        }
        if (
          canAct &&
          (view.phase === "betting" ||
            view.phase === "holding" ||
            view.phase === "result")
        ) {
          event.preventDefault();
          handlePrimaryAction();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canAct, view.phase, toggleHold, handlePrimaryAction]);

  const flipStagger = animDuration(settings.animationSpeed, 0.055);
  const netCredits = view.credits - view.startingCredits;
  const heldCount = localHeld.filter(Boolean).length;

  return (
    <div className="felt-royal relative flex-1 w-full flex flex-col items-center justify-between px-3 py-3 sm:px-6 sm:py-5 gap-3 sm:gap-4 select-none">
      {/* Arcade Cabinet Outer Frame */}
      <div className="w-full max-w-4xl flex-1 flex flex-col justify-between gap-3 sm:gap-4">
        {/* TOP: 9/6 Jacks or Better LED Paytable */}
        <section
          aria-label="9/6 Jacks or Better Paytable"
          className="rounded-2xl bg-[#040d24]/90 border-2 border-amber-400/55 shadow-[0_0_0_1px_rgba(251,191,36,0.18),0_0_32px_rgba(250,204,21,0.12),inset_0_2px_20px_rgba(0,0,0,0.75)] overflow-hidden"
        >
          {/* Cabinet Marquee Header */}
          <div className="flex items-center justify-between px-3 py-1.5 sm:px-4 bg-gradient-to-r from-[#0b1f52] via-[#13327a] to-[#0b1f52] border-b border-amber-400/40">
            <div className="flex items-center gap-2">
              <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.75)]" />
              <span className="font-display text-xs sm:text-sm font-bold tracking-[0.14em] uppercase text-amber-200 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]">
                Jacks or Better · 9/6
              </span>
            </div>
            <span className="font-mono text-[10px] sm:text-xs tracking-wider text-amber-300/85">
              1 CREDIT = {formatDollars(view.coinValue)}
            </span>
          </div>

          {/* Paytable Matrix */}
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-[11px] sm:text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-amber-400/30 bg-[#07163b]/95 text-amber-300/75">
                  <th className="text-left font-sans font-semibold tracking-wider uppercase px-3 py-1 sm:px-4 text-[10px] sm:text-[11px]">
                    Hand
                  </th>
                  {COIN_COLUMNS.map((coin) => {
                    const isActiveCol = effectiveBet === coin;
                    const isClickable =
                      canAct && view.phase === "betting" && coin <= maxCoins;
                    return (
                      <th
                        key={coin}
                        onClick={
                          isClickable ? () => setSelectedCoins(coin) : undefined
                        }
                        className={cn(
                          "w-[11.5%] sm:w-[12%] text-right px-2 py-1 sm:px-3 font-bold transition-colors",
                          isClickable && "cursor-pointer hover:bg-amber-400/15",
                          isActiveCol &&
                            "bg-amber-400/25 text-amber-100 border-x border-amber-300/60 shadow-[inset_0_0_12px_rgba(251,191,36,0.28)]"
                        )}
                      >
                        <span className="inline-flex items-center justify-end gap-0.5">
                          {coin === 5 && (
                            <Sparkles className="w-2.5 h-2.5 text-amber-300 hidden sm:inline" />
                          )}
                          {coin}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {PAYTABLE_ROWS.map((row) => {
                  const isWinningRow =
                    (view.phase === "result" || view.phase === "finished") &&
                    view.evaluation?.key === row.key;
                  const isDealtPreviewRow =
                    view.phase === "holding" && view.evaluation?.key === row.key;
                  const payouts = PAYTABLE[row.key];

                  return (
                    <tr
                      key={row.key}
                      className={cn(
                        "border-b border-blue-900/50 last:border-b-0 transition-colors",
                        isWinningRow &&
                          "bg-amber-400/28 text-amber-50 animate-pulse shadow-[inset_0_0_18px_rgba(251,191,36,0.4)]",
                        !isWinningRow &&
                          isDealtPreviewRow &&
                          "bg-sky-400/18 text-amber-100",
                        !isWinningRow &&
                          !isDealtPreviewRow &&
                          row.key === "royal_flush" &&
                          "bg-amber-500/8 text-amber-200",
                        !isWinningRow &&
                          !isDealtPreviewRow &&
                          row.key !== "royal_flush" &&
                          "text-amber-300/80"
                      )}
                    >
                      <td
                        className={cn(
                          "font-sans uppercase tracking-wide px-3 py-0.5 sm:py-1 sm:px-4 whitespace-nowrap",
                          (isWinningRow || row.key === "royal_flush") && "font-bold",
                          isWinningRow && "text-amber-100",
                          !isWinningRow && isDealtPreviewRow && "text-amber-100 font-semibold"
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {row.label}
                          {isDealtPreviewRow && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-sky-300/25 text-sky-100 border border-sky-300/40">
                              MADE
                            </span>
                          )}
                        </span>
                      </td>
                      {payouts.map((amount, idx) => {
                        const coin = idx + 1;
                        const isActiveCol = effectiveBet === coin;
                        const isWinningCell = isWinningRow && isActiveCol;
                        const isClickable =
                          canAct && view.phase === "betting" && coin <= maxCoins;
                        return (
                          <td
                            key={coin}
                            onClick={
                              isClickable
                                ? () => setSelectedCoins(coin)
                                : undefined
                            }
                            className={cn(
                              "text-right px-2 py-0.5 sm:py-1 sm:px-3 transition-colors",
                              isClickable && "cursor-pointer",
                              isActiveCol &&
                                !isWinningCell &&
                                "bg-amber-400/18 text-amber-100 font-semibold border-x border-amber-300/45",
                              isWinningCell &&
                                "bg-amber-300 text-[#120d03] font-extrabold border-x border-amber-100 shadow-[0_0_16px_rgba(253,224,71,0.85)]",
                              row.key === "royal_flush" &&
                                coin === 5 &&
                                !isWinningCell &&
                                "font-bold text-amber-200"
                            )}
                          >
                            {amount.toLocaleString()}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* MIDDLE: Status Marquee + 5 Cards + Hint Control */}
        <section className="flex-1 flex flex-col items-center justify-center gap-3 sm:gap-4 py-1">
          {/* Dynamic Result / Prompt Banner */}
          <div className="min-h-[38px] sm:min-h-[44px] flex items-center justify-center">
            <AnimatePresence mode="wait">
              {isWinner && view.evaluation ? (
                <motion.div
                  key={`win-${view.handNumber}`}
                  initial={{ opacity: 0, scale: 0.84, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 22,
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 text-[#160f02] px-4 py-1.5 sm:px-6 sm:py-2 font-display font-bold tracking-wider uppercase text-xs sm:text-base border border-amber-100 shadow-[0_0_28px_rgba(250,204,21,0.65)]"
                >
                  <Trophy className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span>
                    {view.evaluation.label}! +{view.lastWin.toLocaleString()}{" "}
                    ({formatDollars(view.lastWin * view.coinValue)})
                  </span>
                </motion.div>
              ) : view.phase === "result" ? (
                <motion.div
                  key={`loss-${view.handNumber}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#06112b]/85 border border-blue-400/35 text-blue-200/85 px-4 py-1.5 font-mono text-xs sm:text-sm tracking-widest uppercase"
                >
                  No Win · {isLastHandOfSession ? "Final Hand Complete" : "Try Again"}
                </motion.div>
              ) : view.phase === "finished" ? (
                <motion.div
                  key="finished"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-4 py-1.5 sm:px-6 font-mono text-xs sm:text-sm font-semibold tracking-wider uppercase border",
                    netCredits >= 0 && view.credits > 0
                      ? "bg-emerald-500/20 border-emerald-300/50 text-emerald-100"
                      : "bg-[#06112b]/90 border-amber-400/40 text-amber-200"
                  )}
                >
                  <Trophy className="w-4 h-4 text-amber-300" />
                  <span>
                    Session Over · {view.credits.toLocaleString()} credits (
                    {netCredits >= 0 ? "+" : ""}
                    {netCredits.toLocaleString()})
                  </span>
                </motion.div>
              ) : view.phase === "holding" &&
                view.evaluation &&
                view.evaluation.key !== "none" ? (
                <motion.div
                  key={`dealt-${view.handNumber}`}
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-2 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-100 px-4 py-1.5 font-mono text-xs sm:text-sm font-bold tracking-widest uppercase shadow-[0_0_20px_rgba(251,191,36,0.28)]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  Dealt: {view.evaluation.label}
                </motion.div>
              ) : (
                <motion.div
                  key={`prompt-${view.phase}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="text-center font-mono text-[11px] sm:text-xs tracking-[0.16em] uppercase text-blue-100/75"
                >
                  {view.phase === "betting"
                    ? "Bet 1–5 credits & press Deal · Space / Enter"
                    : "Click cards or press 1–5 to hold"}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 5-Card Row */}
          <div className="flex items-end justify-center gap-1.5 sm:gap-3.5 md:gap-4 w-full">
            {CARD_SLOTS.map((index) => {
              const card = view.hand[index] ?? null;
              const isHoldingPhase = view.phase === "holding";
              const isResultPhase =
                view.phase === "result" || view.phase === "finished";
              const isHeld = isHoldingPhase
                ? localHeld[index]
                : isResultPhase
                  ? Boolean(view.held[index])
                  : false;
              const isRecommended = showHint && Boolean(recommendedHold[index]);
              const isWinningCard = winningIndexSet.has(index);
              const isDimmed = isResultPhase && isWinner && !isWinningCard;
              const wasReplaced = isResultPhase && replacedIndexSet.has(index);
              const interactive = isHoldingPhase && canAct && card !== null;

              const cardKey = card
                ? `${view.handNumber}-${index}-${card.id}`
                : `back-${index}`;

              return (
                <div
                  key={index}
                  className="flex flex-col items-center gap-1.5 sm:gap-2"
                >
                  {/* Glowing HELD / Hint Pill Above Card */}
                  <div className="h-6 sm:h-7 flex items-center justify-center">
                    <AnimatePresence mode="wait">
                      {isHeld ? (
                        <motion.span
                          key="held-pill"
                          initial={{ opacity: 0, y: 6, scale: 0.8 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.85 }}
                          transition={{ duration: 0.14 }}
                          className="inline-flex items-center justify-center rounded-md bg-amber-400 text-[#160f02] border border-amber-100 px-2 sm:px-3 py-0.5 font-mono text-[10px] sm:text-xs font-extrabold tracking-[0.18em] shadow-[0_0_14px_rgba(251,191,36,0.8)]"
                        >
                          HELD
                        </motion.span>
                      ) : isRecommended ? (
                        <motion.span
                          key="hint-pill"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="inline-flex items-center justify-center rounded-md bg-emerald-400/20 text-emerald-200 border border-emerald-300/65 px-1.5 sm:px-2.5 py-0.5 font-mono text-[9px] sm:text-[10px] font-bold tracking-wider uppercase shadow-[0_0_10px_rgba(52,211,153,0.4)]"
                        >
                          KEEP
                        </motion.span>
                      ) : wasReplaced ? (
                        <motion.span
                          key="drawn-pill"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 0.75 }}
                          exit={{ opacity: 0 }}
                          className="font-mono text-[9px] sm:text-[10px] tracking-widest uppercase text-sky-200/70"
                        >
                          DRAW
                        </motion.span>
                      ) : null}
                    </AnimatePresence>
                  </div>

                  {/* Card Container */}
                  <div
                    className={cn(
                      "rounded-xl transition-all duration-150",
                      isWinningCard &&
                        "ring-2 sm:ring-[3px] ring-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.75)]",
                      isRecommended &&
                        !isHeld &&
                        "ring-2 ring-emerald-300/80 ring-offset-2 ring-offset-[#0a1d4a] shadow-[0_0_18px_rgba(52,211,153,0.4)]"
                    )}
                  >
                    <PlayingCard
                      key={cardKey}
                      card={card}
                      faceDown={!card || view.phase === "betting"}
                      size="lg"
                      backVariant="navy"
                      selected={isHeld && isHoldingPhase}
                      dimmed={isDimmed}
                      disabled={!interactive}
                      onClick={interactive ? () => toggleHold(index) : undefined}
                      delay={
                        isHoldingPhase
                          ? index * flipStagger
                          : wasReplaced
                            ? 0.04
                            : 0
                      }
                      className="w-[62px] h-[90px] sm:w-24 sm:h-[138px] md:w-[108px] md:h-[156px]"
                    />
                  </div>

                  {/* Tactile HOLD / Keycap Button Below Card */}
                  <div className="h-7 sm:h-8 flex items-center justify-center">
                    {isHoldingPhase ? (
                      <button
                        type="button"
                        disabled={!canAct}
                        onClick={() => toggleHold(index)}
                        aria-pressed={isHeld}
                        aria-label={`Hold card ${index + 1}`}
                        className={cn(
                          "h-6 sm:h-7 px-2 sm:px-3.5 rounded-lg font-mono text-[10px] sm:text-xs font-bold tracking-wider uppercase border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-95",
                          isHeld
                            ? "bg-amber-400/25 text-amber-100 border-amber-300/75 shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                            : "bg-[#06112b]/80 text-blue-200/80 border-blue-400/30 hover:border-amber-300/50 hover:text-amber-100"
                        )}
                      >
                        <span className="hidden sm:inline">
                          {isHeld ? "Held" : "Hold"}{" "}
                        </span>
                        <span className="opacity-70">{index + 1}</span>
                      </button>
                    ) : (
                      <span className="font-mono text-[10px] text-blue-200/35 tracking-widest">
                        {index + 1}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Optional Hint Controls (when settings.showHints is enabled) */}
          <div className="min-h-[30px] flex items-center justify-center gap-2">
            {settings.showHints && view.phase === "holding" && canAct && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setHintVisible((prev) => !prev)}
                  className={cn(
                    "h-7 px-3 text-xs border",
                    hintVisible
                      ? "bg-emerald-400/15 text-emerald-200 border-emerald-300/50 hover:bg-emerald-400/20"
                      : "text-blue-200/80 border-blue-400/25 hover:border-amber-300/40 hover:text-amber-100"
                  )}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {hintVisible ? "Hide Hint" : "Hint"}
                </Button>
                {hintVisible && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setLocalHeld([...recommendedHold])}
                    className="h-7 px-3 text-xs text-emerald-200 border border-emerald-300/40 bg-emerald-500/10 hover:bg-emerald-500/20"
                  >
                    {recommendedHold.some(Boolean)
                      ? "Apply Optimal Hold"
                      : "Discard All"}
                  </Button>
                )}
              </>
            )}
            {view.phase === "holding" && !settings.showHints && (
              <span className="font-mono text-[11px] text-blue-200/55">
                {heldCount === 0
                  ? "Drawing all 5 cards"
                  : heldCount === 5
                    ? "Standing pat (all 5 held)"
                    : `Holding ${heldCount}, drawing ${5 - heldCount}`}
              </span>
            )}
          </div>
        </section>

        {/* BOTTOM: Casino Console Bar */}
        <section
          aria-label="Game Console"
          className="rounded-2xl bg-[#040d24]/92 border-2 border-amber-400/45 shadow-[0_12px_36px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(251,191,36,0.2)] p-3 sm:p-4 flex flex-col gap-3"
        >
          {/* Telemetry Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div className="rounded-xl bg-[#07163b]/90 border border-blue-400/25 px-3 py-2 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-widest text-blue-200/65">
                Hand
              </span>
              <span className="font-mono text-sm sm:text-base font-bold text-amber-100 tabular-nums">
                {displayHandNumber} / {view.maxRounds}
              </span>
            </div>

            <div className="rounded-xl bg-[#07163b]/90 border border-amber-400/35 px-3 py-2 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-widest text-amber-300/75">
                Credits
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-sm sm:text-base font-extrabold text-amber-300 tabular-nums drop-shadow-[0_0_8px_rgba(251,191,36,0.35)]">
                  {view.credits.toLocaleString()}
                </span>
                <span className="font-mono text-[11px] text-amber-200/65 tabular-nums">
                  ({formatDollars(view.credits * view.coinValue)})
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#07163b]/90 border border-blue-400/25 px-3 py-2 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-widest text-blue-200/65">
                Bet
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-sm sm:text-base font-bold text-amber-100 tabular-nums">
                  {effectiveBet} {effectiveBet === 1 ? "Coin" : "Coins"}
                </span>
                <span className="font-mono text-[11px] text-blue-200/60 tabular-nums">
                  ({formatDollars(effectiveBet * view.coinValue)})
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#07163b]/90 border border-blue-400/25 px-3 py-2 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-widest text-blue-200/65">
                Last Win
              </span>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={cn(
                    "font-mono text-sm sm:text-base font-extrabold tabular-nums",
                    view.lastWin > 0
                      ? "text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                      : "text-blue-200/50"
                  )}
                >
                  {view.lastWin > 0 ? `+${view.lastWin.toLocaleString()}` : "0"}
                </span>
                {view.lastWin > 0 && (
                  <span className="font-mono text-[11px] text-emerald-200/75 tabular-nums">
                    ({formatDollars(view.lastWin * view.coinValue)})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={!canAct || view.phase !== "betting" || maxCoins < 1}
                onClick={handleBetOne}
                className="bg-[#0d2254] hover:bg-[#143073] border-blue-400/35 text-blue-50 font-mono text-xs sm:text-sm uppercase tracking-wider px-3 sm:px-4"
              >
                <Coins className="w-4 h-4 text-amber-300" />
                Bet One
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={!canAct || view.phase !== "betting" || maxCoins < 1}
                onClick={handleBetMax}
                className={cn(
                  "font-mono text-xs sm:text-sm uppercase tracking-wider px-3 sm:px-4",
                  effectiveBet === maxCoins && view.phase === "betting"
                    ? "border-amber-300/80 bg-amber-400/18 text-amber-100"
                    : "border-amber-400/40 text-amber-200 hover:bg-amber-400/12 hover:border-amber-300/70"
                )}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                {maxCoins === MAX_COINS ? "Max 5" : `Max ${maxCoins}`}
              </Button>
            </div>

            <Button
              type="button"
              variant="primary"
              size="lg"
              data-vp-primary="true"
              disabled={
                !canAct ||
                view.phase === "finished" ||
                (view.phase === "betting" && effectiveBet < 1)
              }
              onClick={handlePrimaryAction}
              className="flex-1 sm:flex-none sm:min-w-[200px] bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:via-amber-300 hover:to-amber-400 text-[#140e02] font-mono font-extrabold text-sm sm:text-base tracking-[0.18em] uppercase border border-amber-100/80 shadow-[0_6px_22px_rgba(251,191,36,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]"
            >
              {view.phase === "betting" && "DEAL"}
              {view.phase === "holding" && "DRAW"}
              {view.phase === "result" && (
                <>
                  {isLastHandOfSession ? "FINISH" : "NEXT HAND"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
              {view.phase === "finished" && "SESSION COMPLETE"}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
