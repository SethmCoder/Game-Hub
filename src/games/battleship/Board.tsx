"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Anchor,
  CheckCircle2,
  Crosshair,
  Radar,
  RotateCw,
  Shuffle,
  Trash2,
} from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { playSound } from "@/lib/game-engine/sound";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  formatCoord,
  generateRandomFleet,
  getShipCells,
  isInBounds,
} from "./engine";
import {
  BOARD_SIZE,
  FLEET_SPECS,
  ROW_LABELS,
  type BattleshipAction,
  type BattleshipView,
  type ShipPlacement,
  type ShipState,
  type ShotGrid,
} from "./types";

const COL_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String(i + 1));

function buildShipOverlayMap(ships: readonly (ShipPlacement | ShipState)[]) {
  const map = new Map<
    string,
    {
      ship: ShipPlacement | ShipState;
      index: number;
      isSunk: boolean;
    }
  >();
  for (const ship of ships) {
    const isSunk = "sunk" in ship ? ship.sunk : false;
    const cells = getShipCells(ship);
    cells.forEach(([r, c], idx) => {
      map.set(`${r},${c}`, { ship, index: idx, isSunk });
    });
  }
  return map;
}

function getShipSegmentStyle(
  horizontal: boolean,
  index: number,
  length: number,
  isSunk: boolean
): React.CSSProperties {
  const isFirst = index === 0;
  const isLast = index === length - 1;
  const rStart = isFirst ? "9999px" : "2px";
  const rEnd = isLast ? "9999px" : "2px";

  return {
    borderTopLeftRadius: horizontal ? rStart : isFirst ? "9999px" : "2px",
    borderBottomLeftRadius: horizontal ? rStart : isLast ? "9999px" : "2px",
    borderTopRightRadius: horizontal ? rEnd : isFirst ? "9999px" : "2px",
    borderBottomRightRadius: horizontal ? rEnd : isLast ? "9999px" : "2px",
    background: isSunk
      ? "linear-gradient(135deg, rgba(127,29,29,0.78) 0%, rgba(69,10,10,0.88) 100%)"
      : "linear-gradient(135deg, rgba(148,163,184,0.62) 0%, rgba(71,85,105,0.72) 100%)",
    borderColor: isSunk ? "rgba(248,113,113,0.55)" : "rgba(203,213,225,0.45)",
  };
}

interface RadarGridProps {
  title: string;
  subtitle?: string;
  shots?: ShotGrid;
  ships: readonly (ShipPlacement | ShipState)[];
  interactive?: boolean;
  compact?: boolean;
  lastShotCoord?: { row: number; col: number } | null;
  previewCells?: { cells: [number, number][]; valid: boolean } | null;
  onCellClick?: (row: number, col: number) => void;
  onCellHover?: (row: number, col: number) => void;
  onGridLeave?: () => void;
}

function RadarGrid({
  title,
  subtitle,
  shots,
  ships,
  interactive = false,
  compact = false,
  lastShotCoord,
  previewCells,
  onCellClick,
  onCellHover,
  onGridLeave,
}: RadarGridProps) {
  const shipMap = useMemo(() => buildShipOverlayMap(ships), [ships]);
  const previewSet = useMemo(() => {
    const s = new Set<string>();
    if (previewCells) {
      for (const [r, c] of previewCells.cells) s.add(`${r},${c}`);
    }
    return s;
  }, [previewCells]);

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border border-cyan-400/20 bg-[#07182b]/90 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-md",
        compact ? "p-2.5 sm:p-3" : "p-3 sm:p-4"
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {interactive ? (
            <Crosshair className="h-3.5 w-3.5 text-cyan-300" />
          ) : (
            <Anchor className="h-3.5 w-3.5 text-slate-300" />
          )}
          <span
            className={cn(
              "font-semibold tracking-wide text-cyan-50 uppercase",
              compact ? "text-[11px]" : "text-xs sm:text-sm"
            )}
          >
            {title}
          </span>
        </div>
        {subtitle && (
          <span className="text-[11px] font-medium text-cyan-200/70">
            {subtitle}
          </span>
        )}
      </div>

      {/* Column headers */}
      <div
        className="grid gap-[2px] mb-0.5 pl-4 sm:pl-5"
        style={{ gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))` }}
      >
        {COL_LABELS.map((label) => (
          <div
            key={label}
            className={cn(
              "text-center font-mono text-cyan-300/60 select-none",
              compact ? "text-[9px]" : "text-[10px] sm:text-[11px]"
            )}
          >
            {label}
          </div>
        ))}
      </div>

      <div className="flex gap-1" onMouseLeave={onGridLeave}>
        {/* Row headers */}
        <div
          className="grid gap-[2px] w-3.5 sm:w-4"
          style={{ gridTemplateRows: `repeat(${BOARD_SIZE}, minmax(0, 1fr))` }}
        >
          {ROW_LABELS.map((label) => (
            <div
              key={label}
              className={cn(
                "flex items-center justify-center font-mono text-cyan-300/60 select-none",
                compact ? "text-[9px]" : "text-[10px] sm:text-[11px]"
              )}
            >
              {label}
            </div>
          ))}
        </div>

        {/* 10x10 Board */}
        <div
          className="relative grid flex-1 aspect-square gap-[2px] rounded-lg bg-[#04101e] p-[3px] ring-1 ring-cyan-400/25 overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`,
            backgroundImage:
              "radial-gradient(circle at 50% 50%, rgba(34,211,238,0.09) 0%, rgba(6,19,34,0) 68%)",
          }}
        >
          {/* Decorative sonar rings */}
          <div className="pointer-events-none absolute inset-[18%] rounded-full border border-cyan-400/10" />
          <div className="pointer-events-none absolute inset-[36%] rounded-full border border-cyan-400/10" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-cyan-400/10" />
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-cyan-400/10" />

          {Array.from({ length: BOARD_SIZE }, (_, r) =>
            Array.from({ length: BOARD_SIZE }, (_, c) => {
              const key = `${r},${c}`;
              const shot = shots ? shots[r][c] : null;
              const overlay = shipMap.get(key);
              const isPreview = previewSet.has(key);
              const isLast =
                lastShotCoord?.row === r && lastShotCoord?.col === c;
              const canClick =
                Boolean(onCellClick) && (!shots || shot === null) && interactive;

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!canClick}
                  onClick={() => canClick && onCellClick?.(r, c)}
                  onMouseEnter={() => onCellHover?.(r, c)}
                  aria-label={`${title} ${formatCoord(r, c)}`}
                  className={cn(
                    "relative flex items-center justify-center rounded-[3px] border border-cyan-500/12 bg-[#0a223b]/75 transition-colors",
                    canClick &&
                      "cursor-crosshair hover:border-cyan-300/70 hover:bg-cyan-400/20",
                    !canClick && "cursor-default",
                    isPreview &&
                      previewCells?.valid &&
                      "bg-emerald-400/35 border-emerald-300/80",
                    isPreview &&
                      !previewCells?.valid &&
                      "bg-rose-500/35 border-rose-400/80",
                    isLast && "ring-2 ring-amber-300/90 z-10"
                  )}
                >
                  {/* Ship hull segment */}
                  {overlay && (
                    <span
                      className={cn(
                        "pointer-events-none absolute border shadow-inner",
                        overlay.ship.horizontal
                          ? "inset-y-[14%] inset-x-0"
                          : "inset-x-[14%] inset-y-0",
                        overlay.ship.horizontal && overlay.index === 0 && "left-[10%]",
                        overlay.ship.horizontal &&
                          overlay.index === overlay.ship.length - 1 &&
                          "right-[10%]",
                        !overlay.ship.horizontal && overlay.index === 0 && "top-[10%]",
                        !overlay.ship.horizontal &&
                          overlay.index === overlay.ship.length - 1 &&
                          "bottom-[10%]"
                      )}
                      style={getShipSegmentStyle(
                        overlay.ship.horizontal,
                        overlay.index,
                        overlay.ship.length,
                        overlay.isSunk
                      )}
                    />
                  )}

                  {/* Hit peg */}
                  {shot === "hit" && (
                    <motion.span
                      initial={isLast ? { scale: 1.8, opacity: 0 } : false}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.2 }}
                      className={cn(
                        "relative z-10 rounded-full bg-gradient-to-br from-rose-300 via-red-500 to-red-800 shadow-[0_0_10px_rgba(248,113,113,0.95)] ring-1 ring-rose-200/70",
                        compact ? "h-[56%] w-[56%]" : "h-[54%] w-[54%]"
                      )}
                    />
                  )}

                  {/* Miss splash */}
                  {shot === "miss" && (
                    <motion.span
                      initial={isLast ? { scale: 1.5, opacity: 0 } : false}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.18 }}
                      className={cn(
                        "relative z-10 rounded-full bg-slate-100/80 ring-2 ring-cyan-200/35 shadow-[0_0_6px_rgba(226,232,240,0.45)]",
                        compact ? "h-[36%] w-[36%]" : "h-[34%] w-[34%]"
                      )}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function FleetStatusStrip({
  label,
  sunkShips,
}: {
  label: string;
  sunkShips: readonly ShipState[];
}) {
  const sunkIds = new Set(sunkShips.filter((s) => s.sunk).map((s) => s.id));
  return (
    <div className="rounded-xl border border-cyan-400/15 bg-[#07182b]/75 px-3 py-2">
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200/65">
        {label}
      </div>
      <div className="flex flex-col gap-1">
        {FLEET_SPECS.map((spec) => {
          const isSunk = sunkIds.has(spec.id);
          return (
            <div
              key={spec.id}
              className={cn(
                "flex items-center justify-between gap-2 text-[11px]",
                isSunk ? "text-rose-300/70 line-through" : "text-slate-200"
              )}
            >
              <span>{spec.name}</span>
              <div className="flex gap-1">
                {Array.from({ length: spec.length }, (_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-2 w-2 rounded-full",
                      isSunk
                        ? "bg-rose-500/80 ring-1 ring-rose-300/40"
                        : "bg-slate-400/70"
                    )}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function BattleshipBoard({
  view,
  viewerId,
  canAct,
  onAction,
  settings,
}: GameBoardProps<BattleshipView, BattleshipAction>) {
  const [draft, setDraft] = useState<ShipPlacement[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<string>(FLEET_SPECS[0].id);
  const [horizontal, setHorizontal] = useState<boolean>(true);
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);
  const [randCounter, setRandCounter] = useState<number>(1);

  // Reset local placement draft when viewer changes (e.g. local pass-and-play) or new game starts
  useEffect(() => {
    setDraft([]);
    setSelectedShipId(FLEET_SPECS[0].id);
    setHorizontal(true);
    setHoverCell(null);
  }, [viewerId, view.phase]);

  const isMyReady = viewerId ? Boolean(view.ready[viewerId]) : false;
  const isPlacing = view.phase === "placement" && Boolean(viewerId) && !isMyReady;

  const toggleOrientation = useCallback(() => {
    setHorizontal((h) => !h);
    playSound("tick", settings.soundEnabled);
  }, [settings.soundEnabled]);

  useEffect(() => {
    if (!isPlacing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        toggleOrientation();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPlacing, toggleOrientation]);

  const occupiedByOthers = useMemo(() => {
    const s = new Set<string>();
    for (const ship of draft) {
      if (ship.id === selectedShipId) continue;
      for (const [r, c] of getShipCells(ship)) s.add(`${r},${c}`);
    }
    return s;
  }, [draft, selectedShipId]);

  const preview = useMemo(() => {
    if (!isPlacing || !hoverCell) return null;
    const spec = FLEET_SPECS.find((s) => s.id === selectedShipId);
    if (!spec) return null;
    const [r, c] = hoverCell;
    const cells = getShipCells({
      row: r,
      col: c,
      length: spec.length,
      horizontal,
    });
    const valid = cells.every(
      ([cr, cc]) => isInBounds(cr, cc) && !occupiedByOthers.has(`${cr},${cc}`)
    );
    return { cells, valid };
  }, [isPlacing, hoverCell, selectedShipId, horizontal, occupiedByOthers]);

  const handlePlaceClick = useCallback(
    (row: number, col: number) => {
      if (!isPlacing) return;
      const spec = FLEET_SPECS.find((s) => s.id === selectedShipId);
      if (!spec) return;
      const cells = getShipCells({ row, col, length: spec.length, horizontal });
      const valid = cells.every(
        ([cr, cc]) => isInBounds(cr, cc) && !occupiedByOthers.has(`${cr},${cc}`)
      );
      if (!valid) return;

      const placed: ShipPlacement = {
        id: spec.id,
        name: spec.name,
        length: spec.length,
        row,
        col,
        horizontal,
      };
      const nextDraft = [...draft.filter((s) => s.id !== spec.id), placed];
      setDraft(nextDraft);
      playSound("piece", settings.soundEnabled);

      const placedIds = new Set(nextDraft.map((s) => s.id));
      const nextUnplaced = FLEET_SPECS.find((s) => !placedIds.has(s.id));
      if (nextUnplaced) {
        setSelectedShipId(nextUnplaced.id);
      }
    },
    [draft, horizontal, isPlacing, occupiedByOthers, selectedShipId, settings.soundEnabled]
  );

  const handleRandomize = useCallback(() => {
    const fleet = generateRandomFleet(
      `draft:${viewerId ?? "p"}:${randCounter}:${Date.now()}`
    );
    setDraft(fleet);
    setRandCounter((n) => n + 1);
    playSound("tick", settings.soundEnabled);
  }, [randCounter, settings.soundEnabled, viewerId]);

  const handleClear = useCallback(() => {
    setDraft([]);
    setSelectedShipId(FLEET_SPECS[0].id);
    playSound("tick", settings.soundEnabled);
  }, [settings.soundEnabled]);

  const handleDeploy = useCallback(() => {
    if (!canAct) return;
    if (draft.length === FLEET_SPECS.length) {
      onAction({ type: "place_fleet", placements: draft });
    } else {
      onAction({ type: "auto_place" });
    }
  }, [canAct, draft, onAction]);

  const handleFire = useCallback(
    (row: number, col: number) => {
      if (!canAct || view.phase !== "playing") return;
      if (view.opponentShots[row][col] !== null) return;
      onAction({ type: "fire", row, col });
    },
    [canAct, onAction, view.opponentShots, view.phase]
  );

  const primaryPlayer =
    view.players.find((p) => p.id === (view.myPlayerId ?? view.players[0].id)) ??
    view.players[0];
  const opponentPlayer =
    view.players.find((p) => p.id === view.opponentPlayerId) ?? view.players[1];

  const isSpectator = !view.myPlayerId;
  const placedIds = useMemo(() => new Set(draft.map((s) => s.id)), [draft]);
  const allPlaced = draft.length === FLEET_SPECS.length;

  const targetLastShot =
    view.lastShot && view.lastShot.targetId === opponentPlayer?.id
      ? { row: view.lastShot.row, col: view.lastShot.col }
      : null;
  const ownLastShot =
    view.lastShot && view.lastShot.targetId === primaryPlayer?.id
      ? { row: view.lastShot.row, col: view.lastShot.col }
      : null;

  return (
    <div
      className="flex flex-1 min-h-0 w-full flex-col items-center justify-between gap-3 overflow-y-auto px-3 py-3 sm:px-6 sm:py-4"
      style={{
        background:
          "radial-gradient(ellipse at 50% 0%, #0d2b49 0%, #061526 55%, #030b14 100%)",
      }}
    >
      {/* Top seat & status bar */}
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-between gap-2">
        {primaryPlayer && (
          <TableSeat
            player={primaryPlayer}
            isActive={view.currentPlayerIds.includes(primaryPlayer.id)}
            subtitle={
              view.phase === "placement"
                ? view.ready[primaryPlayer.id]
                  ? "Fleet Ready"
                  : "Deploying..."
                : `${view.remainingShipCells[primaryPlayer.id] ?? 17} cells intact`
            }
            badge={isSpectator ? "Fleet A" : "You"}
            compact
          />
        )}

        <div className="flex items-center gap-2 rounded-full border border-cyan-400/25 bg-[#071a2f]/90 px-4 py-1.5 text-xs sm:text-sm font-medium text-cyan-100 shadow-lg">
          <Radar
            className={cn(
              "h-4 w-4 text-cyan-300",
              view.phase !== "finished" && "animate-spin"
            )}
            style={{ animationDuration: "6s" }}
          />
          <span>{view.statusText}</span>
        </div>

        {opponentPlayer && (
          <TableSeat
            player={opponentPlayer}
            isActive={view.currentPlayerIds.includes(opponentPlayer.id)}
            subtitle={
              view.phase === "placement"
                ? view.ready[opponentPlayer.id]
                  ? "Fleet Ready"
                  : "Deploying..."
                : `${view.remainingShipCells[opponentPlayer.id] ?? 17} cells intact`
            }
            badge={isSpectator ? "Fleet B" : "Enemy"}
            compact
          />
        )}
      </div>

      {/* Placement Phase */}
      {view.phase === "placement" && (
        <div className="flex w-full max-w-4xl flex-1 min-h-0 flex-col items-center justify-center gap-4 md:flex-row md:items-start">
          {isPlacing ? (
            <>
              <div className="w-full max-w-[380px] sm:max-w-[420px]">
                <RadarGrid
                  title="Position Your Fleet"
                  subtitle={`${draft.length}/${FLEET_SPECS.length} placed`}
                  ships={draft}
                  interactive
                  previewCells={preview}
                  onCellClick={handlePlaceClick}
                  onCellHover={(r, c) => setHoverCell([r, c])}
                  onGridLeave={() => setHoverCell(null)}
                />
              </div>

              <div className="flex w-full max-w-[380px] md:w-64 flex-col gap-3 rounded-2xl border border-cyan-400/20 bg-[#07182b]/90 p-4 shadow-xl">
                <div className="text-xs font-semibold uppercase tracking-wider text-cyan-200/80">
                  Select Vessel
                </div>

                <div className="flex flex-col gap-1.5">
                  {FLEET_SPECS.map((spec) => {
                    const isPlaced = placedIds.has(spec.id);
                    const isSelected = selectedShipId === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => {
                          setSelectedShipId(spec.id);
                          playSound("tick", settings.soundEnabled);
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition",
                          isSelected
                            ? "border-cyan-300 bg-cyan-400/15 text-white shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                            : isPlaced
                              ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100"
                              : "border-white/10 bg-white/5 text-slate-200 hover:border-white/25"
                        )}
                      >
                        <div className="flex items-center gap-1.5 font-medium">
                          {isPlaced && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                          <span>{spec.name}</span>
                        </div>
                        <div className="flex gap-1">
                          {Array.from({ length: spec.length }, (_, i) => (
                            <span
                              key={i}
                              className={cn(
                                "h-2.5 w-2.5 rounded-sm",
                                isPlaced ? "bg-emerald-400/80" : "bg-slate-400/80"
                              )}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={toggleOrientation}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-950/60 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-900/70 transition"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    {horizontal ? "Horizontal" : "Vertical"}
                  </button>
                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-950/60 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-900/70 transition"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Randomize
                  </button>
                </div>

                {draft.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Board
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canAct}
                  onClick={handleDeploy}
                  className={cn(
                    "mt-1 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-lg transition",
                    allPlaced
                      ? "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110"
                      : "bg-gradient-to-r from-cyan-600 to-blue-600 text-white hover:brightness-110",
                    !canAct && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {allPlaced ? "Deploy Fleet" : "Auto-Place & Deploy"}
                </button>
                <p className="text-center text-[10px] text-cyan-200/55">
                  Press <kbd className="rounded bg-white/10 px-1 py-0.5">R</kbd> to rotate ship
                </p>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4">
              {view.myFleet.length > 0 && (
                <div className="w-full max-w-[340px]">
                  <RadarGrid
                    title="Your Deployed Fleet"
                    subtitle="Locked in"
                    ships={view.myFleet}
                  />
                </div>
              )}
              <div className="rounded-xl border border-cyan-400/20 bg-[#07182b]/85 px-5 py-3 text-sm text-cyan-100">
                {isSpectator
                  ? "Commanders are positioning their fleets..."
                  : "Awaiting opponent deployment..."}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Playing & Finished Phases */}
      {view.phase !== "placement" && (
        <div className="flex w-full max-w-5xl flex-1 min-h-0 flex-col items-center justify-center gap-4 lg:flex-row lg:items-start">
          {/* Primary Target Waters */}
          <div className="w-full max-w-[440px] lg:max-w-[460px] flex-1">
            <RadarGrid
              title={
                isSpectator
                  ? `${opponentPlayer?.name ?? "Fleet B"}'s Waters`
                  : "Target Waters"
              }
              subtitle={
                view.phase === "playing" && canAct
                  ? "Select coordinates to fire"
                  : view.phase === "finished"
                    ? "Fleet revealed"
                    : "Stand by"
              }
              shots={view.opponentShots}
              ships={view.opponentSunkShips}
              interactive={view.phase === "playing" && canAct}
              lastShotCoord={targetLastShot}
              onCellClick={handleFire}
            />
          </div>

          {/* Side Column: Your Fleet + Enemy Fleet Status */}
          <div className="flex w-full max-w-[440px] lg:w-[290px] flex-col gap-3">
            <RadarGrid
              title={
                isSpectator
                  ? `${primaryPlayer?.name ?? "Fleet A"}'s Waters`
                  : "Your Fleet"
              }
              subtitle={`${
                view.sunkShipsByPlayer[primaryPlayer?.id ?? ""]?.length ?? 0
              }/5 sunk`}
              shots={view.myIncomingShots}
              ships={
                view.myFleet.length > 0
                  ? view.myFleet
                  : view.sunkShipsByPlayer[primaryPlayer?.id ?? ""] ?? []
              }
              compact
              lastShotCoord={ownLastShot}
            />

            <FleetStatusStrip
              label={
                isSpectator
                  ? `${opponentPlayer?.name ?? "Fleet B"} Ships`
                  : "Enemy Ships"
              }
              sunkShips={
                view.sunkShipsByPlayer[opponentPlayer?.id ?? ""] ?? []
              }
            />
          </div>
        </div>
      )}

      {/* Subtle footer legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-cyan-200/65">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(248,113,113,0.9)]" />
          Hit
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-200/80" />
          Miss
        </span>
        {view.lastShot && (
          <span className="text-amber-200/85 font-medium">
            Last shot: {formatCoord(view.lastShot.row, view.lastShot.col)} —{" "}
            {view.lastShot.sunkShipName
              ? `Sunk ${view.lastShot.sunkShipName}!`
              : view.lastShot.result === "hit"
                ? "Direct Hit!"
                : "Miss"}
          </span>
        )}
      </div>
    </div>
  );
}
