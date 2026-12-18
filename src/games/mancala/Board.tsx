"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpDown, Sparkles } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { playSound } from "@/lib/game-engine/sound";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { simulateSow, STORE_0, STORE_1 } from "./engine";
import type { MancalaAction, MancalaView } from "./types";

const GEM_PALETTE: readonly { hi: string; mid: string; lo: string }[] = [
  { hi: "#a7f3d0", mid: "#10b981", lo: "#065f46" }, // emerald
  { hi: "#bae6fd", mid: "#0ea5e9", lo: "#0c4a6e" }, // sapphire
  { hi: "#fde68a", mid: "#f59e0b", lo: "#78350f" }, // amber
  { hi: "#fecdd3", mid: "#f43f5e", lo: "#881337" }, // ruby
  { hi: "#ddd6fe", mid: "#8b5cf6", lo: "#4c1d95" }, // amethyst
  { hi: "#99f6e4", mid: "#14b8a6", lo: "#115e59" }, // turquoise
  { hi: "#fed7aa", mid: "#f97316", lo: "#7c2d12" }, // carnelian
  { hi: "#f5f5f4", mid: "#d6d3d1", lo: "#57534e" }, // pearl
];

interface PebbleSpec {
  id: number;
  x: number; // % within bowl
  y: number; // % within bowl
  rot: number;
  palette: { hi: string; mid: string; lo: string };
}

function generatePebbles(
  count: number,
  seedOffset: number,
  isStore: boolean
): PebbleSpec[] {
  const maxVisible = isStore ? 32 : 20;
  const visible = Math.min(count, maxVisible);
  const specs: PebbleSpec[] = [];
  const goldenAngle = 2.399963229728653;

  for (let i = 0; i < visible; i++) {
    const hash = Math.abs(Math.sin((seedOffset + 1) * 97.3 + i * 31.7) * 10000);
    const radiusFrac = visible === 1 ? 0 : Math.sqrt((i + 0.5) / visible);
    const angle = i * goldenAngle + (seedOffset % 7) * 0.45;
    const rx = isStore ? 26 : 29;
    const ry = isStore ? 34 : 26;
    const x = 50 + Math.cos(angle) * radiusFrac * rx;
    const y = 50 + Math.sin(angle) * radiusFrac * ry;
    const rot = Math.floor((hash % 1) * 180) - 90;
    const palette = GEM_PALETTE[(i + seedOffset * 3) % GEM_PALETTE.length];
    specs.push({ id: i, x, y, rot, palette });
  }
  return specs;
}

function PebbleCluster({
  count,
  pitIndex,
  isStore = false,
}: {
  count: number;
  pitIndex: number;
  isStore?: boolean;
}) {
  const pebbles = useMemo(
    () => generatePebbles(count, pitIndex, isStore),
    [count, pitIndex, isStore]
  );

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-[inherit]">
      {pebbles.map((p) => (
        <span
          key={p.id}
          className={cn(
            "absolute rounded-full -translate-x-1/2 -translate-y-1/2",
            isStore
              ? "w-3 h-2.5 sm:w-3.5 sm:h-3"
              : "w-2.5 h-2 sm:w-3.5 sm:h-3"
          )}
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            transform: `translate(-50%, -50%) rotate(${p.rot}deg)`,
            background: `radial-gradient(circle at 32% 28%, ${p.palette.hi} 0%, ${p.palette.mid} 45%, ${p.palette.lo} 100%)`,
            boxShadow:
              "inset 0 1px 1.5px rgba(255,255,255,0.65), 0 1.5px 2.5px rgba(0,0,0,0.65)",
          }}
        />
      ))}
    </div>
  );
}

interface StoreBowlProps {
  pitIndex: number;
  count: number;
  ownerName: string;
  isActiveOwner: boolean;
  isPreviewEnd: boolean;
  isPreviewTouched: boolean;
  isLastEnd: boolean;
}

function StoreBowl({
  pitIndex,
  count,
  ownerName,
  isActiveOwner,
  isPreviewEnd,
  isPreviewTouched,
  isLastEnd,
}: StoreBowlProps) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-between w-14 sm:w-20 md:w-24 h-full min-h-[150px] sm:min-h-[210px] rounded-[999px] py-2.5 sm:py-3.5 transition-all duration-200",
        isPreviewEnd &&
          "ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.55)]",
        !isPreviewEnd &&
          isPreviewTouched &&
          "ring-1 ring-amber-200/55",
        !isPreviewEnd &&
          isLastEnd &&
          "ring-1 ring-amber-400/50"
      )}
      style={{
        background:
          "radial-gradient(ellipse 80% 90% at 50% 50%, #24140a 0%, #3a2112 68%, #4d2c18 100%)",
        boxShadow:
          "inset 0 8px 18px rgba(0,0,0,0.78), inset 0 -2px 6px rgba(255,214,153,0.12), 0 1px 1px rgba(255,220,170,0.16)",
      }}
      aria-label={`${ownerName}'s store: ${count} stones`}
    >
      <PebbleCluster count={count} pitIndex={pitIndex} isStore />

      <span className="relative z-10 text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-amber-200/75 px-1.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm max-w-[90%] truncate">
        {ownerName.split(" ")[0]}
      </span>

      <motion.span
        key={`store-${pitIndex}-${count}`}
        initial={{ scale: 1.2 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.18 }}
        className={cn(
          "relative z-10 px-2.5 py-0.5 rounded-full text-sm sm:text-lg font-mono font-extrabold shadow-md border",
          isActiveOwner
            ? "bg-amber-400/90 text-[#1c1106] border-amber-200"
            : "bg-black/70 text-amber-100 border-amber-300/25"
        )}
      >
        {count}
      </motion.span>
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
  isLocalMultiplayer = false,
}: GameBoardProps<MancalaView, MancalaAction>) {
  const [hoveredPit, setHoveredPit] = useState<number | null>(null);
  const [manualFlipOffset, setManualFlipOffset] = useState(false);
  const lastExtraTurnMoveRef = useRef<number>(-1);

  const isFinished = view.phase === "finished" || view.result !== null;
  const canPlay = canAct && !isSpectator && !isFinished;

  useEffect(() => {
    if (
      view.lastMove?.extraTurn &&
      view.moveCount !== lastExtraTurnMoveRef.current
    ) {
      lastExtraTurnMoveRef.current = view.moveCount;
      playSound("tile", settings.soundEnabled);
    }
  }, [view.lastMove?.extraTurn, view.moveCount, settings.soundEnabled]);

  const legalActionByPit = useMemo(() => {
    const map = new Map<number, MancalaAction>();
    for (const action of legalActions) {
      if (action.type === "sow") {
        map.set(action.pit, action);
      }
    }
    return map;
  }, [legalActions]);

  const p0 = view.players[0];
  const p1 = view.players[1];

  const baseFlipped = useMemo(() => {
    if (!p0 || !p1) return false;
    if (isLocalMultiplayer) {
      return view.currentSeat === 1;
    }
    if (isSpectator) return false;
    const effective = viewerId ?? view.viewerId;
    return effective === p1.id;
  }, [p0, p1, isLocalMultiplayer, view.currentSeat, isSpectator, viewerId, view.viewerId]);

  const isFlipped = manualFlipOffset ? !baseFlipped : baseFlipped;

  // Preserve counter-clockwise sowing visually:
  // Bottom row sows left-to-right into right store; top row sows right-to-left into left store.
  const bottomSeat: 0 | 1 = isFlipped ? 1 : 0;
  const topSeat: 0 | 1 = isFlipped ? 0 : 1;
  const bottomPits = isFlipped ? [7, 8, 9, 10, 11, 12] : [0, 1, 2, 3, 4, 5];
  const topPits = isFlipped ? [5, 4, 3, 2, 1, 0] : [12, 11, 10, 9, 8, 7];
  const leftStoreIdx = isFlipped ? STORE_0 : STORE_1;
  const rightStoreIdx = isFlipped ? STORE_1 : STORE_0;

  const preview = useMemo(() => {
    if (!canPlay || !settings.showHints || hoveredPit === null) return null;
    if (!legalActionByPit.has(hoveredPit)) return null;
    return simulateSow(view.pits, view.currentSeat, hoveredPit);
  }, [canPlay, settings.showHints, hoveredPit, legalActionByPit, view.pits, view.currentSeat]);

  const previewTouchedSet = useMemo(() => {
    if (!preview) return new Set<number>();
    return new Set(preview.touchedPits);
  }, [preview]);

  const handleSow = useCallback(
    (pit: number) => {
      if (!canPlay) return;
      const action = legalActionByPit.get(pit);
      if (!action) return;
      setHoveredPit(null);
      onAction(action);
    },
    [canPlay, legalActionByPit, onAction]
  );

  if (!p0 || !p1) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players…
      </div>
    );
  }

  const topPlayer = view.players[topSeat];
  const bottomPlayer = view.players[bottomSeat];
  const winnerIds = new Set(view.result?.winners ?? []);

  const badgeFor = (seat: 0 | 1): string | undefined => {
    const player = view.players[seat];
    if (isFinished) {
      if (view.result?.isDraw) return "Draw";
      if (winnerIds.has(player.id)) return "Winner";
      return undefined;
    }
    return view.currentSeat === seat ? "Turn" : undefined;
  };

  const renderPit = (pitIdx: number, rowPos: "top" | "bottom") => {
    const count = view.pits[pitIdx] ?? 0;
    const isLegal = canPlay && legalActionByPit.has(pitIdx);
    const isHovered = isLegal && hoveredPit === pitIdx;
    const isPreviewEnd = preview?.endPit === pitIdx;
    const isPreviewCapture = preview?.capturedFrom === pitIdx;
    const isPreviewTouched = previewTouchedSet.has(pitIdx);
    const isLastSource = view.lastMove?.pit === pitIdx;
    const isLastEnd = view.lastMove?.endPit === pitIdx;

    const countBadge = (
      <span
        className={cn(
          "text-[11px] sm:text-xs font-mono font-bold tabular-nums px-1.5 py-0.5 rounded-full transition-colors",
          isHovered || isPreviewEnd
            ? "bg-amber-400 text-[#1b1106]"
            : isLegal
              ? "text-amber-100 bg-black/45 border border-amber-300/25"
              : "text-amber-200/60"
        )}
      >
        {count}
      </span>
    );

    return (
      <div
        key={pitIdx}
        className="flex flex-col items-center justify-center gap-1 sm:gap-1.5 min-w-0"
      >
        {rowPos === "top" && countBadge}

        <button
          type="button"
          disabled={!isLegal}
          aria-label={`Pit ${pitIdx}, ${count} ${count === 1 ? "stone" : "stones"}${isLegal ? ", click to sow" : ""}`}
          onMouseEnter={() => setHoveredPit(isLegal ? pitIdx : null)}
          onMouseLeave={() =>
            setHoveredPit((prev) => (prev === pitIdx ? null : prev))
          }
          onFocus={() => setHoveredPit(isLegal ? pitIdx : null)}
          onBlur={() =>
            setHoveredPit((prev) => (prev === pitIdx ? null : prev))
          }
          onClick={() => handleSow(pitIdx)}
          className={cn(
            "relative w-full aspect-square max-w-[82px] rounded-full transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300",
            isLegal ? "cursor-pointer" : "cursor-default",
            isHovered &&
              "scale-[1.06] ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.5)]",
            !isHovered &&
              isPreviewEnd &&
              "ring-2 ring-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.45)]",
            isPreviewCapture &&
              "ring-2 ring-rose-400 shadow-[0_0_18px_rgba(251,113,133,0.6)]",
            !isHovered &&
              !isPreviewEnd &&
              !isPreviewCapture &&
              isPreviewTouched &&
              "ring-1 ring-amber-200/55",
            !isHovered &&
              !preview &&
              isLastEnd &&
              "ring-1 ring-amber-400/55",
            !isHovered &&
              !preview &&
              isLastSource &&
              "ring-1 ring-white/25",
            !isHovered &&
              !preview &&
              isLegal &&
              settings.showHints &&
              "hover:ring-2 hover:ring-amber-300/75"
          )}
          style={{
            background:
              "radial-gradient(ellipse 80% 78% at 50% 48%, #211208 0%, #392011 66%, #4e2d18 100%)",
            boxShadow:
              "inset 0 6px 14px rgba(0,0,0,0.8), inset 0 -2px 4px rgba(255,214,153,0.12), 0 1px 1px rgba(255,220,170,0.14)",
          }}
        >
          <PebbleCluster count={count} pitIndex={pitIdx} />

          {/* Capture preview pill */}
          {isPreviewCapture && preview && preview.captured > 0 && (
            <span className="absolute -top-1.5 -right-1.5 z-20 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-mono font-extrabold shadow">
              +{preview.captured}
            </span>
          )}
        </button>

        {rowPos === "bottom" && countBadge}
      </div>
    );
  };

  const bannerText = preview?.extraTurn
    ? "Landing in your store — Free turn!"
    : preview && preview.captured > 0
      ? `Capture! +${preview.captured} stones`
      : view.lastMove?.extraTurn && !isFinished
        ? `${view.players[view.lastMove.seat].name} earned a free turn!`
        : view.lastMove && view.lastMove.captured > 0 && !isFinished
          ? `${view.players[view.lastMove.seat].name} captured ${view.lastMove.captured} stones!`
          : null;

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-6 sm:py-4 select-none">
      {/* Warm teak parlor spotlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 78% 62% at 50% 50%, rgba(168, 102, 42, 0.2) 0%, rgba(44, 24, 10, 0.24) 55%, rgba(12, 7, 3, 0.64) 100%)",
        }}
      />

      {/* ─── TOP PLAYER SEAT ─── */}
      <div className="relative z-10 w-full max-w-4xl flex items-center justify-between gap-2">
        <TableSeat
          player={topPlayer}
          isActive={!isFinished && view.currentSeat === topSeat}
          subtitle={`Store: ${view.pits[leftStoreIdx]} · ← sows left`}
          badge={badgeFor(topSeat)}
          compact
        />

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setManualFlipOffset((v) => !v)}
          className="text-amber-200/80 hover:text-amber-100 gap-1.5 text-xs"
          title="Flip board perspective"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Flip</span>
        </Button>
      </div>

      {/* ─── CENTER: Carved Walnut / Teak Kalah Board ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center py-2">
        <div className="h-7 mb-1 flex items-center justify-center">
          <AnimatePresence mode="wait">
            {bannerText && (
              <motion.div
                key={bannerText}
                initial={{ opacity: 0, y: -4, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: 0.16 }}
                className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-100 text-xs font-semibold backdrop-blur-md shadow"
              >
                <Sparkles className="w-3 h-3 text-amber-300" />
                {bannerText}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div
          className="relative w-full max-w-[780px] rounded-[40px] sm:rounded-[56px] p-3 sm:p-5 md:p-6"
          style={{
            background:
              "linear-gradient(155deg, #8b562e 0%, #6b3f1f 28%, #522e15 68%, #3c200d 100%)",
            boxShadow:
              "0 28px 60px rgba(0,0,0,0.68), 0 8px 20px rgba(0,0,0,0.45), inset 0 2px 2px rgba(255,222,173,0.34), inset 0 -4px 8px rgba(18,8,2,0.75)",
            border: "1px solid rgba(226, 174, 108, 0.34)",
          }}
        >
          {/* Decorative wood grain sheen & inset trim */}
          <div
            className="pointer-events-none absolute inset-[6px] sm:inset-[10px] rounded-[34px] sm:rounded-[48px] border border-amber-200/15"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 2px, transparent 2px, transparent 14px)",
            }}
          />

          <div className="relative z-10 flex items-stretch gap-2.5 sm:gap-4 md:gap-5">
            {/* Left Store (Top player's store) */}
            <StoreBowl
              pitIndex={leftStoreIdx}
              count={view.pits[leftStoreIdx] ?? 0}
              ownerName={topPlayer.name}
              isActiveOwner={!isFinished && view.currentSeat === topSeat}
              isPreviewEnd={preview?.endPit === leftStoreIdx}
              isPreviewTouched={previewTouchedSet.has(leftStoreIdx)}
              isLastEnd={view.lastMove?.endPit === leftStoreIdx}
            />

            {/* 2×6 Recessed Pits */}
            <div className="flex-1 flex flex-col justify-between gap-3 sm:gap-5 py-1 min-w-0">
              {/* Top row */}
              <div className="grid grid-cols-6 gap-1.5 sm:gap-3">
                {topPits.map((idx) => renderPit(idx, "top"))}
              </div>

              {/* Subtle center brass divider */}
              <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-amber-200/20 to-transparent" />

              {/* Bottom row */}
              <div className="grid grid-cols-6 gap-1.5 sm:gap-3">
                {bottomPits.map((idx) => renderPit(idx, "bottom"))}
              </div>
            </div>

            {/* Right Store (Bottom player's store) */}
            <StoreBowl
              pitIndex={rightStoreIdx}
              count={view.pits[rightStoreIdx] ?? 0}
              ownerName={bottomPlayer.name}
              isActiveOwner={!isFinished && view.currentSeat === bottomSeat}
              isPreviewEnd={preview?.endPit === rightStoreIdx}
              isPreviewTouched={previewTouchedSet.has(rightStoreIdx)}
              isLastEnd={view.lastMove?.endPit === rightStoreIdx}
            />
          </div>
        </div>
      </div>

      {/* ─── BOTTOM PLAYER SEAT & STATUS ─── */}
      <div className="relative z-10 w-full max-w-4xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        <p className="text-[11px] sm:text-xs text-amber-100/80 font-medium order-2 sm:order-1">
          {view.statusText}
        </p>

        <TableSeat
          player={bottomPlayer}
          isActive={!isFinished && view.currentSeat === bottomSeat}
          subtitle={`Store: ${view.pits[rightStoreIdx]} · sows right →`}
          badge={badgeFor(bottomSeat)}
          compact
          className="order-1 sm:order-2 ml-auto"
        />
      </div>
    </div>
  );
}
