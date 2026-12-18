"use client";

import React, { useId, useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ArrowUpDown, Crown, Flame, Swords } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { coordToAlgebraic, isDarkSquare } from "./engine";
import type {
  BoardCoord,
  CheckerColor,
  CheckerPiece,
  CheckersAction,
  CheckersPlayerView,
  CheckersView,
} from "./types";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const INDICES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

function coordKey(r: number, c: number): string {
  return `${r},${c}`;
}

interface CrownSvgProps {
  className?: string;
}

function CrownSvg({ className }: CrownSvgProps) {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 32 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="16" y1="2" x2="16" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="45%" stopColor="#f5c451" />
          <stop offset="100%" stopColor="#b07616" />
        </linearGradient>
      </defs>
      <path
        d="M3.5 18.5L2 7.5L9.5 12L16 3.5L22.5 12L30 7.5L28.5 18.5H3.5Z"
        fill={`url(#${gradId})`}
        stroke="#734907"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <rect
        x="4"
        y="19"
        width="24"
        height="3"
        rx="1.2"
        fill={`url(#${gradId})`}
        stroke="#734907"
        strokeWidth="1"
      />
      <circle cx="16" cy="3.2" r="1.7" fill="#fff7cc" stroke="#85560a" strokeWidth="0.7" />
      <circle cx="2.2" cy="7.2" r="1.4" fill="#fde68a" stroke="#85560a" strokeWidth="0.7" />
      <circle cx="29.8" cy="7.2" r="1.4" fill="#fde68a" stroke="#85560a" strokeWidth="0.7" />
    </svg>
  );
}

interface CheckerDiscProps {
  piece: CheckerPiece;
  layoutId: string;
  isSelected: boolean;
  isForced: boolean;
  isMandatoryHint: boolean;
  isInteractive: boolean;
  glideDuration: number;
}

function CheckerDisc({
  piece,
  layoutId,
  isSelected,
  isForced,
  isMandatoryHint,
  isInteractive,
  glideDuration,
}: CheckerDiscProps) {
  const isRed = piece.color === "red";

  return (
    <motion.div
      key={piece.id}
      layoutId={layoutId}
      initial={{ opacity: 0.9, scale: 0.85 }}
      animate={{
        opacity: 1,
        scale: isSelected ? 1.07 : 1,
        y: isSelected ? -2 : 0,
      }}
      exit={{
        opacity: 0,
        scale: 0.42,
        rotate: isRed ? -22 : 22,
        transition: { duration: Math.max(0.14, glideDuration * 0.7), ease: "easeIn" },
      }}
      transition={{
        layout: {
          type: "spring",
          stiffness: Math.round(130 / Math.max(0.12, glideDuration)),
          damping: 30,
          mass: 0.75,
        },
        scale: { duration: 0.14 },
        y: { duration: 0.14 },
      }}
      className={cn(
        "relative w-[82%] h-[82%] rounded-full select-none pointer-events-none flex items-center justify-center",
        isInteractive && "will-change-transform"
      )}
      style={{
        background: isRed
          ? "radial-gradient(circle at 34% 28%, #d93f43 0%, #a31d24 48%, #671016 82%, #470a0f 100%)"
          : "radial-gradient(circle at 34% 28%, #474752 0%, #202027 48%, #0e0e12 82%, #050507 100%)",
        boxShadow: isRed
          ? piece.king
            ? "0 6px 10px rgba(0,0,0,0.6), 0 3px 0 #3d090d, 0 5px 0 #7a151b, inset 0 1.5px 2px rgba(255,196,196,0.42), inset 0 -2px 3px rgba(35,3,6,0.75)"
            : "0 4px 8px rgba(0,0,0,0.55), 0 2.5px 0 #3b080c, inset 0 1.5px 2px rgba(255,196,196,0.38), inset 0 -2px 3px rgba(35,3,6,0.72)"
          : piece.king
            ? "0 6px 10px rgba(0,0,0,0.68), 0 3px 0 #040406, 0 5px 0 #1f1f27, inset 0 1.5px 2px rgba(255,255,255,0.22), inset 0 -2px 3px rgba(0,0,0,0.88)"
            : "0 4px 8px rgba(0,0,0,0.62), 0 2.5px 0 #040406, inset 0 1.5px 2px rgba(255,255,255,0.18), inset 0 -2px 3px rgba(0,0,0,0.85)",
      }}
    >
      {/* Outer lathe ridge */}
      <span
        className="absolute inset-[9%] rounded-full"
        style={{
          border: isRed
            ? "1.5px solid rgba(56, 7, 11, 0.72)"
            : "1.5px solid rgba(0, 0, 0, 0.78)",
          boxShadow: isRed
            ? "inset 0 1px 1px rgba(255, 178, 178, 0.28), 0 1px 1px rgba(255, 160, 160, 0.16)"
            : "inset 0 1px 1px rgba(255, 255, 255, 0.14), 0 1px 1px rgba(255, 255, 255, 0.08)",
        }}
      />

      {/* Middle concentric lathe ridge */}
      <span
        className="absolute inset-[21%] rounded-full"
        style={{
          border: isRed
            ? "1px solid rgba(255, 170, 170, 0.22)"
            : "1px solid rgba(255, 255, 255, 0.11)",
          boxShadow: isRed
            ? "inset 0 1.5px 2px rgba(48, 5, 9, 0.7), 0 -0.5px 1px rgba(48, 5, 9, 0.5)"
            : "inset 0 1.5px 2px rgba(0, 0, 0, 0.85), 0 -0.5px 1px rgba(0, 0, 0, 0.6)",
        }}
      />

      {/* Inner recessed medallion */}
      <span
        className="absolute inset-[32%] rounded-full"
        style={{
          background: isRed
            ? "radial-gradient(circle at 60% 65%, #9d1c23 0%, #741218 70%, #520c11 100%)"
            : "radial-gradient(circle at 60% 65%, #23232b 0%, #141419 70%, #0a0a0d 100%)",
          boxShadow: isRed
            ? "inset 0 1.5px 2.5px rgba(36, 4, 7, 0.75), 0 0.5px 1px rgba(255, 185, 185, 0.22)"
            : "inset 0 1.5px 2.5px rgba(0, 0, 0, 0.9), 0 0.5px 1px rgba(255, 255, 255, 0.12)",
        }}
      />

      {/* Gold crown for Kings */}
      {piece.king && (
        <motion.div
          initial={{ scale: 0.4, opacity: 0, rotate: -14 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 460, damping: 22 }}
          className="relative z-10 w-[52%] h-[52%] flex items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
        >
          <CrownSvg className="w-full h-full" />
        </motion.div>
      )}

      {/* Selected ring */}
      {isSelected && !isForced && (
        <span className="absolute -inset-[5%] rounded-full ring-2 ring-[#f6cf6d] shadow-[0_0_12px_rgba(246,207,109,0.75)]" />
      )}

      {/* Mandatory capture hint ring */}
      {isMandatoryHint && !isSelected && !isForced && (
        <motion.span
          animate={{ opacity: [0.45, 0.95, 0.45], scale: [0.98, 1.05, 0.98] }}
          transition={{ duration: 1.45, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -inset-[6%] rounded-full ring-2 ring-amber-300/90 shadow-[0_0_10px_rgba(252,211,77,0.55)]"
        />
      )}

      {/* Forced multi-jump pulsing amber ring */}
      {isForced && (
        <motion.span
          animate={{ opacity: [0.55, 1, 0.55], scale: [0.97, 1.09, 0.97] }}
          transition={{ duration: 0.95, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -inset-[7%] rounded-full ring-[2.5px] ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.85)]"
        />
      )}
    </motion.div>
  );
}

interface ColorSwatchProps {
  color: CheckerColor;
}

function ColorSwatch({ color }: ColorSwatchProps) {
  const isRed = color === "red";
  return (
    <span
      title={isRed ? "Red" : "Black"}
      className="inline-block w-3.5 h-3.5 rounded-full shrink-0 border"
      style={{
        background: isRed
          ? "radial-gradient(circle at 32% 30%, #e0464a, #911820)"
          : "radial-gradient(circle at 32% 30%, #4b4b56, #0f0f13)",
        borderColor: isRed ? "rgba(255,180,180,0.4)" : "rgba(255,255,255,0.28)",
        boxShadow: "0 1px 2px rgba(0,0,0,0.6)",
      }}
    />
  );
}

interface SeatStatsRowProps {
  player: CheckersPlayerView;
}

function SeatStatsRow({ player }: SeatStatsRowProps) {
  return (
    <div className="flex items-center gap-2 ml-1 pl-2 border-l border-white/12 text-[11px] font-mono text-[#efe7d8] shrink-0">
      <div className="flex items-center gap-1" title="Remaining discs">
        <ColorSwatch color={player.color} />
        <span className="font-semibold">{player.remaining}</span>
      </div>
      <div
        className="flex items-center gap-0.5 text-amber-300"
        title="Kings on board"
      >
        <Crown className="w-3 h-3" />
        <span className="font-semibold">{player.kings}</span>
      </div>
      <div
        className="flex items-center gap-0.5 text-rose-300/90"
        title="Opponent discs captured"
      >
        <Swords className="w-3 h-3" />
        <span className="font-semibold">{player.captured}</span>
      </div>
    </div>
  );
}

export default function Board({
  view,
  canAct,
  legalActions,
  onAction,
  settings,
  isLocalMultiplayer = false,
}: GameBoardProps<CheckersView, CheckersAction>) {
  const boardInstanceId = useId();
  const [selectedSquare, setSelectedSquare] = useState<BoardCoord | null>(null);
  const [manualFlip, setManualFlip] = useState(false);

  const defaultFlipped = view.viewerColor === "black" && !isLocalMultiplayer;
  const isFlipped = defaultFlipped ? !manualFlip : manualFlip;

  const displayRows = isFlipped ? [...INDICES].reverse() : INDICES;
  const displayCols = isFlipped ? [...INDICES].reverse() : INDICES;

  const redPlayer = view.players[0];
  const blackPlayer = view.players[1];
  const bottomPlayer = isFlipped ? blackPlayer : redPlayer;
  const topPlayer = isFlipped ? redPlayer : blackPlayer;

  const glideDuration = animDuration(settings.animationSpeed, 0.28);

  const legalSourceKeys = useMemo(() => {
    const set = new Set<string>();
    if (!canAct || view.phase === "finished") return set;
    for (const action of legalActions) {
      set.add(coordKey(action.from[0], action.from[1]));
    }
    return set;
  }, [canAct, view.phase, legalActions]);

  const effectiveSelected = useMemo<BoardCoord | null>(() => {
    if (!canAct || view.phase === "finished") return null;
    if (view.forcedPiece) return view.forcedPiece;
    if (!selectedSquare) return null;
    const key = coordKey(selectedSquare[0], selectedSquare[1]);
    return legalSourceKeys.has(key) ? selectedSquare : null;
  }, [canAct, view.phase, view.forcedPiece, selectedSquare, legalSourceKeys]);

  const { destinationMap, jumpedSquareKeys } = useMemo(() => {
    const destMap = new Map<string, CheckersAction>();
    const jumped = new Set<string>();
    if (!effectiveSelected) {
      return { destinationMap: destMap, jumpedSquareKeys: jumped };
    }
    const [sr, sc] = effectiveSelected;
    for (const action of legalActions) {
      if (action.from[0] === sr && action.from[1] === sc) {
        destMap.set(coordKey(action.to[0], action.to[1]), action);
        if (Math.abs(action.to[0] - sr) === 2) {
          const midR = (sr + action.to[0]) / 2;
          const midC = (sc + action.to[1]) / 2;
          jumped.add(coordKey(midR, midC));
        }
      }
    }
    return { destinationMap: destMap, jumpedSquareKeys: jumped };
  }, [effectiveSelected, legalActions]);

  const mandatoryHintKeys = useMemo(() => {
    if (
      !canAct ||
      !settings.showHints ||
      !view.hasMandatoryCapture ||
      view.forcedPiece !== null ||
      view.phase === "finished"
    ) {
      return new Set<string>();
    }
    return legalSourceKeys;
  }, [
    canAct,
    settings.showHints,
    view.hasMandatoryCapture,
    view.forcedPiece,
    view.phase,
    legalSourceKeys,
  ]);

  const forcedKey = view.forcedPiece
    ? coordKey(view.forcedPiece[0], view.forcedPiece[1])
    : null;
  const selectedKey = effectiveSelected
    ? coordKey(effectiveSelected[0], effectiveSelected[1])
    : null;
  const lastFromKey = view.lastMove
    ? coordKey(view.lastMove.from[0], view.lastMove.from[1])
    : null;
  const lastToKey = view.lastMove
    ? coordKey(view.lastMove.to[0], view.lastMove.to[1])
    : null;

  function handleSquareClick(r: number, c: number) {
    if (!canAct || view.phase === "finished") return;

    const key = coordKey(r, c);
    const matchingAction = destinationMap.get(key);
    if (matchingAction) {
      setSelectedSquare(null);
      onAction(matchingAction);
      return;
    }

    if (view.forcedPiece !== null) {
      // Piece is locked to the multi-jump chain.
      return;
    }

    if (selectedKey === key) {
      setSelectedSquare(null);
      return;
    }

    if (legalSourceKeys.has(key)) {
      setSelectedSquare([r, c]);
      return;
    }

    setSelectedSquare(null);
  }

  const showDrawCounter =
    view.movesWithoutCaptureOrAdvance >= 40 && view.phase !== "finished";

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-2.5 sm:gap-3 px-2.5 py-2 sm:px-4 sm:py-3 min-h-0 select-none">
      {/* Top Seat (Opponent) */}
      <div className="w-full max-w-[min(92vw,calc(100vh-14.5rem),590px)] flex items-center justify-between gap-2">
        <TableSeat
          player={topPlayer}
          isActive={view.currentTurnId === topPlayer.id && view.phase !== "finished"}
          subtitle={topPlayer.color === "red" ? "Red · Moves 1st" : "Black"}
          compact
        >
          <SeatStatsRow player={topPlayer} />
        </TableSeat>

        <div className="flex items-center gap-1.5">
          {showDrawCounter && (
            <span
              title="Plies without capture or man advance before a draw"
              className="px-2 py-1 rounded-full bg-black/45 border border-white/12 text-[10px] font-mono text-stone-300"
            >
              {view.movesWithoutCaptureOrAdvance}/{view.drawPlyLimit} draw
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setManualFlip((v) => !v)}
            title="Flip board orientation"
            className="h-8 px-2.5 text-[11px] bg-black/45 border-white/15 hover:bg-black/65"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Flip</span>
          </Button>
        </div>
      </div>

      {/* Carved Mahogany Frame + 8x8 Board */}
      <div
        className="relative w-full max-w-[min(92vw,calc(100vh-14.5rem),590px)] aspect-square rounded-[20px] sm:rounded-[24px] p-[11px] sm:p-[16px]"
        style={{
          background:
            "linear-gradient(145deg, #522017 0%, #3a140d 35%, #270c07 72%, #1b0704 100%)",
          boxShadow:
            "0 24px 48px rgba(0,0,0,0.68), 0 8px 18px rgba(0,0,0,0.5), inset 0 2px 2px rgba(255,214,170,0.18), inset 0 -3px 6px rgba(0,0,0,0.75)",
          border: "1px solid rgba(164, 102, 66, 0.35)",
        }}
      >
        {/* Subtle wood grain sheen on frame */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[20px] sm:rounded-[24px] pointer-events-none opacity-25"
          style={{
            backgroundImage:
              "repeating-linear-gradient(12deg, rgba(255,205,160,0.06) 0px, rgba(255,205,160,0.06) 2px, transparent 2px, transparent 7px)",
          }}
        />

        {/* Brass inlay pinstripe */}
        <div
          className="relative w-full h-full rounded-[10px] sm:rounded-[12px] p-[2px]"
          style={{
            background:
              "linear-gradient(135deg, rgba(217,171,78,0.6) 0%, rgba(124,84,26,0.45) 50%, rgba(217,171,78,0.55) 100%)",
            boxShadow: "inset 0 2px 6px rgba(0,0,0,0.8)",
          }}
        >
          {/* Recessed 8x8 playing grid */}
          <LayoutGroup id={boardInstanceId}>
            <div
              role="grid"
              aria-label="Checkers board"
              className="relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-[8px] sm:rounded-[10px] overflow-hidden shadow-[inset_0_2px_10px_rgba(0,0,0,0.65)]"
            >
              {displayRows.map((r, rowVisIdx) =>
                displayCols.map((c, colVisIdx) => {
                  const dark = isDarkSquare(r, c);
                  const key = coordKey(r, c);
                  const piece = view.board[r][c];
                  const destAction = destinationMap.get(key);
                  const isDest = destAction !== undefined;
                  const isCaptureDest =
                    isDest && Math.abs(destAction.to[0] - destAction.from[0]) === 2;
                  const isJumped = jumpedSquareKeys.has(key);
                  const isSelected = selectedKey === key;
                  const isForced = forcedKey === key;
                  const isMandatoryHint = mandatoryHintKeys.has(key);
                  const isLastSquare = key === lastFromKey || key === lastToKey;
                  const isClickable =
                    canAct &&
                    view.phase !== "finished" &&
                    (isDest || (view.forcedPiece === null && legalSourceKeys.has(key)) || isSelected);

                  const alg = coordToAlgebraic([r, c]);
                  const pieceDesc = piece
                    ? `${piece.color === "red" ? "Red" : "Black"} ${piece.king ? "king" : "checker"}`
                    : "empty";
                  const ariaLabel = isCaptureDest
                    ? `${alg}, capture destination`
                    : isDest
                      ? `${alg}, legal destination`
                      : `${alg}, ${pieceDesc}`;

                  const showRankLabel = colVisIdx === 0;
                  const showFileLabel = rowVisIdx === 7;

                  return (
                    <button
                      key={key}
                      type="button"
                      role="gridcell"
                      aria-label={ariaLabel}
                      aria-disabled={!isClickable}
                      tabIndex={isClickable ? 0 : -1}
                      onClick={() => handleSquareClick(r, c)}
                      className={cn(
                        "relative w-full h-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300",
                        isClickable ? "cursor-pointer" : "cursor-default",
                        isSelected && "z-20",
                        isForced && "z-20",
                        !isSelected && !isForced && key === lastToKey && "z-10"
                      )}
                      style={{
                        backgroundColor: dark ? "#69271f" : "#ecd9c0",
                        backgroundImage: dark
                          ? "linear-gradient(155deg, rgba(255,195,165,0.06) 0%, rgba(0,0,0,0.14) 100%)"
                          : "linear-gradient(155deg, rgba(255,255,255,0.22) 0%, rgba(168,128,86,0.12) 100%)",
                      }}
                    >
                      {/* Last move highlight */}
                      {isLastSquare && dark && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute inset-0 pointer-events-none",
                            key === lastToKey
                              ? "bg-amber-400/22"
                              : "bg-amber-300/14"
                          )}
                        />
                      )}

                      {/* Selected square wash */}
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none bg-amber-300/24 ring-1 ring-inset ring-amber-300/60"
                        />
                      )}

                      {/* Jumped piece crimson target ring */}
                      {isJumped && (
                        <motion.span
                          aria-hidden="true"
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: [0.6, 1, 0.6], scale: [0.96, 1.03, 0.96] }}
                          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                          className="absolute inset-[8%] rounded-full ring-2 ring-rose-400 bg-rose-500/20 shadow-[0_0_12px_rgba(244,63,94,0.65)] pointer-events-none z-10"
                        />
                      )}

                      {/* Legal destination indicator */}
                      {isDest && !isCaptureDest && (
                        <span
                          aria-hidden="true"
                          className="w-[30%] h-[30%] rounded-full bg-amber-200/75 ring-2 ring-amber-100/60 shadow-[0_0_10px_rgba(253,230,138,0.55)] pointer-events-none transition-transform duration-150"
                        />
                      )}

                      {isCaptureDest && (
                        <motion.span
                          aria-hidden="true"
                          animate={{ scale: [0.92, 1.06, 0.92] }}
                          transition={{ duration: 1.0, repeat: Infinity, ease: "easeInOut" }}
                          className="w-[52%] h-[52%] rounded-full ring-[3px] ring-rose-400 bg-rose-500/28 shadow-[0_0_14px_rgba(244,63,94,0.75)] pointer-events-none"
                        />
                      )}

                      {/* Checker piece with shared layoutId glide & exit fade */}
                      <AnimatePresence initial={false}>
                        {piece && (
                          <CheckerDisc
                            key={piece.id}
                            piece={piece}
                            layoutId={piece.id}
                            isSelected={isSelected}
                            isForced={isForced}
                            isMandatoryHint={isMandatoryHint}
                            isInteractive={isClickable}
                            glideDuration={glideDuration}
                          />
                        )}
                      </AnimatePresence>

                      {/* Edge coordinate labels */}
                      {showRankLabel && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono font-semibold leading-none pointer-events-none opacity-65",
                            dark ? "text-[#f2dfc7]" : "text-[#63261d]"
                          )}
                        >
                          {8 - r}
                        </span>
                      )}
                      {showFileLabel && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute bottom-0.5 right-1 text-[8px] sm:text-[9px] font-mono font-semibold leading-none pointer-events-none opacity-65",
                            dark ? "text-[#f2dfc7]" : "text-[#63261d]"
                          )}
                        >
                          {FILES[c]}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </LayoutGroup>
        </div>
      </div>

      {/* Bottom Seat (Player) + Active Prompt Pill */}
      <div className="w-full max-w-[min(92vw,calc(100vh-14.5rem),590px)] flex items-center justify-between gap-2">
        <TableSeat
          player={bottomPlayer}
          isActive={view.currentTurnId === bottomPlayer.id && view.phase !== "finished"}
          subtitle={bottomPlayer.color === "red" ? "Red · Moves 1st" : "Black"}
          compact
        >
          <SeatStatsRow player={bottomPlayer} />
        </TableSeat>

        <div className="flex items-center justify-end gap-1.5 min-w-0">
          <AnimatePresence mode="wait">
            {canAct && view.forcedPiece !== null && view.phase === "multi_jump" && (
              <motion.span
                key="multi-jump"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/55 text-[11px] font-semibold text-amber-200 shadow-sm truncate"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                Continue jump!
              </motion.span>
            )}
            {canAct &&
              view.forcedPiece === null &&
              view.hasMandatoryCapture &&
              settings.showHints &&
              view.phase === "playing" && (
                <motion.span
                  key="capture-required"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-[11px] font-semibold text-rose-200 shadow-sm truncate"
                >
                  <Swords className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  Capture required
                </motion.span>
              )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
