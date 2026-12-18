"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Crown, Dices, Lock, Sparkles, Trophy } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { playSound } from "@/lib/game-engine/sound";
import { cn } from "@/lib/utils";
import { isYahtzeeDice, scoreCategory } from "./engine";
import {
  CATEGORY_META,
  LOWER_CATEGORIES,
  MAX_ROLLS_PER_TURN,
  UPPER_BONUS_POINTS,
  UPPER_BONUS_THRESHOLD,
  UPPER_CATEGORIES,
  YAHTZEE_BONUS_POINTS,
  type YahtzeeAction,
  type YahtzeeCategory,
  type YahtzeeView,
} from "./types";

const PIP_POSITIONS: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function IvoryDie({
  value,
  held,
  disabled,
  dimmed,
  rollKey,
  size = "lg",
  onClick,
}: {
  value: number;
  held: boolean;
  disabled: boolean;
  dimmed: boolean;
  rollKey: number;
  size?: "sm" | "lg";
  onClick?: () => void;
}) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  const isSmall = size === "sm";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      key={held ? `held-${value}` : `roll-${rollKey}-${value}`}
      initial={held || rollKey === 0 ? false : { rotate: -18, scale: 0.84, y: -8 }}
      animate={{ rotate: 0, scale: held ? 1.04 : 1, y: held ? -4 : 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
      className={cn(
        "relative select-none rounded-2xl transition-shadow focus:outline-none",
        isSmall ? "w-10 h-10 rounded-lg" : "w-14 h-14 sm:w-20 sm:h-20",
        "bg-gradient-to-br from-[#fffdf7] via-[#f5eedc] to-[#e4d5b7]",
        "border shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_2px_2px_rgba(255,255,255,0.9),inset_0_-3px_6px_rgba(120,92,54,0.28)]",
        held
          ? "border-[#f0c975] ring-3 ring-[#d9ab4e] ring-offset-2 ring-offset-[#2d0c14]"
          : "border-[#cbb58d]",
        !disabled && "cursor-pointer hover:-translate-y-1 hover:shadow-[0_14px_28px_rgba(0,0,0,0.55)]",
        disabled && "cursor-default",
        dimmed && "opacity-45 saturate-50"
      )}
      aria-label={`Die ${value}${held ? ", held" : ""}`}
      aria-pressed={held}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={value === 1 ? 12 : 9.2}
            fill={value === 1 ? "#8f1d2c" : "#1f1713"}
          />
        ))}
      </svg>
      {held && !isSmall && (
        <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold tracking-widest uppercase bg-[#d9ab4e] text-[#1a1207] shadow-md border border-[#fff0c2]/60 whitespace-nowrap">
          <Lock className="w-2.5 h-2.5" />
          Held
        </span>
      )}
    </motion.button>
  );
}

export default function YahtzeeBoard({
  view,
  canAct,
  onAction,
  settings,
}: GameBoardProps<YahtzeeView, YahtzeeAction>) {
  const [hoveredCat, setHoveredCat] = useState<YahtzeeCategory | null>(null);

  const activePlayer = view.players[view.currentPlayerIndex];
  const hasRolled = view.rollsLeft < MAX_ROLLS_PER_TURN;
  const canRoll = canAct && view.phase === "playing" && view.rollsLeft > 0;
  const canToggleHold =
    canAct && view.phase === "playing" && hasRolled && view.rollsLeft > 0;
  const canScore = canAct && view.phase === "playing" && hasRolled;

  const activeCard = activePlayer ? view.scorecards[activePlayer.id] : null;
  const activeTotals = activePlayer ? view.totals[activePlayer.id] : null;
  const isBonusYahtzee = Boolean(
    hasRolled && activeCard && isYahtzeeDice(view.dice) && activeCard.yahtzee === 50
  );
  const rolledYahtzee = hasRolled && isYahtzeeDice(view.dice);

  // Keyboard shortcuts: Space to roll, 1-5 to toggle hold
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === "Space" && canRoll) {
        e.preventDefault();
        onAction({ type: "roll" });
      } else if (canToggleHold && e.key >= "1" && e.key <= "5") {
        e.preventDefault();
        const idx = Number(e.key) - 1;
        playSound("tick", settings.soundEnabled);
        onAction({ type: "toggle_hold", index: idx });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canRoll, canToggleHold, onAction, settings.soundEnabled]);

  const upperProgress = activeTotals
    ? Math.min(100, Math.round((activeTotals.upperSubtotal / UPPER_BONUS_THRESHOLD) * 100))
    : 0;

  function handleToggleHold(index: number) {
    if (!canToggleHold) return;
    playSound("tick", settings.soundEnabled);
    onAction({ type: "toggle_hold", index });
  }

  function handleScore(category: YahtzeeCategory) {
    if (!canScore || !activeCard || activeCard[category] !== null) return;
    setHoveredCat(null);
    onAction({ type: "score", category });
  }

  function renderCategoryRow(category: YahtzeeCategory) {
    const meta = CATEGORY_META[category];
    const isHovered = hoveredCat === category;
    const activeOpen = Boolean(activeCard && activeCard[category] === null);
    const previewPts =
      canScore && activeOpen ? scoreCategory(view.dice, category, isBonusYahtzee) : null;
    const isStrongPreview =
      previewPts !== null &&
      ((category === "yahtzee" && previewPts === 50) ||
        (category === "large_straight" && previewPts === 40) ||
        (category === "small_straight" && previewPts === 30) ||
        (category === "full_house" && previewPts === 25) ||
        previewPts >= 22);

    return (
      <tr
        key={category}
        onMouseEnter={() => setHoveredCat(category)}
        onMouseLeave={() => setHoveredCat(null)}
        onClick={() => activeOpen && handleScore(category)}
        className={cn(
          "border-b border-[#d9ab4e]/12 transition-colors",
          canScore && activeOpen && "cursor-pointer",
          canScore && activeOpen && isHovered && "bg-[#d9ab4e]/16",
          isStrongPreview && !isHovered && "bg-amber-400/[0.06]"
        )}
      >
        <td className="py-1.5 sm:py-2 pl-3 sm:pl-4 pr-2">
          <div className="flex items-center gap-2 min-w-0">
            {meta.pipFace && (
              <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#f5eedc] text-[#2a1216] font-mono text-xs font-bold shrink-0 shadow-xs">
                {meta.pipFace}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <div className="text-xs sm:text-sm font-medium text-[#f5f0e6] truncate">
                {meta.label}
              </div>
              <div className="text-[10px] text-[#c8b99e]/70 hidden sm:block">
                {meta.hint}
              </div>
            </div>
          </div>
        </td>

        {view.players.map((player) => {
          const isActiveCol = player.id === activePlayer?.id && view.phase === "playing";
          const recorded = view.scorecards[player.id]?.[category] ?? null;
          const isLastScored =
            view.lastScored?.playerId === player.id &&
            view.lastScored?.category === category;

          return (
            <td
              key={player.id}
              className={cn(
                "py-1.5 sm:py-2 px-2 sm:px-3 text-center font-mono text-xs sm:text-sm w-16 sm:w-20 border-l border-[#d9ab4e]/10",
                isActiveCol && "bg-[#d9ab4e]/[0.06]",
                isLastScored && "bg-emerald-500/15"
              )}
            >
              {recorded !== null ? (
                <span
                  className={cn(
                    "font-semibold",
                    recorded === 0 ? "text-white/35" : "text-[#f5f0e6]",
                    isLastScored && "text-emerald-300"
                  )}
                >
                  {recorded}
                </span>
              ) : isActiveCol && previewPts !== null ? (
                <span
                  className={cn(
                    "inline-flex items-center justify-center min-w-[2rem] px-1.5 py-0.5 rounded-md font-bold transition-transform",
                    isHovered && "scale-105",
                    previewPts === 0
                      ? "text-rose-200/55 bg-rose-500/10 border border-rose-400/20"
                      : isStrongPreview
                        ? "text-[#1a1207] bg-[#f0c975] shadow-sm shadow-amber-500/30"
                        : "text-[#f7d88b] bg-[#d9ab4e]/20 border border-[#d9ab4e]/40"
                  )}
                >
                  +{previewPts}
                </span>
              ) : (
                <span className="text-white/15">—</span>
              )}
            </td>
          );
        })}
      </tr>
    );
  }

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col lg:flex-row gap-5 items-stretch lg:items-start justify-center">
      {/* Left Column: Dice Tray & Player Strip */}
      <div className="w-full lg:w-[46%] flex flex-col gap-4">
        {/* Player Standings Strip */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {view.players.map((player) => {
            const isActive = player.id === activePlayer?.id && view.phase === "playing";
            const total = view.totals[player.id]?.grandTotal ?? 0;
            const isWinner = view.result?.winners.includes(player.id);
            return (
              <div
                key={player.id}
                className={cn(
                  "flex-1 min-w-[120px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl border backdrop-blur-sm transition-all",
                  isActive
                    ? "bg-[#3d111b]/90 border-[#d9ab4e]/75 shadow-lg shadow-black/40"
                    : "bg-black/30 border-white/10"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    name={player.name}
                    src={player.avatarUrl}
                    color={player.avatarColor}
                    isAI={player.isAI}
                    size="sm"
                    ring={isActive}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold text-[#f5f0e6] truncate flex items-center gap-1">
                      {player.name}
                      {isWinner && <Crown className="w-3.5 h-3.5 text-[#f0c975] shrink-0" />}
                    </div>
                    <div className="text-[10px] text-[#d9ab4e]/80">
                      {isActive ? "Rolling" : `${view.totals[player.id]?.filledCount ?? 0}/13`}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-lg font-bold text-[#f7d88b]">{total}</div>
              </div>
            );
          })}
        </div>

        {/* Crimson Velvet & Brass Dice Tray */}
        <div className="relative rounded-3xl p-5 sm:p-7 bg-gradient-to-b from-[#4a1421]/95 via-[#320c16]/95 to-[#21070e]/95 border-2 border-[#d9ab4e]/45 table-rail flex flex-col items-center gap-6">
          {/* Round Pill */}
          <div className="w-full flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wider uppercase bg-black/35 border border-[#d9ab4e]/30 text-[#f0c975]">
              Round {view.round} of {view.totalRounds}
            </span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: MAX_ROLLS_PER_TURN }, (_, i) => {
                const available = i < view.rollsLeft;
                return (
                  <span
                    key={i}
                    className={cn(
                      "w-2.5 h-2.5 rounded-full transition-colors border",
                      available
                        ? "bg-[#f0c975] border-[#fff1c7] shadow-[0_0_8px_rgba(240,201,117,0.65)]"
                        : "bg-black/40 border-white/15"
                    )}
                  />
                );
              })}
              <span className="ml-1 text-[11px] text-[#d8cbb4]/80 font-medium">
                {view.rollsLeft} {view.rollsLeft === 1 ? "roll" : "rolls"} left
              </span>
            </div>
          </div>

          {/* Yahtzee Banner */}
          {rolledYahtzee && (
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#d9ab4e] via-[#f7dc94] to-[#d9ab4e] text-[#1c1104] text-xs sm:text-sm font-extrabold tracking-widest uppercase shadow-lg shadow-amber-500/30"
            >
              <Sparkles className="w-4 h-4" />
              {isBonusYahtzee ? `Bonus Yahtzee (+${YAHTZEE_BONUS_POINTS}!)` : "Yahtzee!"}
              <Sparkles className="w-4 h-4" />
            </motion.div>
          )}

          {/* 5 Ivory Dice */}
          <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 py-2 sm:py-4">
            {view.dice.map((val, idx) => (
              <IvoryDie
                key={idx}
                value={val}
                held={view.held[idx]}
                disabled={!canToggleHold}
                dimmed={!hasRolled}
                rollKey={view.rollCounter}
                onClick={() => handleToggleHold(idx)}
              />
            ))}
          </div>

          {/* Helper text */}
          <p className="text-xs text-center text-[#e6d9c3]/75 min-h-[1rem]">
            {view.phase === "finished"
              ? "Match complete! Check the final scorecard."
              : !canAct
                ? `${activePlayer?.name ?? "Opponent"} is taking their turn...`
                : !hasRolled
                  ? "Roll all five dice to begin your turn. (Space)"
                  : view.rollsLeft > 0
                    ? "Tap dice (or press 1–5) to hold them, roll again, or pick a category."
                    : "No rolls left — choose an open row on the scorecard."}
          </p>

          {/* Roll Button */}
          <Button
            size="lg"
            variant="primary"
            disabled={!canRoll}
            onClick={() => onAction({ type: "roll" })}
            className="w-full max-w-xs h-12 rounded-2xl text-sm sm:text-base font-bold tracking-wide shadow-xl shadow-black/50 border border-[#fff0c2]/40"
          >
            <Dices className="w-5 h-5" />
            {view.rollsLeft === MAX_ROLLS_PER_TURN
              ? "Roll Dice (3 left)"
              : view.rollsLeft > 0
                ? `Roll Dice (${view.rollsLeft} left)`
                : "Select a Category"}
          </Button>
        </div>

        {/* Upper Section Bonus Progress */}
        {activePlayer && activeTotals && (
          <div className="rounded-2xl p-4 bg-black/35 border border-[#d9ab4e]/25 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-[#f0c975] flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" />
                {view.players.length === 1 ? "Upper Bonus" : `${activePlayer.name}'s Upper Bonus`}
              </span>
              <span className="font-mono text-[#f5f0e6]">
                {activeTotals.upperSubtotal} / {UPPER_BONUS_THRESHOLD}
                {activeTotals.upperBonus > 0 ? (
                  <span className="ml-1.5 text-emerald-300 font-bold">+{UPPER_BONUS_POINTS}!</span>
                ) : (
                  <span className="ml-1.5 text-[#c8b99e]/65">
                    ({UPPER_BONUS_THRESHOLD - activeTotals.upperSubtotal} to go)
                  </span>
                )}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-black/55 overflow-hidden border border-white/10">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  activeTotals.upperBonus > 0
                    ? "bg-gradient-to-r from-emerald-500 to-emerald-300"
                    : "bg-gradient-to-r from-[#b88428] via-[#d9ab4e] to-[#f7d88b]"
                )}
                style={{ width: `${upperProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Brass-Trimmed Scorecard */}
      <div className="w-full lg:w-[54%] rounded-3xl overflow-hidden bg-gradient-to-b from-[#200a10]/95 to-[#14060a]/95 border border-[#d9ab4e]/35 shadow-2xl">
        <div className="px-4 py-3 bg-gradient-to-r from-[#d9ab4e]/20 via-[#d9ab4e]/10 to-transparent border-b border-[#d9ab4e]/25 flex items-center justify-between">
          <h2 className="font-display text-sm sm:text-base font-semibold text-[#f5f0e6] tracking-wide">
            Parlor Scorecard
          </h2>
          {canScore && (
            <span className="text-[10px] uppercase tracking-widest font-semibold text-[#f0c975]">
              Click a row to score
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#d9ab4e]/20 bg-black/25 text-[11px] uppercase tracking-wider text-[#d8cbb4]/80">
                <th className="py-2 pl-3 sm:pl-4 pr-2 text-left font-semibold">Category</th>
                {view.players.map((p) => {
                  const isActive = p.id === activePlayer?.id && view.phase === "playing";
                  return (
                    <th
                      key={p.id}
                      className={cn(
                        "py-2 px-2 text-center font-semibold border-l border-[#d9ab4e]/10 truncate max-w-[80px]",
                        isActive && "text-[#f0c975] bg-[#d9ab4e]/10"
                      )}
                    >
                      {p.name.split(" ")[0]}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {/* Upper Section */}
              {UPPER_CATEGORIES.map(renderCategoryRow)}

              <tr className="bg-black/30 border-b border-[#d9ab4e]/15 text-xs">
                <td className="py-1.5 pl-3 sm:pl-4 pr-2 font-semibold text-[#d8cbb4]">
                  Upper Subtotal
                </td>
                {view.players.map((p) => (
                  <td
                    key={p.id}
                    className="py-1.5 px-2 text-center font-mono text-[#d8cbb4] border-l border-[#d9ab4e]/10"
                  >
                    {view.totals[p.id]?.upperSubtotal ?? 0}
                  </td>
                ))}
              </tr>
              <tr className="bg-[#d9ab4e]/[0.07] border-b border-[#d9ab4e]/25 text-xs">
                <td className="py-1.5 pl-3 sm:pl-4 pr-2 font-semibold text-[#f0c975]">
                  Bonus (63+)
                </td>
                {view.players.map((p) => {
                  const bonus = view.totals[p.id]?.upperBonus ?? 0;
                  return (
                    <td
                      key={p.id}
                      className={cn(
                        "py-1.5 px-2 text-center font-mono font-bold border-l border-[#d9ab4e]/10",
                        bonus > 0 ? "text-emerald-300" : "text-white/30"
                      )}
                    >
                      {bonus > 0 ? `+${bonus}` : "0"}
                    </td>
                  );
                })}
              </tr>

              {/* Lower Section */}
              {LOWER_CATEGORIES.map(renderCategoryRow)}

              {/* Yahtzee Bonus Row */}
              <tr className="bg-black/30 border-b border-[#d9ab4e]/20 text-xs">
                <td className="py-1.5 pl-3 sm:pl-4 pr-2 font-semibold text-[#f0c975]">
                  Yahtzee Bonus (+{YAHTZEE_BONUS_POINTS})
                </td>
                {view.players.map((p) => {
                  const bonusPts = view.totals[p.id]?.yahtzeeBonus ?? 0;
                  return (
                    <td
                      key={p.id}
                      className={cn(
                        "py-1.5 px-2 text-center font-mono font-bold border-l border-[#d9ab4e]/10",
                        bonusPts > 0 ? "text-[#f7d88b]" : "text-white/25"
                      )}
                    >
                      {bonusPts > 0 ? `+${bonusPts}` : "—"}
                    </td>
                  );
                })}
              </tr>

              {/* Grand Total */}
              <tr className="bg-gradient-to-r from-[#d9ab4e]/22 via-[#d9ab4e]/12 to-[#d9ab4e]/22">
                <td className="py-2.5 pl-3 sm:pl-4 pr-2 font-display text-sm sm:text-base font-bold text-[#f7d88b]">
                  Grand Total
                </td>
                {view.players.map((p) => (
                  <td
                    key={p.id}
                    className="py-2.5 px-2 text-center font-mono text-base sm:text-lg font-extrabold text-[#f7d88b] border-l border-[#d9ab4e]/15"
                  >
                    {view.totals[p.id]?.grandTotal ?? 0}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
