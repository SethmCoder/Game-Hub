"use client";

import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { TableSeat } from "@/components/game-room/TableSeat";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { COLS, ROWS } from "./engine";
import type {
  ConnectFourAction,
  ConnectFourView,
  DiscColor,
} from "./types";

const CELL_SIZE = 100;
const HOLE_RADIUS = 39.5;
const SVG_WIDTH = COLS * CELL_SIZE;
const SVG_HEIGHT = ROWS * CELL_SIZE;
const TOTAL_CELLS = ROWS * COLS;

interface DiscVisualProps {
  color: DiscColor;
  className?: string;
}

function DiscVisual({ color, className }: DiscVisualProps) {
  const isCoral = color === 1;
  return (
    <div
      className={cn("relative w-full h-full rounded-full", className)}
      style={{
        background: isCoral
          ? "radial-gradient(circle at 34% 28%, #fda4af 0%, #f43f5e 34%, #be123c 76%, #881337 100%)"
          : "radial-gradient(circle at 34% 28%, #fef08a 0%, #f59e0b 36%, #b45309 78%, #78350f 100%)",
        boxShadow: isCoral
          ? "inset 0 2px 4px rgba(255,228,230,0.65), inset 0 -3px 6px rgba(76,5,25,0.65), 0 2px 5px rgba(0,0,0,0.45)"
          : "inset 0 2px 4px rgba(254,249,195,0.75), inset 0 -3px 6px rgba(69,26,3,0.6), 0 2px 5px rgba(0,0,0,0.45)",
      }}
    >
      {/* Concentric machined recess */}
      <div
        className="absolute inset-[17%] rounded-full"
        style={{
          background: isCoral
            ? "radial-gradient(circle at 60% 66%, #fb7185 0%, #e11d48 52%, #9f1239 100%)"
            : "radial-gradient(circle at 60% 66%, #fde047 0%, #d97706 54%, #92400e 100%)",
          boxShadow: isCoral
            ? "inset 0 2px 5px rgba(76,5,25,0.55), 0 1px 1px rgba(255,228,230,0.38)"
            : "inset 0 2px 5px rgba(69,26,3,0.48), 0 1px 1px rgba(254,249,195,0.48)",
        }}
      />
      {/* Top-left specular highlight */}
      <div
        className="absolute top-[11%] left-[17%] w-[40%] h-[20%] rounded-full -rotate-[26deg] pointer-events-none"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0) 100%)",
        }}
      />
    </div>
  );
}

function DiscSwatch({ color }: { color: DiscColor }) {
  return (
    <span
      className="relative w-5 h-5 sm:w-6 sm:h-6 rounded-full shrink-0 ml-0.5 ring-1 ring-white/25 shadow-md"
      aria-label={color === 1 ? "Coral discs" : "Amber discs"}
    >
      <DiscVisual color={color} />
    </span>
  );
}

interface SeatHeaderInfo {
  player: SeatConfig;
  seatIndex: 0 | 1;
  color: DiscColor;
  discCount: number;
}

export default function Board({
  view,
  viewerId,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<ConnectFourView, ConnectFourAction>) {
  const rawId = useId();
  const svgPrefix = rawId.replace(/:/g, "");
  const maskId = `${svgPrefix}-mask`;
  const plateGradId = `${svgPrefix}-plate`;
  const sheenGradId = `${svgPrefix}-sheen`;

  const [hoveredCol, setHoveredCol] = useState<number | null>(null);

  const isFinished = view.phase === "finished" || view.result !== null;
  const canPlay = canAct && !isSpectator && !isFinished;
  const activeColor: DiscColor = view.currentSeat === 0 ? 1 : 2;

  const legalActionByCol = useMemo(() => {
    const map = new Map<number, ConnectFourAction>();
    for (const action of legalActions) {
      if (action.type === "drop") {
        map.set(action.col, action);
      }
    }
    return map;
  }, [legalActions]);

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    for (const [r, c] of view.winningCells) {
      set.add(`${r},${c}`);
    }
    return set;
  }, [view.winningCells]);

  const discCounts = useMemo<[number, number]>(() => {
    let coral = 0;
    let amber = 0;
    for (let r = 0; r < ROWS; r++) {
      const row = view.board[r];
      if (!row) continue;
      for (let c = 0; c < COLS; c++) {
        if (row[c] === 1) coral++;
        else if (row[c] === 2) amber++;
      }
    }
    return [coral, amber];
  }, [view.board]);

  const { leftSeat, rightSeat } = useMemo<{
    leftSeat: SeatHeaderInfo | null;
    rightSeat: SeatHeaderInfo | null;
  }>(() => {
    const p0 = view.players[0];
    const p1 = view.players[1];
    if (!p0 || !p1) {
      return { leftSeat: null, rightSeat: null };
    }
    const seat0: SeatHeaderInfo = {
      player: p0,
      seatIndex: 0,
      color: 1,
      discCount: discCounts[0],
    };
    const seat1: SeatHeaderInfo = {
      player: p1,
      seatIndex: 1,
      color: 2,
      discCount: discCounts[1],
    };
    const effectiveViewer = isSpectator ? null : (viewerId ?? view.viewerId);
    if (effectiveViewer && effectiveViewer === p1.id) {
      return { leftSeat: seat0, rightSeat: seat1 };
    }
    return { leftSeat: seat1, rightSeat: seat0 };
  }, [view.players, view.viewerId, viewerId, isSpectator, discCounts]);

  const handleDrop = useCallback(
    (col: number) => {
      if (!canPlay) return;
      const action = legalActionByCol.get(col);
      if (!action) return;
      onAction(action);
    },
    [canPlay, legalActionByCol, onAction]
  );

  // Keyboard shortcuts: 1-7 drop into corresponding column
  useEffect(() => {
    if (!canPlay) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key < "1" || e.key > "7") return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const col = Number(e.key) - 1;
      if (!legalActionByCol.has(col)) return;
      e.preventDefault();
      handleDrop(col);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canPlay, legalActionByCol, handleDrop]);

  const previewCol =
    canPlay && hoveredCol !== null && legalActionByCol.has(hoveredCol)
      ? hoveredCol
      : null;

  const speedScale = animDuration(settings.animationSpeed, 1);

  if (!leftSeat || !rightSeat) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players to take their seats…
      </div>
    );
  }

  const winnerIds = new Set(view.result?.winners ?? []);

  const seatBadge = (seat: SeatHeaderInfo): string | undefined => {
    if (isFinished) {
      if (view.result?.isDraw) return "Draw";
      if (winnerIds.has(seat.player.id)) return "Winner";
      return undefined;
    }
    if (view.currentSeat === seat.seatIndex) return "Turn";
    return undefined;
  };

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-6 sm:py-4 select-none">
      {/* Subtle architectural overhead spotlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 72% 62% at 50% 44%, rgba(56, 124, 198, 0.16) 0%, rgba(10, 22, 38, 0.18) 58%, rgba(4, 9, 18, 0.58) 100%)",
        }}
      />

      {/* ─── TOP HEADER: Opponent & Viewer TableSeats + Move Counter ─── */}
      <div className="relative z-10 w-full max-w-3xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
        <TableSeat
          player={leftSeat.player}
          isActive={!isFinished && view.currentSeat === leftSeat.seatIndex}
          subtitle={`${leftSeat.color === 1 ? "Coral" : "Amber"} · ${leftSeat.discCount} ${leftSeat.discCount === 1 ? "disc" : "discs"}`}
          badge={seatBadge(leftSeat)}
          compact
          className="flex-1 sm:flex-initial min-w-[144px]"
        >
          <DiscSwatch color={leftSeat.color} />
        </TableSeat>

        <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-[#3d6fa8]/45 shadow-lg">
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                isFinished
                  ? "bg-amber-300"
                  : activeColor === 1
                    ? "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]"
                    : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]"
              )}
            />
            <span className="text-[11px] sm:text-xs font-mono font-semibold text-slate-100 whitespace-nowrap">
              Move {view.moveCount} / {TOTAL_CELLS}
            </span>
          </div>
        </div>

        <TableSeat
          player={rightSeat.player}
          isActive={!isFinished && view.currentSeat === rightSeat.seatIndex}
          subtitle={`${rightSeat.color === 1 ? "Coral" : "Amber"} · ${rightSeat.discCount} ${rightSeat.discCount === 1 ? "disc" : "discs"}`}
          badge={seatBadge(rightSeat)}
          compact
          className="order-2 sm:order-3 flex-1 sm:flex-initial min-w-[144px] justify-end"
        >
          <DiscSwatch color={rightSeat.color} />
        </TableSeat>
      </div>

      {/* ─── CENTER: Upright Architectural Connect Four Frame ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center py-2">
        <div
          className="relative w-full min-w-[260px]"
          style={{
            maxWidth: "min(540px, calc(100vw - 2.5rem), calc((100dvh - 15.5rem) * 7 / 6))",
          }}
          onMouseLeave={() => setHoveredCol(null)}
        >
          {/* Floating translucent hover preview disc aligned above each column */}
          <div className="px-[10px] sm:px-[14px] mb-1.5 sm:mb-2">
            <div className="grid grid-cols-7">
              {Array.from({ length: COLS }, (_, col) => {
                const isPreview = previewCol === col;
                return (
                  <div
                    key={col}
                    className="relative aspect-square p-[11%] flex items-center justify-center pointer-events-none"
                  >
                    <AnimatePresence>
                      {isPreview && (
                        <motion.div
                          key={`preview-${col}-${activeColor}`}
                          initial={{ opacity: 0, y: -10, scale: 0.84 }}
                          animate={{
                            opacity: 0.78,
                            y: [0, -5, 0],
                            scale: 1,
                          }}
                          exit={{ opacity: 0, y: -6, scale: 0.86 }}
                          transition={{
                            opacity: { duration: 0.14 },
                            scale: { duration: 0.16 },
                            y: {
                              duration: 1.15,
                              repeat: Infinity,
                              ease: "easeInOut",
                            },
                          }}
                          className="w-full h-full drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
                        >
                          <DiscVisual color={activeColor} />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Outer beveled metallic slate-blue frame */}
          <div
            className="relative rounded-t-[20px] rounded-b-[12px] p-[10px] sm:p-[14px]"
            style={{
              background:
                "linear-gradient(160deg, #3574bd 0%, #1d4e89 28%, #163b69 72%, #0e2849 100%)",
              boxShadow:
                "0 24px 50px rgba(0,0,0,0.62), 0 6px 16px rgba(0,0,0,0.4), inset 0 1.5px 1px rgba(191,219,254,0.45), inset 0 -2px 4px rgba(5,16,32,0.75)",
              border: "1px solid rgba(125, 179, 240, 0.35)",
            }}
          >
            {/* Subtle top feeder-slot metallic bevel */}
            <div className="pointer-events-none absolute top-[3px] left-5 right-5 h-[2px] rounded-full bg-gradient-to-r from-transparent via-sky-100/50 to-transparent" />

            {/* Left & right machined vertical edge rails */}
            <div className="pointer-events-none absolute top-3 bottom-3 left-[3px] w-[2px] rounded-full bg-gradient-to-b from-sky-200/35 via-sky-300/12 to-transparent" />
            <div className="pointer-events-none absolute top-3 bottom-3 right-[3px] w-[2px] rounded-full bg-gradient-to-b from-black/35 via-black/20 to-transparent" />

            {/* Inner 7×6 cavity */}
            <div className="relative w-full aspect-[7/6] rounded-[10px] overflow-hidden bg-[#081322] shadow-[inset_0_4px_14px_rgba(0,0,0,0.85)]">
              {/* Layer 1: Recessed back plate */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    "radial-gradient(ellipse 80% 75% at 50% 45%, #0f223a 0%, #071220 100%)",
                }}
              />

              {/* Subtle hovered column light shaft inside cavity */}
              {previewCol !== null && (
                <div
                  className="absolute top-0 bottom-0 pointer-events-none transition-all duration-150"
                  style={{
                    left: `${(previewCol / COLS) * 100}%`,
                    width: `${100 / COLS}%`,
                    background:
                      activeColor === 1
                        ? "linear-gradient(180deg, rgba(251,113,133,0.22) 0%, rgba(251,113,133,0.06) 100%)"
                        : "linear-gradient(180deg, rgba(251,191,36,0.22) 0%, rgba(251,191,36,0.06) 100%)",
                  }}
                />
              )}

              {/* Layer 2: Falling & seated discs (behind perforated front faceplate) */}
              <div className="absolute inset-0 grid grid-cols-7 grid-rows-6 pointer-events-none">
                {Array.from({ length: ROWS }, (_, r) =>
                  Array.from({ length: COLS }, (_, c) => {
                    const cell = view.board[r]?.[c] ?? 0;
                    if (cell !== 1 && cell !== 2) {
                      return <div key={`${r}-${c}`} />;
                    }

                    const isLastMove =
                      view.lastMove?.row === r && view.lastMove?.col === c;
                    const dropOffsetPct = -(r + 1.25) * 100;
                    const baseStiffness = 460 - r * 30;
                    const baseDamping = 24 - r * 0.75;
                    const mass = 0.78 + r * 0.14;

                    return (
                      <div
                        key={`cell-${r}-${c}`}
                        className="relative w-full h-full p-[9%]"
                      >
                        <motion.div
                          key={`disc-${r}-${c}-${cell}`}
                          initial={
                            isLastMove ? { y: `${dropOffsetPct}%` } : false
                          }
                          animate={{ y: "0%" }}
                          transition={{
                            type: "spring",
                            stiffness:
                              baseStiffness / (speedScale * speedScale),
                            damping: baseDamping / speedScale,
                            mass,
                          }}
                          className="w-full h-full"
                        >
                          <DiscVisual color={cell} />
                        </motion.div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Layer 3: Precision-cut slate-blue front faceplate via SVG mask */}
              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={plateGradId} x1="0" y1="0" x2="0.15" y2="1">
                    <stop offset="0%" stopColor="#2661a6" />
                    <stop offset="48%" stopColor="#1d4e89" />
                    <stop offset="100%" stopColor="#163b69" />
                  </linearGradient>
                  <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0.6">
                    <stop offset="0%" stopColor="rgba(186,230,253,0.16)" />
                    <stop offset="38%" stopColor="rgba(186,230,253,0.03)" />
                    <stop offset="68%" stopColor="rgba(7,18,36,0.08)" />
                    <stop offset="100%" stopColor="rgba(7,18,36,0.22)" />
                  </linearGradient>
                  <mask id={maskId}>
                    <rect
                      x="0"
                      y="0"
                      width={SVG_WIDTH}
                      height={SVG_HEIGHT}
                      fill="white"
                    />
                    {Array.from({ length: ROWS }, (_, r) =>
                      Array.from({ length: COLS }, (_, c) => (
                        <circle
                          key={`hole-${r}-${c}`}
                          cx={c * CELL_SIZE + CELL_SIZE / 2}
                          cy={r * CELL_SIZE + CELL_SIZE / 2}
                          r={HOLE_RADIUS}
                          fill="black"
                        />
                      ))
                    )}
                  </mask>
                </defs>

                {/* Masked solid blue board face */}
                <rect
                  x="0"
                  y="0"
                  width={SVG_WIDTH}
                  height={SVG_HEIGHT}
                  fill={`url(#${plateGradId})`}
                  mask={`url(#${maskId})`}
                />
                <rect
                  x="0"
                  y="0"
                  width={SVG_WIDTH}
                  height={SVG_HEIGHT}
                  fill={`url(#${sheenGradId})`}
                  mask={`url(#${maskId})`}
                />

                {/* Machined inner slot rim bevels */}
                {Array.from({ length: ROWS }, (_, r) =>
                  Array.from({ length: COLS }, (_, c) => {
                    const cx = c * CELL_SIZE + CELL_SIZE / 2;
                    const cy = r * CELL_SIZE + CELL_SIZE / 2;
                    return (
                      <g key={`rim-${r}-${c}`}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={HOLE_RADIUS + 0.8}
                          fill="none"
                          stroke="rgba(5, 16, 32, 0.62)"
                          strokeWidth="3.2"
                        />
                        <circle
                          cx={cx}
                          cy={cy + 1.2}
                          r={HOLE_RADIUS + 1.6}
                          fill="none"
                          stroke="rgba(147, 197, 253, 0.2)"
                          strokeWidth="1.4"
                        />
                      </g>
                    );
                  })
                )}
              </svg>

              {/* Layer 4: Last-move indicator & pulsing golden winning rings */}
              <div className="absolute inset-0 grid grid-cols-7 grid-rows-6 pointer-events-none">
                {Array.from({ length: ROWS }, (_, r) =>
                  Array.from({ length: COLS }, (_, c) => {
                    const isWin = winningSet.has(`${r},${c}`);
                    const isLastMove =
                      view.lastMove?.row === r && view.lastMove?.col === c;

                    if (!isWin && !isLastMove) {
                      return <div key={`ov-${r}-${c}`} />;
                    }

                    return (
                      <div
                        key={`ov-${r}-${c}`}
                        className="relative w-full h-full flex items-center justify-center"
                      >
                        {isLastMove && !isWin && (
                          <motion.span
                            initial={{ opacity: 0, scale: 0.4 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.12, duration: 0.18 }}
                            className="w-[22%] h-[22%] rounded-full bg-white/90 ring-2 ring-black/35 shadow-[0_0_8px_rgba(255,255,255,0.7)]"
                          />
                        )}
                        {isWin && (
                          <motion.span
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{
                              opacity: [0.82, 1, 0.82],
                              scale: [0.96, 1.07, 0.96],
                            }}
                            transition={{
                              duration: 1.15,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                            className="w-[82%] h-[82%] rounded-full border-[3px] sm:border-[3.5px] border-[#fde047] shadow-[0_0_18px_rgba(250,204,21,0.9),inset_0_0_10px_rgba(254,240,138,0.65)]"
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Layer 5: Interactive column drop buttons */}
              <div className="absolute inset-0 grid grid-cols-7">
                {Array.from({ length: COLS }, (_, col) => {
                  const isColLegal = canPlay && legalActionByCol.has(col);
                  return (
                    <div
                      key={col}
                      className="h-full w-full"
                      onMouseEnter={() => setHoveredCol(isColLegal ? col : null)}
                    >
                      <button
                        type="button"
                        disabled={!isColLegal}
                        aria-label={`Drop disc in column ${col + 1}`}
                        onFocus={() => {
                          if (isColLegal) setHoveredCol(col);
                        }}
                        onBlur={() => {
                          setHoveredCol((prev) => (prev === col ? null : prev));
                        }}
                        onClick={() => handleDrop(col)}
                        className={cn(
                          "h-full w-full bg-transparent border-0 p-0 focus:outline-none focus-visible:bg-white/10 transition-colors",
                          isColLegal ? "cursor-pointer" : "cursor-default"
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sturdy angled architectural base feet & column-aligned tray rail */}
          <div className="relative -mt-[2px] pointer-events-none">
            {/* Left angled foot */}
            <div
              className="absolute top-0 -left-2.5 sm:-left-4 w-7 sm:w-10 h-5 sm:h-7 rounded-bl-lg rounded-br-sm border-t border-sky-200/35 shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
              style={{
                background:
                  "linear-gradient(135deg, #255d9f 0%, #163b69 55%, #0c223e 100%)",
                transform: "skewX(-24deg)",
              }}
            />

            {/* Right angled foot */}
            <div
              className="absolute top-0 -right-2.5 sm:-right-4 w-7 sm:w-10 h-5 sm:h-7 rounded-br-lg rounded-bl-sm border-t border-sky-200/35 shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
              style={{
                background:
                  "linear-gradient(225deg, #255d9f 0%, #163b69 55%, #0c223e 100%)",
                transform: "skewX(24deg)",
              }}
            />

            {/* Full-width tray bar aligned flush with the 7 columns */}
            <div className="relative z-10 h-5 sm:h-6 rounded-b-xl bg-gradient-to-b from-[#13335b] to-[#0b1f39] border-x border-b border-sky-300/20 shadow-[0_8px_16px_rgba(0,0,0,0.5)] px-[10px] sm:px-[14px] flex items-center">
              <div className="w-full grid grid-cols-7 text-center">
                {Array.from({ length: COLS }, (_, col) => {
                  const active = previewCol === col;
                  const legal = canPlay && legalActionByCol.has(col);
                  return (
                    <span
                      key={col}
                      className={cn(
                        "text-[10px] sm:text-[11px] font-mono font-semibold transition-colors",
                        active
                          ? activeColor === 1
                            ? "text-rose-300"
                            : "text-amber-300"
                          : legal
                            ? "text-sky-200/60"
                            : "text-sky-200/25"
                      )}
                    >
                      {col + 1}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Grounded ambient contact shadow beneath the stand */}
          <div
            className="mx-auto mt-1 h-2.5 w-[96%] rounded-full pointer-events-none"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 75%)",
            }}
          />
        </div>
      </div>

      {/* ─── FOOTER: Concise turn / keyboard hint ─── */}
      <div className="relative z-10 w-full flex items-center justify-center pt-0.5">
        <p className="text-[11px] sm:text-xs text-slate-300/75 font-medium text-center">
          {isFinished
            ? view.statusText
            : canPlay
              ? `${view.statusText} · Click a column or press 1–7`
              : view.statusText}
        </p>
      </div>
    </div>
  );
}
