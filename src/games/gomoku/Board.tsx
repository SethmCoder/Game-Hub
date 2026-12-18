"use client";

import React, { useCallback, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { TableSeat } from "@/components/game-room/TableSeat";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  BOARD_SIZE,
  colorName,
  coordLabel,
  FILES,
  seatColor,
  STAR_POINTS,
  TOTAL_CELLS,
} from "./engine";
import type { GomokuAction, GomokuView, StoneColor } from "./types";

function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

function Stone({ color, className }: { color: StoneColor; className?: string }) {
  const isBlack = color === 1;
  return (
    <div
      className={cn("relative w-full h-full rounded-full", className)}
      style={{
        background: isBlack
          ? "radial-gradient(circle at 32% 28%, #5b5f68 0%, #27292e 28%, #101114 70%, #050506 100%)"
          : "radial-gradient(circle at 32% 28%, #ffffff 0%, #faf7f0 42%, #e6dfd1 78%, #c7beac 100%)",
        boxShadow: isBlack
          ? "inset 0 1px 2px rgba(255,255,255,0.28), inset 0 -2px 4px rgba(0,0,0,0.85), 1px 2px 4px rgba(0,0,0,0.58)"
          : "inset 0 1px 2px rgba(255,255,255,0.95), inset 0 -2px 4px rgba(96,82,60,0.38), 1px 2px 4px rgba(0,0,0,0.45)",
      }}
    >
      {/* Crisp specular highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[14%] left-[19%] w-[34%] h-[18%] rounded-full -rotate-[25deg]"
        style={{
          background: isBlack
            ? "linear-gradient(180deg, rgba(255,255,255,0.36) 0%, rgba(255,255,255,0) 100%)"
            : "linear-gradient(180deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 100%)",
        }}
      />
    </div>
  );
}

function StoneSwatch({ color }: { color: StoneColor }) {
  return (
    <span
      className="relative w-5 h-5 sm:w-6 sm:h-6 rounded-full shrink-0 ml-0.5 shadow"
      aria-label={color === 1 ? "Black stones" : "White stones"}
    >
      <Stone color={color} />
    </span>
  );
}

interface SeatInfo {
  player: SeatConfig;
  seatIndex: 0 | 1;
  color: StoneColor;
  stoneCount: number;
}

export default function Board({
  view,
  viewerId,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<GomokuView, GomokuAction>) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const isFinished = view.phase === "finished" || view.result !== null;
  const canPlay = canAct && !isSpectator && !isFinished;
  const activeColor = seatColor(view.currentSeat);

  const legalMap = useMemo(() => {
    const map = new Map<string, GomokuAction>();
    for (const action of legalActions) {
      if (action.type === "place") {
        map.set(keyOf(action.row, action.col), action);
      }
    }
    return map;
  }, [legalActions]);

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    for (const [r, c] of view.winningLine) {
      set.add(keyOf(r, c));
    }
    return set;
  }, [view.winningLine]);

  const stoneCounts = useMemo<[number, number]>(() => {
    let black = 0;
    let white = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      const row = view.board[r];
      if (!row) continue;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (row[c] === 1) black++;
        else if (row[c] === 2) white++;
      }
    }
    return [black, white];
  }, [view.board]);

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
      stoneCount: stoneCounts[0],
    };
    const s1: SeatInfo = {
      player: p1,
      seatIndex: 1,
      color: 2,
      stoneCount: stoneCounts[1],
    };
    const effective = isSpectator ? null : (viewerId ?? view.viewerId);
    if (effective === p1.id) {
      return { leftSeat: s0, rightSeat: s1 };
    }
    return { leftSeat: s1, rightSeat: s0 };
  }, [view.players, stoneCounts, view.viewerId, viewerId, isSpectator]);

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

  const placeSec = animDuration(settings.animationSpeed, 0.16);
  const svgSpan = BOARD_SIZE * 100;
  const lineStart = 50;
  const lineEnd = svgSpan - 50;

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden px-2.5 py-2.5 sm:px-6 sm:py-3.5 select-none">
      {/* Warm hinoki parlor spotlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 74% 64% at 50% 48%, rgba(214, 158, 72, 0.18) 0%, rgba(48, 30, 12, 0.22) 56%, rgba(12, 8, 4, 0.62) 100%)",
        }}
      />

      {/* ─── TOP HEADER: Compact Player Cards & Move Counter ─── */}
      <div className="relative z-10 w-full max-w-3xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
        <TableSeat
          player={leftSeat.player}
          isActive={!isFinished && view.currentSeat === leftSeat.seatIndex}
          subtitle={`${colorName(leftSeat.color)} · ${leftSeat.stoneCount}`}
          badge={badgeFor(leftSeat)}
          compact
          className="flex-1 sm:flex-initial min-w-[138px]"
        >
          <StoneSwatch color={leftSeat.color} />
        </TableSeat>

        <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-amber-300/25 shadow-lg">
            <span
              className={cn(
                "w-2.5 h-2.5 rounded-full",
                isFinished
                  ? "bg-amber-300"
                  : activeColor === 1
                    ? "bg-zinc-900 border border-white/45"
                    : "bg-[#f7f2e8] border border-stone-500/60"
              )}
            />
            <span className="text-[11px] sm:text-xs font-mono font-semibold text-amber-100 whitespace-nowrap">
              Move {view.moveCount} / {TOTAL_CELLS}
            </span>
          </div>
        </div>

        <TableSeat
          player={rightSeat.player}
          isActive={!isFinished && view.currentSeat === rightSeat.seatIndex}
          subtitle={`${colorName(rightSeat.color)} · ${rightSeat.stoneCount}`}
          badge={badgeFor(rightSeat)}
          compact
          className="order-2 sm:order-3 flex-1 sm:flex-initial min-w-[138px] justify-end"
        >
          <StoneSwatch color={rightSeat.color} />
        </TableSeat>
      </div>

      {/* ─── CENTER: 15×15 Warm Cypress Goban Wood Board ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center py-2">
        <div
          className="relative w-full aspect-square rounded-[14px] sm:rounded-[18px] p-3.5 sm:p-5"
          style={{
            maxWidth:
              "min(590px, calc(100vw - 1.5rem), calc(100dvh - 13.5rem))",
            background:
              "linear-gradient(145deg, #e5be7d 0%, #d8a95f 36%, #c89448 72%, #b57f35 100%)",
            boxShadow:
              "0 26px 56px rgba(0,0,0,0.68), 0 8px 18px rgba(0,0,0,0.45), inset 0 2px 2px rgba(255,244,218,0.58), inset 0 -4px 8px rgba(82,48,12,0.5)",
            border: "1px solid rgba(116, 72, 20, 0.55)",
          }}
          onMouseLeave={() => setHoveredKey(null)}
        >
          {/* Subtle hinoki cypress vertical wood grain */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-35"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(120,68,16,0.08) 0px, rgba(120,68,16,0.08) 1px, transparent 1px, transparent 9px), repeating-linear-gradient(90deg, rgba(255,242,212,0.09) 0px, rgba(255,242,212,0.09) 2px, transparent 2px, transparent 19px)",
            }}
          />

          {/* Bottom column coordinates (A–O) */}
          <div className="pointer-events-none absolute bottom-[3px] sm:bottom-[5px] left-3.5 right-3.5 sm:left-5 sm:right-5 grid grid-cols-15 text-center">
            {FILES.map((f) => (
              <span
                key={f}
                className="text-[7px] sm:text-[9px] font-mono font-bold text-[#4e300d]/70 leading-none"
              >
                {f}
              </span>
            ))}
          </div>

          {/* Left row coordinates (15–1) */}
          <div className="pointer-events-none absolute left-[2px] sm:left-[4px] top-3.5 bottom-3.5 sm:top-5 sm:bottom-5 grid grid-rows-15 items-center w-3 sm:w-4 text-center">
            {Array.from({ length: BOARD_SIZE }, (_, r) => (
              <span
                key={r}
                className="text-[7px] sm:text-[9px] font-mono font-bold text-[#4e300d]/70 leading-none"
              >
                {BOARD_SIZE - r}
              </span>
            ))}
          </div>

          {/* Grid + Stones area */}
          <div className="relative w-full h-full">
            {/* Crisp SVG Goban lines & 5 hoshi star points */}
            <svg
              viewBox={`0 0 ${svgSpan} ${svgSpan}`}
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              {/* Outer border */}
              <rect
                x={lineStart}
                y={lineStart}
                width={lineEnd - lineStart}
                height={lineEnd - lineStart}
                fill="none"
                stroke="#3a2208"
                strokeWidth="7"
                strokeOpacity="0.88"
              />

              {/* Interior lines */}
              {Array.from({ length: BOARD_SIZE - 2 }, (_, idx) => {
                const pos = (idx + 1) * 100 + 50;
                return (
                  <g key={idx}>
                    <line
                      x1={lineStart}
                      y1={pos}
                      x2={lineEnd}
                      y2={pos}
                      stroke="#3a2208"
                      strokeWidth="3.5"
                      strokeOpacity="0.72"
                    />
                    <line
                      x1={pos}
                      y1={lineStart}
                      x2={pos}
                      y2={lineEnd}
                      stroke="#3a2208"
                      strokeWidth="3.5"
                      strokeOpacity="0.72"
                    />
                  </g>
                );
              })}

              {/* 5 Traditional Star Points (Hoshi) */}
              {STAR_POINTS.map(([sr, sc]) => (
                <circle
                  key={`hoshi-${sr}-${sc}`}
                  cx={sc * 100 + 50}
                  cy={sr * 100 + 50}
                  r="11"
                  fill="#2c1905"
                  fillOpacity="0.88"
                />
              ))}
            </svg>

            {/* Interactive 15×15 intersection grid */}
            <div
              className="relative w-full h-full grid"
              style={{
                gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: BOARD_SIZE }, (_, r) =>
                Array.from({ length: BOARD_SIZE }, (_, c) => {
                  const cell = view.board[r]?.[c] ?? 0;
                  const k = keyOf(r, c);
                  const isLegal = canPlay && legalMap.has(k);
                  const isHovered = isLegal && hoveredKey === k;
                  const isLast =
                    view.lastMove?.row === r && view.lastMove?.col === c;
                  const isWin = winningSet.has(k);

                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={!isLegal}
                      aria-label={`Intersection ${coordLabel(r, c)}${cell === 1 ? ", Black stone" : cell === 2 ? ", White stone" : isLegal ? ", empty" : ""}`}
                      onMouseEnter={() => setHoveredKey(isLegal ? k : null)}
                      onFocus={() => setHoveredKey(isLegal ? k : null)}
                      onBlur={() =>
                        setHoveredKey((prev) => (prev === k ? null : prev))
                      }
                      onClick={() => handlePlace(r, c)}
                      className={cn(
                        "relative w-full h-full flex items-center justify-center p-[6%] bg-transparent border-0 focus:outline-none",
                        isLegal ? "cursor-pointer" : "cursor-default"
                      )}
                    >
                      {/* Placed Stone */}
                      {(cell === 1 || cell === 2) && (
                        <motion.div
                          key={isLast ? `last-${k}-${view.moveCount}` : `st-${k}-${cell}`}
                          initial={isLast ? { scale: 0.55, opacity: 0.5 } : false}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{
                            duration: placeSec,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="relative w-full h-full"
                        >
                          <Stone color={cell} />

                          {/* Last move dot */}
                          {isLast && !isWin && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[26%] h-[26%] rounded-full",
                                cell === 1
                                  ? "bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]"
                                  : "bg-rose-600 shadow-[0_0_5px_rgba(225,29,72,0.8)]"
                              )}
                            />
                          )}

                          {/* Winning line glowing brass ring */}
                          {isWin && (
                            <motion.span
                              aria-hidden="true"
                              animate={{
                                scale: [0.95, 1.12, 0.95],
                                opacity: [0.85, 1, 0.85],
                              }}
                              transition={{
                                duration: 1.1,
                                repeat: Infinity,
                                ease: "easeInOut",
                              }}
                              className="pointer-events-none absolute -inset-[10%] rounded-full border-2 sm:border-[2.5px] border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.95),inset_0_0_6px_rgba(254,240,138,0.7)]"
                            />
                          )}
                        </motion.div>
                      )}

                      {/* Hover ghost stone */}
                      {cell === 0 && isHovered && (
                        <div className="relative w-full h-full opacity-55 pointer-events-none">
                          <Stone color={activeColor} />
                          {settings.showHints && (
                            <span
                              aria-hidden="true"
                              className="absolute -inset-[8%] rounded-full border border-[#3a2208]/60"
                            />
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
        <p className="text-[11px] sm:text-xs text-amber-100/80 font-medium text-center">
          {view.statusText}
        </p>
      </div>
    </div>
  );
}
