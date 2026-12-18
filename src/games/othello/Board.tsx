"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { TableSeat } from "@/components/game-room/TableSeat";
import { playSound } from "@/lib/game-engine/sound";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { BOARD_SIZE, colorName, coordLabel, getFlips, seatColor } from "./engine";
import type { DiscColor, OthelloAction, OthelloView } from "./types";

const FILES = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
const STAR_INTERSECTIONS: readonly (readonly [number, number])[] = [
  [2, 2],
  [2, 6],
  [6, 2],
  [6, 6],
];

function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

function Disc({ color, className }: { color: DiscColor; className?: string }) {
  const isBlack = color === 1;
  return (
    <div
      className={cn("relative w-full h-full rounded-full", className)}
      style={{
        background: isBlack
          ? "radial-gradient(circle at 34% 28%, #52525b 0%, #27272a 32%, #111113 72%, #050506 100%)"
          : "radial-gradient(circle at 34% 28%, #ffffff 0%, #faf6ee 38%, #e5dccb 76%, #c6baa3 100%)",
        boxShadow: isBlack
          ? "inset 0 2px 3px rgba(255,255,255,0.28), inset 0 -3px 6px rgba(0,0,0,0.85), 0 3px 7px rgba(0,0,0,0.55)"
          : "inset 0 2px 4px rgba(255,255,255,0.92), inset 0 -3px 6px rgba(82,68,48,0.42), 0 3px 7px rgba(0,0,0,0.5)",
        border: isBlack
          ? "1px solid rgba(255,255,255,0.12)"
          : "1px solid rgba(168,154,132,0.55)",
      }}
    >
      {/* Subtle machined inner lip */}
      <div
        className="absolute inset-[14%] rounded-full pointer-events-none"
        style={{
          border: isBlack
            ? "1px solid rgba(255,255,255,0.06)"
            : "1px solid rgba(120,104,80,0.16)",
        }}
      />
      {/* Specular highlight */}
      <div
        className="absolute top-[12%] left-[18%] w-[38%] h-[18%] rounded-full -rotate-[24deg] pointer-events-none"
        style={{
          background: isBlack
            ? "linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 100%)"
            : "linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 100%)",
        }}
      />
    </div>
  );
}

function DiscSwatch({ color }: { color: DiscColor }) {
  return (
    <span
      className="relative w-5 h-5 sm:w-6 sm:h-6 rounded-full shrink-0 ml-0.5 shadow-md"
      aria-label={color === 1 ? "Black discs" : "White discs"}
    >
      <Disc color={color} />
    </span>
  );
}

interface SeatInfo {
  player: SeatConfig;
  seatIndex: 0 | 1;
  color: DiscColor;
  count: number;
}

export default function Board({
  view,
  viewerId,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<OthelloView, OthelloAction>) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const lastPassMoveRef = useRef<number>(-1);

  const isFinished = view.phase === "finished" || view.result !== null;
  const canPlay = canAct && !isSpectator && !isFinished;
  const activeColor = seatColor(view.currentSeat);

  useEffect(() => {
    if (view.passMessage && view.moveCount !== lastPassMoveRef.current) {
      lastPassMoveRef.current = view.moveCount;
      playSound("tick", settings.soundEnabled);
    }
  }, [view.passMessage, view.moveCount, settings.soundEnabled]);

  const legalMap = useMemo(() => {
    const map = new Map<string, OthelloAction>();
    for (const action of legalActions) {
      if (action.type === "place") {
        map.set(keyOf(action.row, action.col), action);
      }
    }
    return map;
  }, [legalActions]);

  const flippedSet = useMemo(() => {
    const set = new Set<string>();
    for (const [r, c] of view.lastFlipped) {
      set.add(keyOf(r, c));
    }
    return set;
  }, [view.lastFlipped]);

  const previewFlips = useMemo(() => {
    if (!canPlay || !settings.showHints || !hoveredKey) {
      return new Set<string>();
    }
    const action = legalMap.get(hoveredKey);
    if (!action) return new Set<string>();
    const flips = getFlips(view.board, action.row, action.col, activeColor);
    return new Set(flips.map(([r, c]) => keyOf(r, c)));
  }, [canPlay, settings.showHints, hoveredKey, legalMap, view.board, activeColor]);

  const handlePlace = useCallback(
    (r: number, c: number) => {
      if (!canPlay) return;
      const action = legalMap.get(keyOf(r, c));
      if (!action) return;
      setHoveredKey(null);
      onAction(action);
    },
    [canPlay, legalMap, onAction]
  );

  const { leftSeat, rightSeat } = useMemo<{
    leftSeat: SeatInfo | null;
    rightSeat: SeatInfo | null;
  }>(() => {
    const p0 = view.players[0];
    const p1 = view.players[1];
    if (!p0 || !p1) return { leftSeat: null, rightSeat: null };
    const s0: SeatInfo = {
      player: p0,
      seatIndex: 0,
      color: 1,
      count: view.counts[0],
    };
    const s1: SeatInfo = {
      player: p1,
      seatIndex: 1,
      color: 2,
      count: view.counts[1],
    };
    const effective = isSpectator ? null : (viewerId ?? view.viewerId);
    if (effective === p1.id) {
      return { leftSeat: s0, rightSeat: s1 };
    }
    return { leftSeat: s1, rightSeat: s0 };
  }, [view.players, view.counts, view.viewerId, viewerId, isSpectator]);

  if (!leftSeat || !rightSeat) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players…
      </div>
    );
  }

  const winnerIds = new Set(view.result?.winners ?? []);
  const badgeFor = (seat: SeatInfo): string | undefined => {
    if (isFinished) {
      if (view.result?.isDraw) return "Draw";
      if (winnerIds.has(seat.player.id)) return "Winner";
      return undefined;
    }
    return view.currentSeat === seat.seatIndex ? "Turn" : undefined;
  };

  const totalDiscs = view.counts[0] + view.counts[1];
  const blackPct = totalDiscs > 0 ? (view.counts[0] / totalDiscs) * 100 : 50;
  const flipSec = animDuration(settings.animationSpeed, 0.34);

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden px-3 py-2.5 sm:px-6 sm:py-4 select-none">
      {/* Overhead emerald parlor spotlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 74% 64% at 50% 48%, rgba(22, 128, 86, 0.22) 0%, rgba(7, 38, 26, 0.22) 55%, rgba(3, 14, 10, 0.62) 100%)",
        }}
      />

      {/* ─── TOP HEADER: Player Seats & Live Disc Ratio ─── */}
      <div className="relative z-10 w-full max-w-3xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
        <TableSeat
          player={leftSeat.player}
          isActive={!isFinished && view.currentSeat === leftSeat.seatIndex}
          subtitle={`${colorName(leftSeat.color)} · ${leftSeat.count} ${leftSeat.count === 1 ? "disc" : "discs"}`}
          badge={badgeFor(leftSeat)}
          compact
          className="flex-1 sm:flex-initial min-w-[144px]"
        >
          <DiscSwatch color={leftSeat.color} />
        </TableSeat>

        <div className="order-3 sm:order-2 w-full sm:w-auto flex flex-col items-center gap-1">
          <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-emerald-400/25 shadow-lg">
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-stone-100">
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-900 border border-white/35" />
              {view.counts[0]}
            </span>
            <div className="w-16 sm:w-20 h-1.5 rounded-full bg-[#e8dfd0] overflow-hidden ring-1 ring-black/50">
              <div
                className="h-full bg-zinc-900 transition-all duration-300"
                style={{ width: `${blackPct}%` }}
              />
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-stone-100">
              {view.counts[1]}
              <span className="w-2.5 h-2.5 rounded-full bg-[#f5efe4] border border-stone-500/60" />
            </span>
          </div>
        </div>

        <TableSeat
          player={rightSeat.player}
          isActive={!isFinished && view.currentSeat === rightSeat.seatIndex}
          subtitle={`${colorName(rightSeat.color)} · ${rightSeat.count} ${rightSeat.count === 1 ? "disc" : "discs"}`}
          badge={badgeFor(rightSeat)}
          compact
          className="order-2 sm:order-3 flex-1 sm:flex-initial min-w-[144px] justify-end"
        >
          <DiscSwatch color={rightSeat.color} />
        </TableSeat>
      </div>

      {/* ─── CENTER: Walnut-Framed Emerald Baize 8×8 Board ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center py-2">
        <AnimatePresence>
          {view.passMessage && !isFinished && (
            <motion.div
              key={`pass-${view.moveCount}`}
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              className="mb-2 px-3.5 py-1 rounded-full bg-amber-500/20 border border-amber-300/45 text-amber-100 text-xs font-semibold shadow-lg backdrop-blur-md"
            >
              {view.passMessage}
            </motion.div>
          )}
        </AnimatePresence>

        <div
          className="relative w-full aspect-square rounded-[20px] p-3.5 sm:p-5"
          style={{
            maxWidth:
              "min(540px, calc(100vw - 2rem), calc(100dvh - 14.5rem))",
            background:
              "linear-gradient(145deg, #5c3a21 0%, #3d2413 38%, #2b180c 78%, #1e1007 100%)",
            boxShadow:
              "0 26px 56px rgba(0,0,0,0.68), 0 8px 20px rgba(0,0,0,0.45), inset 0 1.5px 1px rgba(245, 208, 160, 0.28), inset 0 -3px 6px rgba(0,0,0,0.7)",
            border: "1px solid rgba(212, 164, 96, 0.28)",
          }}
          onMouseLeave={() => setHoveredKey(null)}
        >
          {/* Subtle brass inlay trim */}
          <div className="pointer-events-none absolute inset-[6px] sm:inset-[8px] rounded-[15px] border border-amber-300/18" />

          {/* Column labels (A–H) top */}
          <div className="pointer-events-none absolute top-[3px] sm:top-[5px] left-5 right-5 sm:left-7 sm:right-7 grid grid-cols-8 text-center">
            {FILES.map((f) => (
              <span
                key={f}
                className="text-[8px] sm:text-[9px] font-mono font-semibold tracking-wider text-amber-200/55 leading-none"
              >
                {f}
              </span>
            ))}
          </div>

          {/* Row labels (1–8) left */}
          <div className="pointer-events-none absolute left-[4px] sm:left-[6px] top-5 bottom-5 sm:top-7 sm:bottom-7 grid grid-rows-8 items-center">
            {Array.from({ length: BOARD_SIZE }, (_, r) => (
              <span
                key={r}
                className="text-[8px] sm:text-[9px] font-mono font-semibold text-amber-200/55 leading-none"
              >
                {r + 1}
              </span>
            ))}
          </div>

          {/* Emerald Baize Playing Surface */}
          <div
            className="relative w-full h-full rounded-[10px] overflow-hidden"
            style={{
              background:
                "radial-gradient(ellipse 85% 80% at 50% 42%, #1d7a52 0%, #14613f 56%, #0d452c 100%)",
              boxShadow:
                "inset 0 4px 16px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(0,0,0,0.45)",
            }}
          >
            {/* 4 Traditional Star Points */}
            {STAR_INTERSECTIONS.map(([sr, sc]) => (
              <span
                key={`star-${sr}-${sc}`}
                aria-hidden="true"
                className="pointer-events-none absolute z-10 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-black/55 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
                style={{
                  left: `${(sc / BOARD_SIZE) * 100}%`,
                  top: `${(sr / BOARD_SIZE) * 100}%`,
                }}
              />
            ))}

            {/* 8×8 Grid */}
            <div className="relative w-full h-full grid grid-cols-8 grid-rows-8">
              {Array.from({ length: BOARD_SIZE }, (_, r) =>
                Array.from({ length: BOARD_SIZE }, (_, c) => {
                  const cell = view.board[r]?.[c] ?? 0;
                  const k = keyOf(r, c);
                  const isLegal = canPlay && legalMap.has(k);
                  const isHovered = isLegal && hoveredKey === k;
                  const isLast =
                    view.lastMove?.row === r && view.lastMove?.col === c;
                  const isFlipped = flippedSet.has(k);
                  const isPreviewFlip = previewFlips.has(k);
                  const isAlt = (r + c) % 2 === 1;

                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={!isLegal}
                      aria-label={`Square ${coordLabel(r, c)}${cell === 1 ? ", Black disc" : cell === 2 ? ", White disc" : isLegal ? ", legal move" : ""}`}
                      onMouseEnter={() => setHoveredKey(isLegal ? k : null)}
                      onFocus={() => setHoveredKey(isLegal ? k : null)}
                      onBlur={() =>
                        setHoveredKey((prev) => (prev === k ? null : prev))
                      }
                      onClick={() => handlePlace(r, c)}
                      className={cn(
                        "relative w-full h-full flex items-center justify-center p-[10%] border-[0.5px] border-black/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300/80 transition-colors",
                        isAlt && "bg-black/[0.04]",
                        isLegal ? "cursor-pointer" : "cursor-default",
                        isHovered && "bg-emerald-300/18"
                      )}
                    >
                      {/* Existing Disc */}
                      {(cell === 1 || cell === 2) && (
                        <motion.div
                          key={
                            isFlipped
                              ? `flip-${k}-${view.moveCount}`
                              : isLast
                                ? `place-${k}-${view.moveCount}`
                                : `disc-${k}-${cell}`
                          }
                          initial={
                            isFlipped
                              ? { scaleX: 0.12, scaleY: 1.08 }
                              : isLast
                                ? { scale: 0.55, opacity: 0.4 }
                                : false
                          }
                          animate={{ scaleX: 1, scaleY: 1, scale: 1, opacity: 1 }}
                          transition={{
                            duration: isFlipped ? flipSec : flipSec * 0.65,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="relative w-full h-full"
                        >
                          <Disc color={cell} />

                          {/* Last move dot */}
                          {isLast && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[22%] h-[22%] rounded-full",
                                cell === 1
                                  ? "bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.85)]"
                                  : "bg-emerald-700 ring-1 ring-white/80 shadow-[0_0_6px_rgba(4,120,87,0.7)]"
                              )}
                            />
                          )}

                          {/* Hover preview ring for discs that will flip */}
                          {isPreviewFlip && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -inset-[3%] rounded-full border-2 border-amber-300/85 shadow-[0_0_10px_rgba(252,211,77,0.6)]"
                            />
                          )}
                        </motion.div>
                      )}

                      {/* Legal move hint dot */}
                      {cell === 0 && isLegal && settings.showHints && !isHovered && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "w-[26%] h-[26%] rounded-full transition-transform",
                            activeColor === 1
                              ? "bg-black/45 ring-1 ring-white/25"
                              : "bg-amber-50/55 ring-1 ring-black/25"
                          )}
                        />
                      )}

                      {/* Hover ghost disc */}
                      {cell === 0 && isHovered && (
                        <div className="relative w-full h-full opacity-60 pointer-events-none">
                          <Disc color={activeColor} />
                          {settings.showHints && previewFlips.size > 0 && (
                            <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-[16px] rounded-full bg-amber-400 text-[#1a1207] text-[9px] font-mono font-extrabold flex items-center justify-center shadow">
                              +{previewFlips.size}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── FOOTER STATUS ─── */}
      <div className="relative z-10 w-full flex items-center justify-center pt-0.5">
        <p className="text-[11px] sm:text-xs text-emerald-100/80 font-medium text-center">
          {isFinished
            ? view.statusText
            : canPlay
              ? `${view.statusText} · ${legalActions.length} legal ${legalActions.length === 1 ? "move" : "moves"}`
              : view.statusText}
        </p>
      </div>
    </div>
  );
}
