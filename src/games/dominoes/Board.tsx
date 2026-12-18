"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Layers, SkipForward } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { playSound } from "@/lib/game-engine/sound";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type { DominoAction, DominoEnd, DominoTile, DominoView } from "./types";

const PIP_COORDS: Record<number, readonly [number, number][]> = {
  0: [],
  1: [[50, 50]],
  2: [
    [26, 26],
    [74, 74],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [26, 26],
    [74, 26],
    [26, 74],
    [74, 74],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [26, 22],
    [74, 22],
    [26, 50],
    [74, 50],
    [26, 78],
    [74, 78],
  ],
};

function PipFace({ value, sizeClass }: { value: number; sizeClass: string }) {
  const coords = PIP_COORDS[value] ?? [];
  return (
    <svg viewBox="0 0 100 100" className={cn("shrink-0", sizeClass)} aria-hidden="true">
      {coords.map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy + 2} r={10.5} fill="rgba(255,255,255,0.65)" />
          <circle cx={cx} cy={cy} r={10.5} fill="#1f140d" />
          <circle cx={cx - 2.2} cy={cy - 2.2} r={2.8} fill="rgba(255,244,224,0.22)" />
        </g>
      ))}
    </svg>
  );
}

interface DominoTileVisualProps {
  tile: DominoTile;
  orientation: "horizontal" | "vertical";
  size?: "xs" | "sm" | "md" | "lg";
  highlight?: boolean;
  selected?: boolean;
  muted?: boolean;
  onClick?: () => void;
  className?: string;
}

const FACE_SIZES = {
  xs: "w-5 h-5",
  sm: "w-7 h-7 sm:w-8 sm:h-8",
  md: "w-9 h-9 sm:w-10 sm:h-10",
  lg: "w-10 h-10 sm:w-12 sm:h-12",
} as const;

function DominoTileVisual({
  tile,
  orientation,
  size = "md",
  highlight = false,
  selected = false,
  muted = false,
  onClick,
  className,
}: DominoTileVisualProps) {
  const isHoriz = orientation === "horizontal";
  const faceSize = FACE_SIZES[size];
  const interactive = Boolean(onClick);

  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      aria-label={`Domino ${tile.a}-${tile.b}`}
      className={cn(
        "relative inline-flex items-center justify-center rounded-[7px] border select-none shrink-0 transition-all",
        isHoriz ? "flex-row px-[2px] py-[2px]" : "flex-col px-[2px] py-[2px]",
        selected
          ? "border-[#f4c761] ring-2 ring-[#f4c761]/80 -translate-y-2.5 shadow-[0_14px_24px_rgba(0,0,0,0.6),0_0_18px_rgba(244,199,97,0.45)]"
          : highlight
            ? "border-[#e5b85c]/80 shadow-[0_6px_14px_rgba(0,0,0,0.5),0_0_10px_rgba(244,199,97,0.25)] hover:-translate-y-1.5 cursor-pointer"
            : "border-[#b89b6a]/65 shadow-[0_4px_10px_rgba(0,0,0,0.45)]",
        muted && "opacity-55",
        className
      )}
      style={{
        background:
          "linear-gradient(155deg, #fffdf7 0%, #f6ebd4 55%, #e6d4b3 100%)",
      }}
    >
      <PipFace value={tile.a} sizeClass={faceSize} />
      {/* Brass divider bar */}
      <div
        className={cn(
          "relative flex items-center justify-center shrink-0",
          isHoriz ? "w-[2.5px] h-[72%]" : "h-[2.5px] w-[72%]"
        )}
        style={{
          background:
            "linear-gradient(90deg, #9a7029 0%, #e5be67 50%, #8c6220 100%)",
          borderRadius: "9999px",
        }}
      >
        <span className="h-[4px] w-[4px] rounded-full bg-[#d4a843] ring-[0.5px] ring-[#5e3f10]" />
      </div>
      <PipFace value={tile.b} sizeClass={faceSize} />
    </div>
  );
}

export default function DominoesBoard({
  view,
  viewerId,
  canAct,
  legalActions,
  onAction,
  settings,
}: GameBoardProps<DominoView, DominoAction>) {
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const chainScrollRef = useRef<HTMLDivElement | null>(null);

  // Clear selection whenever turn/viewer/chain changes
  useEffect(() => {
    setSelectedTileId(null);
  }, [viewerId, view.turnNumber, view.chain.length, view.phase]);

  // Smoothly scroll chain when a tile is played on either end
  useEffect(() => {
    const el = chainScrollRef.current;
    if (!el || !view.lastMove || view.lastMove.type !== "play") return;
    if (view.lastMove.end === "left") {
      el.scrollTo({ left: 0, behavior: "smooth" });
    } else {
      el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
    }
  }, [view.chain.length, view.lastMove]);

  const playableEndsByTile = useMemo(() => {
    const map = new Map<string, DominoEnd[]>();
    if (!canAct) return map;
    for (const act of legalActions) {
      if (act.type === "play") {
        const list = map.get(act.tileId) ?? [];
        if (!list.includes(act.end)) list.push(act.end);
        map.set(act.tileId, list);
      }
    }
    return map;
  }, [canAct, legalActions]);

  const canDraw = useMemo(
    () => canAct && legalActions.some((a) => a.type === "draw"),
    [canAct, legalActions]
  );
  const canPass = useMemo(
    () => canAct && legalActions.some((a) => a.type === "pass"),
    [canAct, legalActions]
  );

  const displayedHand = useMemo(() => {
    const copy = [...view.myHand];
    if (settings.autoSortHand) {
      copy.sort((x, y) => y.a + y.b - (x.a + x.b) || y.b - x.b || y.a - x.a);
    }
    return copy;
  }, [settings.autoSortHand, view.myHand]);

  const handleTileClick = useCallback(
    (tile: DominoTile) => {
      if (!canAct) return;
      const ends = playableEndsByTile.get(tile.id);
      if (!ends || ends.length === 0) return;

      if (ends.length === 1 || view.chain.length === 0) {
        onAction({ type: "play", tileId: tile.id, end: ends[0] });
        setSelectedTileId(null);
        return;
      }

      if (selectedTileId === tile.id) {
        setSelectedTileId(null);
      } else {
        setSelectedTileId(tile.id);
        playSound("tick", settings.soundEnabled);
      }
    },
    [
      canAct,
      onAction,
      playableEndsByTile,
      selectedTileId,
      settings.soundEnabled,
      view.chain.length,
    ]
  );

  const handlePlaceSelected = useCallback(
    (end: DominoEnd) => {
      if (!canAct || !selectedTileId) return;
      const ends = playableEndsByTile.get(selectedTileId);
      if (!ends?.includes(end)) return;
      onAction({ type: "play", tileId: selectedTileId, end });
      setSelectedTileId(null);
    },
    [canAct, onAction, playableEndsByTile, selectedTileId]
  );

  const selectedEnds = selectedTileId
    ? playableEndsByTile.get(selectedTileId) ?? []
    : [];
  const showLeftDrop = canAct && selectedEnds.includes("left");
  const showRightDrop = canAct && selectedEnds.includes("right");

  const opponents = useMemo(() => {
    if (!view.myPlayerId) return view.players;
    return view.players.filter((p) => p.id !== view.myPlayerId);
  }, [view.myPlayerId, view.players]);

  const mySeat = useMemo(
    () => view.players.find((p) => p.id === view.myPlayerId) ?? null,
    [view.myPlayerId, view.players]
  );

  const lastPlayedId =
    view.lastMove?.type === "play" ? view.lastMove.tile.id : null;

  return (
    <div
      className="flex flex-1 min-h-0 w-full flex-col items-center justify-between gap-3 overflow-hidden px-3 py-3 sm:px-6 sm:py-4"
      style={{
        background:
          "radial-gradient(ellipse at 50% 38%, #3c2618 0%, #24150c 58%, #140b06 100%)",
      }}
    >
      {/* Top Row: Opponents + Boneyard + Status */}
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {opponents.map((opp) => {
            const count = view.handCounts[opp.id] ?? 0;
            const pips = view.pipCounts?.[opp.id];
            return (
              <TableSeat
                key={opp.id}
                player={opp}
                isActive={view.currentPlayerIds.includes(opp.id)}
                subtitle={
                  pips !== undefined
                    ? `${pips} pips left`
                    : `${count} ${count === 1 ? "tile" : "tiles"}`
                }
                badge={view.scores[opp.id] ? `+${view.scores[opp.id]}` : undefined}
                compact
              >
                <div className="ml-1 flex items-center gap-[2px]">
                  {Array.from({ length: Math.min(count, 7) }, (_, i) => (
                    <span
                      key={i}
                      className="h-4 w-2 rounded-[2px] border border-[#c9a45c]/60 bg-[#2a1a10] shadow-sm"
                    />
                  ))}
                  {count > 7 && (
                    <span className="ml-0.5 text-[10px] font-semibold text-amber-200/80">
                      +{count - 7}
                    </span>
                  )}
                </div>
              </TableSeat>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-full border border-[#d4a843]/35 bg-[#1b0f08]/90 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-amber-100 shadow-lg">
            {view.statusText}
          </div>

          <div
            className="flex items-center gap-1.5 rounded-xl border border-[#d4a843]/35 bg-[#1d1109]/90 px-3 py-1.5 text-xs font-semibold text-amber-200 shadow-md"
            title="Remaining tiles in the boneyard"
          >
            <Layers className="h-3.5 w-3.5 text-[#e5be67]" />
            <span>Boneyard: {view.boneyardCount}</span>
          </div>
        </div>
      </div>

      {/* Center Table: Domino Chain */}
      <div
        className="relative flex w-full max-w-6xl flex-1 min-h-0 flex-col items-center justify-center rounded-3xl border border-[#c9a14e]/35 p-3 sm:p-5 shadow-[inset_0_0_60px_rgba(0,0,0,0.65),0_16px_40px_rgba(0,0,0,0.5)]"
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, #2f1f14 0%, #1d120b 75%, #160d07 100%)",
        }}
      >
        {/* Subtle inner brass trim */}
        <div className="pointer-events-none absolute inset-2.5 rounded-2xl border border-[#d4a843]/15" />

        {/* End indicators */}
        {view.chain.length > 0 && (
          <div className="mb-2 flex items-center gap-3 text-[11px] font-medium text-amber-200/75">
            <span className="rounded-full bg-black/35 px-2.5 py-0.5 border border-[#d4a843]/25">
              Left: <strong className="text-amber-100">{view.leftEnd}</strong>
            </span>
            <span className="text-amber-300/40">•</span>
            <span>{view.chain.length} played</span>
            <span className="text-amber-300/40">•</span>
            <span className="rounded-full bg-black/35 px-2.5 py-0.5 border border-[#d4a843]/25">
              Right: <strong className="text-amber-100">{view.rightEnd}</strong>
            </span>
          </div>
        )}

        {/* Chain scroll container */}
        <div
          ref={chainScrollRef}
          className="relative z-10 flex w-full flex-1 items-center overflow-x-auto px-4 py-6"
        >
          <div className="mx-auto flex items-center gap-1.5 sm:gap-2">
            {view.chain.length === 0 ? (
              <div className="flex h-20 w-56 items-center justify-center rounded-2xl border-2 border-dashed border-[#d4a843]/35 bg-black/20 text-xs sm:text-sm font-medium text-amber-200/70">
                Play any domino to start
              </div>
            ) : (
              <>
                {showLeftDrop && (
                  <motion.button
                    type="button"
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    onClick={() => handlePlaceSelected("left")}
                    className="flex h-12 items-center gap-1 rounded-xl border-2 border-[#f4c761] bg-[#f4c761]/20 px-3 text-xs font-bold uppercase tracking-wider text-[#fde68a] shadow-[0_0_20px_rgba(244,199,97,0.45)] hover:bg-[#f4c761]/35 transition cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Left
                  </motion.button>
                )}

                {view.chain.map((tile) => {
                  const isDouble = tile.a === tile.b;
                  const isLast = tile.id === lastPlayedId;
                  return (
                    <motion.div
                      key={tile.id}
                      layout
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.2 }}
                      className="shrink-0"
                    >
                      <DominoTileVisual
                        tile={tile}
                        orientation={isDouble ? "vertical" : "horizontal"}
                        size="sm"
                        highlight={isLast}
                      />
                    </motion.div>
                  );
                })}

                {showRightDrop && (
                  <motion.button
                    type="button"
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    onClick={() => handlePlaceSelected("right")}
                    className="flex h-12 items-center gap-1 rounded-xl border-2 border-[#f4c761] bg-[#f4c761]/20 px-3 text-xs font-bold uppercase tracking-wider text-[#fde68a] shadow-[0_0_20px_rgba(244,199,97,0.45)] hover:bg-[#f4c761]/35 transition cursor-pointer shrink-0"
                  >
                    Right
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Finished: revealed remaining hands */}
        {view.phase === "finished" && view.revealedHands && (
          <div className="relative z-10 mt-1 flex w-full flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#d4a843]/30 bg-black/40 px-4 py-2.5">
            {view.players.map((p) => {
              const tiles = view.revealedHands?.[p.id] ?? [];
              const pips = view.pipCounts?.[p.id] ?? 0;
              const isWinner = view.result?.winners.includes(p.id);
              return (
                <div
                  key={p.id}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border px-3 py-1.5",
                    isWinner
                      ? "border-[#f4c761]/70 bg-[#f4c761]/10"
                      : "border-white/10 bg-white/5"
                  )}
                >
                  <span className="text-[11px] font-semibold text-amber-100">
                    {p.name} — {pips} pips
                  </span>
                  {tiles.length === 0 ? (
                    <span className="text-[10px] text-emerald-300 font-medium">
                      Dominoed out!
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {tiles.map((t) => (
                        <DominoTileVisual
                          key={t.id}
                          tile={t}
                          orientation="horizontal"
                          size="xs"
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom: Player Controls & Hand Dock */}
      <div className="flex w-full max-w-5xl flex-col items-center gap-2">
        {/* Inline choose-end / draw / pass bar */}
        <div className="flex min-h-[36px] flex-wrap items-center justify-center gap-2">
          {showLeftDrop && showRightDrop && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlaceSelected("left")}
                className="flex items-center gap-1 rounded-xl border border-[#f4c761] bg-[#f4c761]/20 px-3.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-[#f4c761]/35 transition cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Play Left ({view.leftEnd})
              </button>
              <button
                type="button"
                onClick={() => handlePlaceSelected("right")}
                className="flex items-center gap-1 rounded-xl border border-[#f4c761] bg-[#f4c761]/20 px-3.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-[#f4c761]/35 transition cursor-pointer"
              >
                Play Right ({view.rightEnd})
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {canDraw && (
            <button
              type="button"
              onClick={() => onAction({ type: "draw" })}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a843] to-[#b58228] px-5 py-2 text-xs sm:text-sm font-bold text-[#1a0f07] shadow-[0_0_20px_rgba(212,168,67,0.4)] hover:brightness-110 transition cursor-pointer"
            >
              <Layers className="h-4 w-4" />
              Draw from Boneyard ({view.boneyardCount})
            </button>
          )}

          {canPass && (
            <button
              type="button"
              onClick={() => onAction({ type: "pass" })}
              className="flex items-center gap-2 rounded-xl border border-amber-300/50 bg-amber-900/50 px-5 py-2 text-xs sm:text-sm font-semibold text-amber-100 hover:bg-amber-800/60 transition cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
              Pass Turn
            </button>
          )}
        </div>

        {/* Viewer seat + hand */}
        {mySeat ? (
          <div className="flex w-full flex-col items-center gap-2 rounded-2xl border border-[#c9a14e]/30 bg-[#190e07]/90 px-3 py-3 shadow-xl">
            <div className="flex w-full items-center justify-between px-1">
              <TableSeat
                player={mySeat}
                isActive={view.currentPlayerIds.includes(mySeat.id)}
                subtitle={`${view.myHand.length} ${view.myHand.length === 1 ? "tile" : "tiles"}`}
                badge={view.scores[mySeat.id] ? `+${view.scores[mySeat.id]}` : "You"}
                compact
              />
              <span className="text-[11px] text-amber-200/65">
                {canAct
                  ? canDraw
                    ? "No matching tile — draw from the boneyard"
                    : canPass
                      ? "No moves & boneyard empty — pass"
                      : selectedTileId
                        ? "Choose Left or Right end"
                        : "Click a glowing domino to play"
                  : view.phase === "finished"
                    ? "Round complete"
                    : "Waiting for opponent..."}
              </span>
            </div>

            <div className="flex w-full items-end justify-center overflow-x-auto pb-1 pt-3">
              <div className="flex items-end gap-2 sm:gap-2.5 px-2">
                {displayedHand.map((tile) => {
                  const ends = playableEndsByTile.get(tile.id);
                  const isPlayable = Boolean(ends && ends.length > 0);
                  const isSelected = selectedTileId === tile.id;
                  return (
                    <DominoTileVisual
                      key={tile.id}
                      tile={tile}
                      orientation="vertical"
                      size="md"
                      highlight={isPlayable && !isSelected}
                      selected={isSelected}
                      muted={canAct && !isPlayable && !canDraw && !canPass}
                      onClick={isPlayable ? () => handleTileClick(tile) : undefined}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#c9a14e]/25 bg-black/35 px-4 py-2 text-xs text-amber-200/75">
            Spectating match — player hands are hidden until round end.
          </div>
        )}
      </div>
    </div>
  );
}
