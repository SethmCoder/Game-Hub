"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Dices, RotateCcw } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  NUM_POINTS,
  TOTAL_CHECKERS,
  type BgAction,
  type BgColor,
  type BgMoveAction,
  type BgSource,
  type BgView,
} from "./types";

const TOP_LEFT_IVORY = [12, 13, 14, 15, 16, 17] as const;
const TOP_RIGHT_IVORY = [18, 19, 20, 21, 22, 23] as const;
const BOTTOM_LEFT_IVORY = [11, 10, 9, 8, 7, 6] as const;
const BOTTOM_RIGHT_IVORY = [5, 4, 3, 2, 1, 0] as const;

const TOP_LEFT_ESPRESSO = [11, 10, 9, 8, 7, 6] as const;
const TOP_RIGHT_ESPRESSO = [5, 4, 3, 2, 1, 0] as const;
const BOTTOM_LEFT_ESPRESSO = [12, 13, 14, 15, 16, 17] as const;
const BOTTOM_RIGHT_ESPRESSO = [18, 19, 20, 21, 22, 23] as const;

const MAX_VISIBLE_STACK = 5;

/** 3x3 grid coordinates (percentage) for standard die pips 1..6 */
const DIE_PIPS: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [
    [27, 27],
    [73, 73],
  ],
  3: [
    [27, 27],
    [50, 50],
    [73, 73],
  ],
  4: [
    [27, 27],
    [73, 27],
    [27, 73],
    [73, 73],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [27, 24],
    [73, 24],
    [27, 50],
    [73, 50],
    [27, 76],
    [73, 76],
  ],
};

function pointDisplayNumber(index: number, flipped: boolean): number {
  return flipped ? NUM_POINTS - index : index + 1;
}

function isLightPoint(index: number): boolean {
  return index % 2 === 1;
}

interface CheckerDiscProps {
  color: BgColor;
  className?: string;
  countBadge?: number;
  selected?: boolean;
  movable?: boolean;
  recent?: boolean;
}

function CheckerDisc({
  color,
  className,
  countBadge,
  selected = false,
  movable = false,
  recent = false,
}: CheckerDiscProps) {
  const isIvory = color === "ivory";

  return (
    <div
      className={cn(
        "relative rounded-full aspect-square flex items-center justify-center transition-transform duration-150 select-none",
        selected && "ring-[2.5px] ring-[#f4c761] shadow-[0_0_16px_rgba(244,199,97,0.85)] z-20 scale-[1.06]",
        !selected && movable && "ring-[1.5px] ring-[#f4c761]/55 shadow-[0_2px_8px_rgba(0,0,0,0.65)]",
        !selected && !movable && "shadow-[0_2px_5px_rgba(0,0,0,0.68)]",
        recent && !selected && "ring-[2px] ring-amber-300/75",
        className
      )}
      style={{
        background: isIvory
          ? "radial-gradient(circle at 34% 28%, #fffef9 0%, #f1e4c9 48%, #d2be98 82%, #a9926c 100%)"
          : "radial-gradient(circle at 34% 28%, #5b3e30 0%, #2d1b12 46%, #180d08 82%, #0c0604 100%)",
        boxShadow: selected
          ? "0 0 0 2px #f4c761, 0 0 18px rgba(244,199,97,0.75), inset 0 1px 2px rgba(255,255,255,0.45)"
          : isIvory
            ? "0 2px 5px rgba(0,0,0,0.62), inset 0 1.5px 2px rgba(255,255,255,0.85), inset 0 -2px 3px rgba(96,74,44,0.45)"
            : "0 2px 6px rgba(0,0,0,0.78), inset 0 1.5px 2px rgba(206,158,118,0.28), inset 0 -2px 3px rgba(0,0,0,0.75)",
      }}
    >
      {/* Recessed lathe-turned concentric groove */}
      <span
        className="absolute inset-[18%] rounded-full pointer-events-none"
        style={{
          border: isIvory
            ? "1px solid rgba(132, 104, 66, 0.34)"
            : "1px solid rgba(205, 160, 118, 0.2)",
          background: isIvory
            ? "radial-gradient(circle at 60% 65%, rgba(255,255,255,0.35), rgba(162,135,96,0.12))"
            : "radial-gradient(circle at 60% 65%, rgba(255,220,185,0.06), rgba(0,0,0,0.35))",
        }}
      />
      {/* Subtle inner dish ring */}
      <span
        className="absolute inset-[34%] rounded-full pointer-events-none"
        style={{
          border: isIvory
            ? "1px solid rgba(154, 126, 86, 0.2)"
            : "1px solid rgba(205, 160, 118, 0.12)",
        }}
      />
      {countBadge !== undefined && countBadge > 1 && (
        <span
          className={cn(
            "relative z-10 font-mono font-extrabold leading-none text-[10px] sm:text-xs md:text-sm drop-shadow",
            isIvory ? "text-[#2c1a0e]" : "text-[#f8e7c4]"
          )}
        >
          {countBadge}
        </span>
      )}
    </div>
  );
}

interface MiniColorDiscProps {
  color: BgColor;
}

function MiniColorDisc({ color }: MiniColorDiscProps) {
  const isIvory = color === "ivory";
  return (
    <span
      title={isIvory ? "Ivory" : "Espresso"}
      className="inline-block w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full shrink-0 border"
      style={{
        background: isIvory
          ? "radial-gradient(circle at 32% 28%, #fffef9, #e8d8b7 60%, #b49b72)"
          : "radial-gradient(circle at 32% 28%, #5e4032, #25150e 65%, #0e0704)",
        borderColor: isIvory
          ? "rgba(180, 150, 100, 0.7)"
          : "rgba(217, 179, 124, 0.45)",
      }}
    />
  );
}

interface DieFaceProps {
  value: number;
  owner: BgColor;
  spent: boolean;
  compact: boolean;
  rollNumber: number;
  index: number;
  durationScale: number;
  blocked: boolean;
}

function DieFace({
  value,
  owner,
  spent,
  compact,
  rollNumber,
  index,
  durationScale,
  blocked,
}: DieFaceProps) {
  const pips = DIE_PIPS[value] ?? DIE_PIPS[1];
  const isIvory = owner === "ivory";
  // Deterministic slight resting tilt so dice look freshly tossed
  const tilt = ((rollNumber * 7 + index * 13) % 9) - 4;
  const startRotate = index % 2 === 0 ? -240 : 210;

  return (
    <motion.div
      key={`die-${rollNumber}-${index}-${value}`}
      initial={{
        opacity: 0,
        scale: 0.48,
        y: index % 2 === 0 ? -18 : 18,
        x: -14,
        rotate: startRotate,
      }}
      animate={{
        opacity: spent ? 0.34 : 1,
        scale: spent ? 0.88 : 1,
        y: 0,
        x: 0,
        rotate: tilt,
      }}
      exit={{ opacity: 0, scale: 0.6 }}
      transition={{
        type: "spring",
        stiffness: 380 / Math.max(0.5, durationScale),
        damping: 22,
        delay: index * 0.045 * durationScale,
      }}
      className={cn(
        "relative rounded-[20%] shrink-0 select-none transition-[filter] duration-200",
        compact
          ? "w-6 h-6 sm:w-8 sm:h-8 md:w-9 md:h-9"
          : "w-7 h-7 sm:w-10 sm:h-10 md:w-11 md:h-11",
        spent && "saturate-50",
        blocked && !spent && "ring-1 ring-rose-400/70"
      )}
      style={{
        background: isIvory
          ? "linear-gradient(155deg, #fffdf8 0%, #f3e6cc 58%, #d7c39c 100%)"
          : "linear-gradient(155deg, #4f3326 0%, #2a1810 58%, #160c07 100%)",
        boxShadow: isIvory
          ? spent
            ? "0 1px 2px rgba(0,0,0,0.4)"
            : "0 4px 10px rgba(0,0,0,0.58), 0 2px 0 #b8a178, inset 0 1px 1.5px rgba(255,255,255,0.95)"
          : spent
            ? "0 1px 2px rgba(0,0,0,0.4)"
            : "0 4px 10px rgba(0,0,0,0.68), 0 2px 0 #100805, inset 0 1px 1.5px rgba(235,190,140,0.3)",
        border: isIvory
          ? "1px solid rgba(164, 138, 96, 0.55)"
          : "1px solid rgba(217, 179, 124, 0.35)",
      }}
      aria-label={`Die ${value}${spent ? " (used)" : ""}`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {pips.map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={value === 1 ? 12 : 9.5}
            fill={isIvory ? "#26160c" : "#f5e3be"}
          />
        ))}
      </svg>
    </motion.div>
  );
}

interface PointColumnProps {
  index: number;
  isTop: boolean;
  count: number; // positive = ivory, negative = espresso
  isLight: boolean;
  isSelectableSource: boolean;
  isSelected: boolean;
  targetMove: BgMoveAction | null;
  isRecentTarget: boolean;
  showHints: boolean;
  onPointClick: (index: number) => void;
}

function PointColumn({
  index,
  isTop,
  count,
  isLight,
  isSelectableSource,
  isSelected,
  targetMove,
  isRecentTarget,
  showHints,
  onPointClick,
}: PointColumnProps) {
  const absCount = Math.abs(count);
  const checkerColor: BgColor = count > 0 ? "ivory" : "espresso";
  const visibleCount = Math.min(absCount, MAX_VISIBLE_STACK);
  const isOverflow = absCount > MAX_VISIBLE_STACK;
  const isInteractive = isSelectableSource || targetMove !== null;

  // Checker diameter is 82% of column width; height offset in % of column height
  // Column height is roughly 2.75x column width on our 1.52:1 board, so one checker is ~29% tall.
  const stepPct = isOverflow ? 15.5 : 19.2;

  const fill = isLight ? "#dfc9a6" : "#7d3525";
  const stroke = isLight ? "#b89b6e" : "#4f1e13";

  return (
    <button
      type="button"
      onClick={() => onPointClick(index)}
      disabled={!isInteractive}
      aria-label={`Point ${index + 1}${absCount > 0 ? `, ${absCount} ${checkerColor}` : ", empty"}${targetMove ? `, move with die ${targetMove.die}` : ""}`}
      className={cn(
        "relative flex-1 h-full min-w-0 flex items-center justify-center focus:outline-none group",
        isInteractive ? "cursor-pointer" : "cursor-default"
      )}
    >
      {/* Crisp SVG triangular point inlay */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={cn(
          "absolute inset-x-[3%] w-[94%] h-[92%] pointer-events-none transition-[filter] duration-150",
          isTop ? "top-0" : "bottom-0",
          targetMove && "brightness-115",
          isSelectableSource && !isSelected && "group-hover:brightness-110"
        )}
      >
        <polygon
          points={isTop ? "2,0 98,0 50,100" : "2,100 98,100 50,0"}
          fill={fill}
          stroke={targetMove ? "#f4c761" : stroke}
          strokeWidth={targetMove ? "3.2" : "1.6"}
          vectorEffect="non-scaling-stroke"
        />
        {targetMove && (
          <polygon
            points={isTop ? "2,0 98,0 50,100" : "2,100 98,100 50,0"}
            fill="rgba(244, 199, 97, 0.24)"
          />
        )}
      </svg>

      {/* Stacked checkers */}
      <div className="relative w-full h-full pointer-events-none">
        {Array.from({ length: visibleCount }).map((_, stackIdx) => {
          const isOuter = stackIdx === visibleCount - 1;
          const offsetPct = 2 + stackIdx * stepPct;
          return (
            <div
              key={stackIdx}
              className="absolute left-1/2 -translate-x-1/2 w-[82%] max-w-[46px]"
              style={{
                ...(isTop
                  ? { top: `${offsetPct}%` }
                  : { bottom: `${offsetPct}%` }),
                zIndex: stackIdx + 1,
              }}
            >
              <CheckerDisc
                color={checkerColor}
                selected={isOuter && isSelected}
                movable={isOuter && isSelectableSource && !isSelected}
                recent={isOuter && isRecentTarget}
                countBadge={isOuter && isOverflow ? absCount : undefined}
                className={cn(
                  isOuter &&
                    isSelectableSource &&
                    !isSelected &&
                    (isTop
                      ? "group-hover:translate-y-0.5"
                      : "group-hover:-translate-y-0.5")
                )}
              />
            </div>
          );
        })}

        {/* Valid destination golden glowing marker */}
        {targetMove && (
          <div
            className="absolute left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
            style={
              isTop
                ? {
                    top: `${Math.min(72, 6 + visibleCount * (isOverflow ? 14 : 17.5))}%`,
                  }
                : {
                    bottom: `${Math.min(72, 6 + visibleCount * (isOverflow ? 14 : 17.5))}%`,
                  }
            }
          >
            <motion.span
              initial={{ scale: 0.55, opacity: 0 }}
              animate={{ scale: [1, 1.14, 1], opacity: 1 }}
              transition={{
                scale: { duration: 1.25, repeat: Infinity, ease: "easeInOut" },
                opacity: { duration: 0.14 },
              }}
              className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6 rounded-full bg-[#f4c761] border-2 border-[#fff7dc] shadow-[0_0_14px_rgba(244,199,97,0.95)] flex items-center justify-center text-[8px] sm:text-[10px] font-mono font-extrabold text-[#1c1108]"
            >
              {showHints ? targetMove.die : ""}
            </motion.span>
          </div>
        )}
      </div>
    </button>
  );
}

interface BearOffWellProps {
  color: BgColor;
  count: number;
  targetMove: BgMoveAction | null;
  onBearOff: () => void;
  label: string;
}

function BearOffWell({
  color,
  count,
  targetMove,
  onBearOff,
  label,
}: BearOffWellProps) {
  const isIvory = color === "ivory";

  return (
    <button
      type="button"
      onClick={onBearOff}
      disabled={!targetMove}
      aria-label={`${label} bear-off tray, ${count} of ${TOTAL_CHECKERS}${targetMove ? `, click to bear off with die ${targetMove.die}` : ""}`}
      className={cn(
        "relative flex-1 w-full rounded-[6px] sm:rounded-lg px-[14%] py-1 sm:py-1.5 flex flex-col justify-end items-center gap-[1.5px] sm:gap-[2px] overflow-hidden border transition-all duration-150",
        targetMove
          ? "cursor-pointer border-[#f4c761] bg-[#f4c761]/18 shadow-[inset_0_0_16px_rgba(244,199,97,0.45),0_0_14px_rgba(244,199,97,0.5)]"
          : "cursor-default border-black/65 bg-[#120905]/92 shadow-[inset_0_3px_10px_rgba(0,0,0,0.85)]"
      )}
    >
      {/* Count header */}
      <span
        className={cn(
          "absolute top-1 left-1/2 -translate-x-1/2 text-[9px] sm:text-[11px] font-mono font-bold leading-none z-10",
          targetMove ? "text-[#ffe394]" : "text-[#c9a66b]/70"
        )}
      >
        {count}
      </span>

      {/* Glowing bear-off prompt */}
      {targetMove && (
        <motion.span
          animate={{ opacity: [0.72, 1, 0.72], scale: [0.96, 1.04, 0.96] }}
          transition={{ duration: 1.15, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-x-0.5 top-1/2 -translate-y-1/2 z-20 px-0.5 py-0.5 rounded bg-[#f4c761] text-[#1a0f07] text-[7px] sm:text-[9px] font-extrabold uppercase tracking-tight text-center shadow"
        >
          Off
        </motion.span>
      )}

      {/* Side-profile stacked borne-off discs (up to 15) */}
      <div className="w-full h-[78%] flex flex-col-reverse justify-start gap-[1.5px] sm:gap-[2px]">
        {Array.from({ length: count }).map((_, i) => (
          <span
            key={i}
            className="w-full flex-1 max-h-[8px] rounded-[2px] border"
            style={{
              background: isIvory
                ? "linear-gradient(90deg, #b8a178 0%, #f5ead2 42%, #fffdf8 58%, #c7b18a 100%)"
                : "linear-gradient(90deg, #0d0603 0%, #3d261b 45%, #5c3c2c 55%, #160c07 100%)",
              borderColor: isIvory
                ? "rgba(120, 95, 58, 0.55)"
                : "rgba(217, 179, 124, 0.25)",
            }}
          />
        ))}
      </div>
    </button>
  );
}

interface BarSlotProps {
  color: BgColor;
  count: number;
  isSelectable: boolean;
  isSelected: boolean;
  onClick: () => void;
}

function BarSlot({
  color,
  count,
  isSelectable,
  isSelected,
  onClick,
}: BarSlotProps) {
  if (count === 0) {
    return <div className="flex-1 w-full" />;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!isSelectable}
      aria-label={`${count} ${color} checker${count === 1 ? "" : "s"} on the bar${isSelectable ? ", click to re-enter" : ""}`}
      className={cn(
        "flex-1 w-full flex items-center justify-center px-[10%] rounded transition-colors",
        isSelectable ? "cursor-pointer hover:bg-[#f4c761]/12" : "cursor-default"
      )}
    >
      <div className="w-full max-w-[40px]">
        <CheckerDisc
          color={color}
          countBadge={count > 1 ? count : undefined}
          selected={isSelected}
          movable={isSelectable && !isSelected}
        />
      </div>
    </button>
  );
}

interface DiceDisplayItem {
  value: number;
  spent: boolean;
}

function buildDiceDisplay(view: BgView): DiceDisplayItem[] {
  const pair = view.dice ?? view.lastDice;
  if (!pair) return [];
  const [d1, d2] = pair;
  const full = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];

  // If currently in move phase, mark dice not present in remainingDice as spent
  if (view.phase === "move" && view.dice !== null) {
    const pool = [...view.remainingDice];
    return full.map((val) => {
      const idx = pool.indexOf(val);
      if (idx !== -1) {
        pool.splice(idx, 1);
        return { value: val, spent: false };
      }
      return { value: val, spent: true };
    });
  }

  // After turn ended or roll blocked: show the 2 dice (unspent if blocked so user clearly sees them, spent if completed)
  const spent = !view.lastRollBlocked;
  return [
    { value: d1, spent },
    { value: d2, spent },
  ];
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
  isLocalMultiplayer = false,
}: GameBoardProps<BgView, BgAction>) {
  const [selectedSource, setSelectedSource] = useState<BgSource | null>(null);

  // Flip perspective only when a remote player is seated as espresso
  const effectiveViewerId = isSpectator ? null : viewerId;
  const viewerColor: BgColor | null = effectiveViewerId
    ? (view.playerColors[effectiveViewerId] ?? view.viewerColor)
    : null;
  const flipped = !isLocalMultiplayer && viewerColor === "espresso";

  const bottomColor: BgColor = flipped ? "espresso" : "ivory";
  const topColor: BgColor = flipped ? "ivory" : "espresso";

  const bottomPlayer =
    view.players[bottomColor === "ivory" ? 0 : 1] ?? view.players[0] ?? null;
  const topPlayer =
    view.players[topColor === "ivory" ? 0 : 1] ?? view.players[1] ?? null;

  const isFinished = view.phase === "finished" || view.result !== null;
  const interactive = !isSpectator && !isFinished && isMyTurn && canAct;

  const moveActions = useMemo(
    () =>
      interactive
        ? legalActions.filter((a): a is BgMoveAction => a.type === "move")
        : [],
    [interactive, legalActions]
  );

  const canRoll = useMemo(
    () =>
      interactive &&
      view.phase === "roll" &&
      legalActions.some((a) => a.type === "roll"),
    [interactive, view.phase, legalActions]
  );

  const legalSources = useMemo(() => {
    const set = new Set<BgSource>();
    for (const m of moveActions) set.add(m.from);
    return set;
  }, [moveActions]);

  // Reset selection on roll/move/turn changes, and auto-select 'bar' when forced to enter from the bar
  useEffect(() => {
    if (!interactive || moveActions.length === 0) {
      setSelectedSource(null);
      return;
    }
    if (legalSources.size === 1 && legalSources.has("bar")) {
      setSelectedSource("bar");
      return;
    }
    setSelectedSource(null);
  }, [
    interactive,
    moveActions.length,
    legalSources,
    view.moveNumber,
    view.rollNumber,
    view.currentTurn,
  ]);

  // Map destinations for the currently selected source (if two dice reach the same target, pick smaller die)
  const targetMoveByDest = useMemo(() => {
    const map = new Map<number | "off", BgMoveAction>();
    if (selectedSource === null) return map;
    for (const m of moveActions) {
      if (m.from !== selectedSource) continue;
      const existing = map.get(m.to);
      if (!existing || m.die < existing.die) {
        map.set(m.to, m);
      }
    }
    return map;
  }, [moveActions, selectedSource]);

  const handleRoll = useCallback(() => {
    if (!canRoll) return;
    onAction({ type: "roll" });
  }, [canRoll, onAction]);

  // Spacebar shortcut to roll dice
  useEffect(() => {
    if (!canRoll) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space" && e.key !== " ") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleRoll();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canRoll, handleRoll]);

  const handlePointClick = useCallback(
    (index: number) => {
      if (!interactive) return;

      // 1. If a source is selected and this point is a valid destination, execute the move
      const targetMove = targetMoveByDest.get(index);
      if (targetMove) {
        setSelectedSource(null);
        onAction(targetMove);
        return;
      }

      // 2. Toggle selection if clicking the currently selected source
      if (selectedSource === index) {
        setSelectedSource(null);
        return;
      }

      // 3. Otherwise select this point if it has legal moves
      if (legalSources.has(index)) {
        setSelectedSource(index);
      }
    },
    [interactive, targetMoveByDest, selectedSource, legalSources, onAction]
  );

  const handleBarClick = useCallback(
    (color: BgColor) => {
      if (!interactive || color !== view.currentTurn) return;
      if (!legalSources.has("bar")) return;
      setSelectedSource("bar");
    },
    [interactive, view.currentTurn, legalSources]
  );

  const handleBearOffClick = useCallback(
    (color: BgColor) => {
      if (!interactive || color !== view.currentTurn) return;
      const move = targetMoveByDest.get("off");
      if (!move) return;
      setSelectedSource(null);
      onAction(move);
    },
    [interactive, view.currentTurn, targetMoveByDest, onAction]
  );

  const diceItems = useMemo(() => buildDiceDisplay(view), [view]);
  const diceOwner: BgColor = view.lastDiceOwner ?? view.currentTurn;
  const diceOnRightHalf = diceOwner === bottomColor;
  const durationScale = animDuration(settings.animationSpeed, 1);

  const topLeft = flipped ? TOP_LEFT_ESPRESSO : TOP_LEFT_IVORY;
  const topRight = flipped ? TOP_RIGHT_ESPRESSO : TOP_RIGHT_IVORY;
  const bottomLeft = flipped ? BOTTOM_LEFT_ESPRESSO : BOTTOM_LEFT_IVORY;
  const bottomRight = flipped ? BOTTOM_RIGHT_ESPRESSO : BOTTOM_RIGHT_IVORY;

  const recentTarget =
    view.lastMove && typeof view.lastMove.to === "number"
      ? view.lastMove.to
      : null;

  const bearOffMove = targetMoveByDest.get("off") ?? null;
  const activePlayerName =
    view.currentTurn === "ivory"
      ? (view.players[0]?.name ?? "Ivory")
      : (view.players[1]?.name ?? "Espresso");

  if (!bottomPlayer || !topPlayer) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players to take their seats…
      </div>
    );
  }

  const movePrompt = (() => {
    if (isFinished) return null;
    if (!interactive) {
      return view.phase === "roll"
        ? `Waiting for ${activePlayerName} to roll…`
        : `${activePlayerName} is thinking…`;
    }
    if (view.phase === "move") {
      if (legalSources.has("bar")) {
        return `Enter from the bar (${view.remainingDice.join(", ")})`;
      }
      return selectedSource !== null
        ? "Choose a highlighted point"
        : `Select a checker (${view.remainingDice.join(", ")})`;
    }
    return null;
  })();

  const renderDiceCluster = () => {
    if (diceItems.length === 0) return null;
    const isDoubles = diceItems.length === 4;
    return (
      <div className="flex flex-col items-center gap-1 pointer-events-none">
        <div
          className={cn(
            "flex items-center justify-center",
            isDoubles ? "gap-1 sm:gap-1.5" : "gap-1.5 sm:gap-2.5"
          )}
        >
          <AnimatePresence mode="popLayout">
            {diceItems.map((item, idx) => (
              <DieFace
                key={`${view.rollNumber}-${idx}`}
                value={item.value}
                owner={diceOwner}
                spent={item.spent}
                compact={isDoubles}
                rollNumber={view.rollNumber}
                index={idx}
                durationScale={durationScale}
                blocked={view.lastRollBlocked}
              />
            ))}
          </AnimatePresence>
        </div>
        {view.lastRollBlocked && view.phase === "roll" && (
          <motion.span
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-2 py-0.5 rounded-full bg-rose-950/90 border border-rose-400/45 text-[8px] sm:text-[10px] font-medium text-rose-100 whitespace-nowrap shadow"
          >
            No legal moves
          </motion.span>
        )}
      </div>
    );
  };

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-between gap-2 sm:gap-3 px-2 py-2 sm:px-5 sm:py-3 overflow-hidden select-none">
      {/* Warm overhead parlor lamp vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 75% 65% at 50% 50%, rgba(217, 179, 124, 0.1) 0%, rgba(0, 0, 0, 0.45) 100%)",
        }}
      />

      {/* ─── TOP SEAT BAR ─── */}
      <div className="relative z-10 w-full max-w-[920px] flex items-center justify-between gap-2">
        <TableSeat
          player={topPlayer}
          isActive={!isFinished && view.currentTurn === topColor}
          subtitle={`Pip: ${view.pips[topColor]}`}
          badge={`Off: ${view.borneOff[topColor]}/${TOTAL_CHECKERS}`}
          compact
        >
          <MiniColorDisc color={topColor} />
        </TableSeat>

        {view.lastMessage && (
          <div className="hidden sm:flex items-center px-3 py-1 rounded-full bg-black/45 backdrop-blur-md border border-[#d9b37c]/25 text-[11px] text-[#f0dfc2] truncate max-w-[46%]">
            {view.lastMessage}
          </div>
        )}

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 border border-white/10 text-[10px] sm:text-[11px] font-mono text-[#d9c8ae] shrink-0">
          <span>Turn {view.turnNumber}</span>
        </div>
      </div>

      {/* ─── MAHOGANY & LEATHER BACKGAMMON CASE ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          className="relative rounded-xl sm:rounded-2xl p-[1.8%] sm:p-[1.6%] flex flex-col"
          style={{
            width: "min(100%, 920px, calc((100dvh - 188px) * 1.48))",
            aspectRatio: "1.48 / 1",
            background:
              "linear-gradient(145deg, #5a331e 0%, #3a1f11 38%, #28140a 70%, #492817 100%)",
            boxShadow:
              "0 24px 60px rgba(0,0,0,0.72), 0 4px 14px rgba(0,0,0,0.6), inset 0 1px 1px rgba(255,222,173,0.28), inset 0 -2px 4px rgba(0,0,0,0.65)",
            border: "1.5px solid rgba(209, 169, 108, 0.42)",
          }}
        >
          {/* Decorative brass inlay hairline inside outer frame */}
          <div className="absolute inset-[3px] sm:inset-[5px] rounded-[9px] sm:rounded-[12px] border border-[#d9b37c]/22 pointer-events-none" />

          {/* Top engraved point numbers rail */}
          <div className="h-[5.5%] w-full flex items-center px-[0.2%] pb-[0.3%] pointer-events-none">
            <div className="flex-1 grid grid-cols-6 text-center">
              {topLeft.map((idx) => (
                <span
                  key={idx}
                  className="text-[7px] sm:text-[9px] md:text-[10px] font-mono font-semibold text-[#d4b077]/65 leading-none"
                >
                  {pointDisplayNumber(idx, flipped)}
                </span>
              ))}
            </div>
            <div className="w-[6.4%] text-center text-[6px] sm:text-[8px] uppercase tracking-widest text-[#d4b077]/45 font-semibold">
              Bar
            </div>
            <div className="flex-1 grid grid-cols-6 text-center">
              {topRight.map((idx) => (
                <span
                  key={idx}
                  className="text-[7px] sm:text-[9px] md:text-[10px] font-mono font-semibold text-[#d4b077]/65 leading-none"
                >
                  {pointDisplayNumber(idx, flipped)}
                </span>
              ))}
            </div>
            <div className="w-[1.1%]" />
            <div className="w-[7.2%] text-center text-[6px] sm:text-[8px] uppercase tracking-wider text-[#d4b077]/45 font-semibold">
              Off
            </div>
          </div>

          {/* Main inner playfield + bar + bear-off tray */}
          <div className="relative flex-1 min-h-0 w-full flex items-stretch">
            {/* LEFT HALF (outer board) */}
            <div
              className="relative flex-1 min-w-0 flex flex-col rounded-l-[6px] sm:rounded-l-lg overflow-hidden border border-black/70"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 50%, #3a2417 0%, #26160d 72%, #1b0f08 100%)",
                boxShadow: "inset 0 0 24px rgba(0,0,0,0.65)",
              }}
            >
              {/* Subtle leather grain */}
              <div className="absolute inset-0 felt-grain pointer-events-none opacity-80" />

              {/* Top 6 points */}
              <div className="relative z-10 flex-[46] min-h-0 w-full flex">
                {topLeft.map((idx) => (
                  <PointColumn
                    key={idx}
                    index={idx}
                    isTop
                    count={view.points[idx]}
                    isLight={isLightPoint(idx)}
                    isSelectableSource={legalSources.has(idx)}
                    isSelected={selectedSource === idx}
                    targetMove={targetMoveByDest.get(idx) ?? null}
                    isRecentTarget={recentTarget === idx}
                    showHints={settings.showHints}
                    onPointClick={handlePointClick}
                  />
                ))}
              </div>

              {/* Center lane for opponent dice */}
              <div className="relative z-20 flex-[12] min-h-0 w-full flex items-center justify-center">
                {!diceOnRightHalf && renderDiceCluster()}
              </div>

              {/* Bottom 6 points */}
              <div className="relative z-10 flex-[46] min-h-0 w-full flex">
                {bottomLeft.map((idx) => (
                  <PointColumn
                    key={idx}
                    index={idx}
                    isTop={false}
                    count={view.points[idx]}
                    isLight={isLightPoint(idx)}
                    isSelectableSource={legalSources.has(idx)}
                    isSelected={selectedSource === idx}
                    targetMove={targetMoveByDest.get(idx) ?? null}
                    isRecentTarget={recentTarget === idx}
                    showHints={settings.showHints}
                    onPointClick={handlePointClick}
                  />
                ))}
              </div>
            </div>

            {/* CENTRAL RAISED WOODEN BAR */}
            <div
              className="relative w-[6.4%] shrink-0 flex flex-col items-center justify-between py-[4%] border-y border-black/80"
              style={{
                background:
                  "linear-gradient(90deg, #241209 0%, #4d2a18 28%, #5e351f 50%, #462615 72%, #201008 100%)",
                boxShadow:
                  "inset 1px 0 0 rgba(255,222,173,0.18), inset -1px 0 0 rgba(0,0,0,0.7), 0 0 12px rgba(0,0,0,0.55)",
              }}
            >
              {/* Top decorative brass hinge */}
              <span className="w-[58%] h-[3px] sm:h-[4px] rounded-full bg-gradient-to-r from-[#8f6c35] via-[#e8c67e] to-[#8f6c35] shadow" />

              {/* Captured checkers slots */}
              <div className="flex-1 w-full flex flex-col items-center justify-center gap-[8%] py-[12%]">
                <BarSlot
                  color={topColor}
                  count={view.bar[topColor]}
                  isSelectable={
                    interactive &&
                    view.currentTurn === topColor &&
                    legalSources.has("bar")
                  }
                  isSelected={
                    selectedSource === "bar" && view.currentTurn === topColor
                  }
                  onClick={() => handleBarClick(topColor)}
                />
                <span className="w-[55%] h-px bg-[#d9b37c]/25" />
                <BarSlot
                  color={bottomColor}
                  count={view.bar[bottomColor]}
                  isSelectable={
                    interactive &&
                    view.currentTurn === bottomColor &&
                    legalSources.has("bar")
                  }
                  isSelected={
                    selectedSource === "bar" && view.currentTurn === bottomColor
                  }
                  onClick={() => handleBarClick(bottomColor)}
                />
              </div>

              {/* Bottom decorative brass hinge */}
              <span className="w-[58%] h-[3px] sm:h-[4px] rounded-full bg-gradient-to-r from-[#8f6c35] via-[#e8c67e] to-[#8f6c35] shadow" />
            </div>

            {/* RIGHT HALF (home boards) */}
            <div
              className="relative flex-1 min-w-0 flex flex-col rounded-r-[6px] sm:rounded-r-lg overflow-hidden border border-black/70"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 50%, #3a2417 0%, #26160d 72%, #1b0f08 100%)",
                boxShadow: "inset 0 0 24px rgba(0,0,0,0.65)",
              }}
            >
              <div className="absolute inset-0 felt-grain pointer-events-none opacity-80" />

              {/* Top 6 points (top player's home board) */}
              <div className="relative z-10 flex-[46] min-h-0 w-full flex">
                {topRight.map((idx) => (
                  <PointColumn
                    key={idx}
                    index={idx}
                    isTop
                    count={view.points[idx]}
                    isLight={isLightPoint(idx)}
                    isSelectableSource={legalSources.has(idx)}
                    isSelected={selectedSource === idx}
                    targetMove={targetMoveByDest.get(idx) ?? null}
                    isRecentTarget={recentTarget === idx}
                    showHints={settings.showHints}
                    onPointClick={handlePointClick}
                  />
                ))}
              </div>

              {/* Center lane for bottom player's dice */}
              <div className="relative z-20 flex-[12] min-h-0 w-full flex items-center justify-center">
                {diceOnRightHalf && renderDiceCluster()}
              </div>

              {/* Bottom 6 points (bottom player's home board) */}
              <div className="relative z-10 flex-[46] min-h-0 w-full flex">
                {bottomRight.map((idx) => (
                  <PointColumn
                    key={idx}
                    index={idx}
                    isTop={false}
                    count={view.points[idx]}
                    isLight={isLightPoint(idx)}
                    isSelectableSource={legalSources.has(idx)}
                    isSelected={selectedSource === idx}
                    targetMove={targetMoveByDest.get(idx) ?? null}
                    isRecentTarget={recentTarget === idx}
                    showHints={settings.showHints}
                    onPointClick={handlePointClick}
                  />
                ))}
              </div>
            </div>

            {/* Thin mahogany divider rail */}
            <div className="w-[1.1%] shrink-0" />

            {/* RIGHT-SIDE BEAR-OFF TRAY */}
            <div className="w-[7.2%] shrink-0 flex flex-col gap-[3%]">
              <BearOffWell
                color={topColor}
                count={view.borneOff[topColor]}
                targetMove={view.currentTurn === topColor ? bearOffMove : null}
                onBearOff={() => handleBearOffClick(topColor)}
                label={topColor === "ivory" ? "Ivory" : "Espresso"}
              />
              <BearOffWell
                color={bottomColor}
                count={view.borneOff[bottomColor]}
                targetMove={
                  view.currentTurn === bottomColor ? bearOffMove : null
                }
                onBearOff={() => handleBearOffClick(bottomColor)}
                label={bottomColor === "ivory" ? "Ivory" : "Espresso"}
              />
            </div>
          </div>

          {/* Bottom engraved point numbers rail */}
          <div className="h-[5.5%] w-full flex items-center px-[0.2%] pt-[0.3%] pointer-events-none">
            <div className="flex-1 grid grid-cols-6 text-center">
              {bottomLeft.map((idx) => (
                <span
                  key={idx}
                  className="text-[7px] sm:text-[9px] md:text-[10px] font-mono font-semibold text-[#d4b077]/65 leading-none"
                >
                  {pointDisplayNumber(idx, flipped)}
                </span>
              ))}
            </div>
            <div className="w-[6.4%]" />
            <div className="flex-1 grid grid-cols-6 text-center">
              {bottomRight.map((idx) => (
                <span
                  key={idx}
                  className="text-[7px] sm:text-[9px] md:text-[10px] font-mono font-semibold text-[#d4b077]/65 leading-none"
                >
                  {pointDisplayNumber(idx, flipped)}
                </span>
              ))}
            </div>
            <div className="w-[1.1%]" />
            <div className="w-[7.2%]" />
          </div>
        </div>
      </div>

      {/* ─── BOTTOM SEAT BAR & CONTROLS ─── */}
      <div className="relative z-10 w-full max-w-[920px] flex items-center justify-between gap-2 flex-wrap">
        <TableSeat
          player={bottomPlayer}
          isActive={!isFinished && view.currentTurn === bottomColor}
          subtitle={`Pip: ${view.pips[bottomColor]}`}
          badge={`Off: ${view.borneOff[bottomColor]}/${TOTAL_CHECKERS}`}
          compact
        >
          <MiniColorDisc color={bottomColor} />
        </TableSeat>

        <div className="flex items-center gap-2 ml-auto">
          {selectedSource !== null &&
            !(legalSources.size === 1 && legalSources.has("bar")) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSource(null)}
                className="text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Cancel
              </Button>
            )}

          {movePrompt && (
            <span className="px-3 py-1.5 rounded-xl bg-black/50 border border-[#d9b37c]/30 text-[11px] sm:text-xs font-medium text-[#f4e2c2] whitespace-nowrap">
              {movePrompt}
            </span>
          )}

          {!isSpectator && view.phase === "roll" && !isFinished && (
            <Button
              variant="primary"
              size="md"
              disabled={!canRoll}
              onClick={handleRoll}
              className={cn(
                "font-semibold tracking-wide min-w-[126px] sm:min-w-[144px]",
                canRoll && "shadow-[0_0_22px_rgba(217,171,78,0.42)]"
              )}
            >
              <Dices className="w-4 h-4" />
              {isLocalMultiplayer
                ? `Roll (${activePlayerName.split(" ")[0]})`
                : "Roll Dice"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
