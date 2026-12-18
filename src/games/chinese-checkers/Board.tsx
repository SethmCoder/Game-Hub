"use client";

import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { playSound } from "@/lib/game-engine/sound";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  getReachableTargets,
  STAR_COORDS,
  type ReachableTarget,
} from "./engine";
import {
  MARBLES_PER_PLAYER,
  type ChineseCheckersAction,
  type ChineseCheckersView,
  type CornerIndex,
} from "./types";

const HEX_SIZE = 20;
const HOLE_RADIUS = 10.5;
const MARBLE_RADIUS = 12.2;

interface JewelPalette {
  name: string;
  highlight: string;
  mid: string;
  deep: string;
  ring: string;
  tint: string;
  swatch: string;
}

const JEWELS: Record<CornerIndex, JewelPalette> = {
  0: {
    name: "Ruby",
    highlight: "#fda4af",
    mid: "#e11d48",
    deep: "#6b0823",
    ring: "#fb7185",
    tint: "rgba(225, 29, 72, 0.26)",
    swatch: "#e11d48",
  },
  1: {
    name: "Sapphire",
    highlight: "#93c5fd",
    mid: "#2563eb",
    deep: "#10286b",
    ring: "#60a5fa",
    tint: "rgba(37, 99, 235, 0.26)",
    swatch: "#2563eb",
  },
  2: {
    name: "Amber",
    highlight: "#fde68a",
    mid: "#d97706",
    deep: "#683204",
    ring: "#fbbf24",
    tint: "rgba(217, 119, 6, 0.26)",
    swatch: "#d97706",
  },
  3: {
    name: "Emerald",
    highlight: "#6ee7b7",
    mid: "#059669",
    deep: "#04402d",
    ring: "#34d399",
    tint: "rgba(5, 150, 105, 0.26)",
    swatch: "#059669",
  },
  4: {
    name: "Amethyst",
    highlight: "#c4b5fd",
    mid: "#7c3aed",
    deep: "#36136e",
    ring: "#a78bfa",
    tint: "rgba(124, 58, 237, 0.26)",
    swatch: "#7c3aed",
  },
  5: {
    name: "Ivory",
    highlight: "#ffffff",
    mid: "#e2e8f0",
    deep: "#64748b",
    ring: "#f8fafc",
    tint: "rgba(226, 232, 240, 0.22)",
    swatch: "#e2e8f0",
  },
};

function axialToPixel(q: number, r: number): { x: number; y: number } {
  return {
    x: Math.sqrt(3) * HEX_SIZE * (q + r / 2),
    y: 1.5 * HEX_SIZE * r,
  };
}

// 6 outer star tips & 6 inner hex vertices in clockwise order
const OUTER_TIPS_AXIAL: readonly [number, number][] = [
  [-4, 8], // 0: bottom
  [-8, 4], // 1: bottom-left
  [-4, -4], // 2: top-left
  [4, -8], // 3: top
  [8, -4], // 4: top-right
  [4, 4], // 5: bottom-right
];

const INNER_HEX_AXIAL: readonly [number, number][] = [
  [-4, 4], // between 0 and 1
  [-4, 0], // between 1 and 2
  [0, -4], // between 2 and 3
  [4, -4], // between 3 and 4
  [4, 0], // between 4 and 5
  [0, 4], // between 5 and 0
];

function scalePoint(pt: { x: number; y: number }, factor: number) {
  return { x: pt.x * factor, y: pt.y * factor };
}

function buildStarPolygonPoints(outerScale: number, innerScale: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const outer = scalePoint(
      axialToPixel(OUTER_TIPS_AXIAL[i][0], OUTER_TIPS_AXIAL[i][1]),
      outerScale
    );
    const inner = scalePoint(
      axialToPixel(INNER_HEX_AXIAL[i][0], INNER_HEX_AXIAL[i][1]),
      innerScale
    );
    pts.push(`${outer.x.toFixed(1)},${outer.y.toFixed(1)}`);
    pts.push(`${inner.x.toFixed(1)},${inner.y.toFixed(1)}`);
  }
  return pts.join(" ");
}

function buildCornerTrianglePoints(corner: CornerIndex): string {
  const prevInner = scalePoint(
    axialToPixel(
      INNER_HEX_AXIAL[(corner + 5) % 6][0],
      INNER_HEX_AXIAL[(corner + 5) % 6][1]
    ),
    1.04
  );
  const tip = scalePoint(
    axialToPixel(OUTER_TIPS_AXIAL[corner][0], OUTER_TIPS_AXIAL[corner][1]),
    1.1
  );
  const nextInner = scalePoint(
    axialToPixel(INNER_HEX_AXIAL[corner][0], INNER_HEX_AXIAL[corner][1]),
    1.04
  );
  return `${prevInner.x.toFixed(1)},${prevInner.y.toFixed(1)} ${tip.x.toFixed(
    1
  )},${tip.y.toFixed(1)} ${nextInner.x.toFixed(1)},${nextInner.y.toFixed(1)}`;
}

const OUTER_STAR_POINTS = buildStarPolygonPoints(1.18, 1.18);
const INNER_STAR_POINTS = buildStarPolygonPoints(1.11, 1.07);
const CENTER_HEX_POINTS = INNER_HEX_AXIAL.map(([q, r]) => {
  const p = scalePoint(axialToPixel(q, r), 1.05);
  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
}).join(" ");

const CORNER_TRIANGLES: readonly { corner: CornerIndex; points: string }[] = (
  [0, 1, 2, 3, 4, 5] as const
).map((corner) => ({
  corner,
  points: buildCornerTrianglePoints(corner),
}));

export default function ChineseCheckersBoard({
  view,
  viewerId,
  canAct,
  onAction,
  settings,
}: GameBoardProps<ChineseCheckersView, ChineseCheckersAction>) {
  const uid = useId().replace(/:/g, "");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredTargetKey, setHoveredTargetKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedKey(null);
    setHoveredTargetKey(null);
  }, [viewerId, view.turnNumber, view.phase]);

  const mySeat = useMemo(
    () => (viewerId ? view.players.find((p) => p.id === viewerId) ?? null : null),
    [view.players, viewerId]
  );

  // Map seatIndex -> home corner (used for marble jewel palette)
  const cornerBySeatIndex = useMemo(() => {
    const map = new Map<number, CornerIndex>();
    for (const p of view.players) {
      map.set(p.seatIndex, view.homeCorners[p.id]);
    }
    return map;
  }, [view.homeCorners, view.players]);

  const reachableTargets = useMemo<ReachableTarget[]>(() => {
    if (!canAct || !selectedKey || !mySeat) return [];
    if (view.board[selectedKey] !== mySeat.seatIndex) return [];
    return getReachableTargets(view.board, selectedKey);
  }, [canAct, mySeat, selectedKey, view.board]);

  const reachableMap = useMemo(() => {
    const map = new Map<string, ReachableTarget>();
    for (const t of reachableTargets) map.set(t.to, t);
    return map;
  }, [reachableTargets]);

  const pixelByKey = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const c of STAR_COORDS) {
      map.set(c.key, axialToPixel(c.q, c.r));
    }
    return map;
  }, []);

  const handleHoleClick = useCallback(
    (key: string) => {
      if (!canAct || !mySeat || view.phase !== "playing") return;
      const occupant = view.board[key];

      // Clicking one of our own marbles selects (or toggles) it
      if (occupant === mySeat.seatIndex) {
        if (selectedKey === key) {
          setSelectedKey(null);
        } else {
          setSelectedKey(key);
          playSound("tick", settings.soundEnabled);
        }
        setHoveredTargetKey(null);
        return;
      }

      // Clicking a legal destination executes the move
      if (selectedKey && reachableMap.has(key)) {
        onAction({ type: "move", from: selectedKey, to: key });
        setSelectedKey(null);
        setHoveredTargetKey(null);
      }
    },
    [canAct, mySeat, onAction, reachableMap, selectedKey, settings.soundEnabled, view.board, view.phase]
  );

  const previewPath = useMemo(() => {
    if (!hoveredTargetKey) return null;
    return reachableMap.get(hoveredTargetKey)?.path ?? null;
  }, [hoveredTargetKey, reachableMap]);

  const viewerGoalCorner = mySeat ? view.goalCorners[mySeat.id] : null;
  const viewerHomeCorner = mySeat ? view.homeCorners[mySeat.id] : null;
  const viewerPalette =
    viewerHomeCorner !== null ? JEWELS[viewerHomeCorner] : null;

  const toPolyline = useCallback(
    (path: readonly string[]) =>
      path
        .map((k) => {
          const p = pixelByKey.get(k);
          return p ? `${p.x.toFixed(1)},${p.y.toFixed(1)}` : "";
        })
        .filter(Boolean)
        .join(" "),
    [pixelByKey]
  );

  return (
    <div
      className="flex flex-1 min-h-0 w-full flex-col items-center justify-between gap-2 overflow-hidden px-3 py-3 sm:px-6 sm:py-4"
      style={{
        background:
          "radial-gradient(ellipse at 50% 45%, #4a1c24 0%, #2b1015 55%, #16080b 100%)",
      }}
    >
      {/* Top: Players & Status */}
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-center sm:justify-between gap-2">
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          {view.players.map((p) => {
            const corner = view.homeCorners[p.id];
            const palette = JEWELS[corner];
            const count = view.goalCounts[p.id] ?? 0;
            const isActive = view.currentPlayerIds.includes(p.id);
            return (
              <TableSeat
                key={p.id}
                player={p}
                isActive={isActive}
                subtitle={`${count}/${MARBLES_PER_PLAYER} home`}
                badge={p.id === viewerId ? "You" : undefined}
                compact
              >
                <span
                  className="ml-0.5 h-4 w-4 rounded-full shrink-0 ring-1 ring-white/40 shadow-md"
                  title={`${palette.name} marbles`}
                  style={{
                    background: `radial-gradient(circle at 32% 28%, ${palette.highlight}, ${palette.mid} 45%, ${palette.deep})`,
                  }}
                />
              </TableSeat>
            );
          })}
        </div>

        <div className="rounded-full border border-[#d4a843]/35 bg-[#1b0b0e]/90 px-4 py-1.5 text-xs sm:text-sm font-medium text-amber-100 shadow-lg">
          {view.statusText}
        </div>
      </div>

      {/* Center: Responsive 121-hole SVG Star Board */}
      <div className="relative flex flex-1 min-h-0 w-full items-center justify-center">
        <svg
          viewBox="-262 -298 524 596"
          className="h-full max-h-[620px] w-full max-w-[540px] drop-shadow-[0_24px_45px_rgba(0,0,0,0.7)] select-none"
          role="img"
          aria-label="Chinese Checkers 121-hole star board"
        >
          <defs>
            {/* Walnut wood gradient */}
            <radialGradient id={`${uid}-wood-outer`} cx="45%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#8d5524" />
              <stop offset="55%" stopColor="#5c3314" />
              <stop offset="100%" stopColor="#381c09" />
            </radialGradient>

            <radialGradient id={`${uid}-wood-inner`} cx="50%" cy="42%" r="65%">
              <stop offset="0%" stopColor="#c89252" />
              <stop offset="58%" stopColor="#9c6631" />
              <stop offset="100%" stopColor="#6e421b" />
            </radialGradient>

            {/* Recessed hole gradient */}
            <radialGradient id={`${uid}-hole`} cx="55%" cy="58%" r="60%">
              <stop offset="0%" stopColor="#3f230e" />
              <stop offset="65%" stopColor="#261306" />
              <stop offset="100%" stopColor="#140902" />
            </radialGradient>

            {/* Marble drop shadow */}
            <filter
              id={`${uid}-marble-shadow`}
              x="-30%"
              y="-30%"
              width="160%"
              height="160%"
            >
              <feDropShadow
                dx="0"
                dy="2.2"
                stdDeviation="1.8"
                floodColor="#000000"
                floodOpacity="0.65"
              />
            </filter>

            {/* 6 glossy 3D jewel marble gradients */}
            {([0, 1, 2, 3, 4, 5] as const).map((corner) => {
              const j = JEWELS[corner];
              return (
                <radialGradient
                  key={corner}
                  id={`${uid}-jewel-${corner}`}
                  cx="33%"
                  cy="28%"
                  r="70%"
                >
                  <stop offset="0%" stopColor={j.highlight} />
                  <stop offset="38%" stopColor={j.mid} />
                  <stop offset="85%" stopColor={j.deep} />
                  <stop offset="100%" stopColor="#0f0708" />
                </radialGradient>
              );
            })}
          </defs>

          {/* Outer wooden star frame */}
          <polygon
            points={OUTER_STAR_POINTS}
            fill={`url(#${uid}-wood-outer)`}
            stroke="#d4a843"
            strokeWidth="2.5"
            strokeOpacity="0.6"
            strokeLinejoin="round"
          />

          {/* Inner playing surface */}
          <polygon
            points={INNER_STAR_POINTS}
            fill={`url(#${uid}-wood-inner)`}
            stroke="#2e1607"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Tinted corner triangles */}
          {CORNER_TRIANGLES.map(({ corner, points }) => {
            const isViewerGoal = viewerGoalCorner === corner;
            const palette = JEWELS[corner];
            return (
              <g key={corner}>
                <polygon
                  points={points}
                  fill={palette.tint}
                  stroke={isViewerGoal && viewerPalette ? viewerPalette.ring : "#3b1e0a"}
                  strokeWidth={isViewerGoal ? "2.4" : "1.2"}
                  strokeOpacity={isViewerGoal ? "0.9" : "0.45"}
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* Subtle center hexagon border */}
          <polygon
            points={CENTER_HEX_POINTS}
            fill="rgba(45, 22, 8, 0.14)"
            stroke="#3b1e0a"
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />

          {/* Goal label near viewer's target corner */}
          {viewerGoalCorner !== null && viewerPalette && (() => {
            const tip = scalePoint(
              axialToPixel(
                OUTER_TIPS_AXIAL[viewerGoalCorner][0],
                OUTER_TIPS_AXIAL[viewerGoalCorner][1]
              ),
              1.19
            );
            return (
              <circle
                cx={tip.x}
                cy={tip.y}
                r={5.5}
                fill={viewerPalette.mid}
                stroke="#fde68a"
                strokeWidth="1.8"
              >
                <title>Your target tip ({JEWELS[viewerGoalCorner].name})</title>
              </circle>
            );
          })()}

          {/* Faint dotted path of the last move */}
          {view.lastMove && view.lastMove.path.length >= 2 && (
            <g className="pointer-events-none">
              <polyline
                points={toPolyline(view.lastMove.path)}
                fill="none"
                stroke="#fde68a"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="4 6"
                strokeOpacity="0.65"
              />
              {view.lastMove.path.slice(0, -1).map((k, idx) => {
                const p = pixelByKey.get(k);
                if (!p) return null;
                return (
                  <circle
                    key={`${k}-${idx}`}
                    cx={p.x}
                    cy={p.y}
                    r={idx === 0 ? 4.5 : 3}
                    fill="#fde68a"
                    fillOpacity="0.55"
                  />
                );
              })}
            </g>
          )}

          {/* Hover jump-path preview */}
          {previewPath && previewPath.length >= 2 && (
            <polyline
              points={toPolyline(previewPath)}
              fill="none"
              stroke="#fef08a"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="2 6"
              className="pointer-events-none"
            />
          )}

          {/* 121 holes & marbles */}
          {STAR_COORDS.map((coord) => {
            const pt = pixelByKey.get(coord.key)!;
            const occupant = view.board[coord.key];
            const isOccupied = occupant !== -1 && occupant !== undefined;
            const isMine = Boolean(mySeat && occupant === mySeat.seatIndex);
            const isSelected = selectedKey === coord.key;
            const isReachable = reachableMap.has(coord.key);
            const isLastTo = view.lastMove?.to === coord.key;
            const isClickable = canAct && (isMine || isReachable);
            const corner = isOccupied ? cornerBySeatIndex.get(occupant) : undefined;

            return (
              <g
                key={coord.key}
                transform={`translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`}
                onClick={() => isClickable && handleHoleClick(coord.key)}
                onMouseEnter={() =>
                  isReachable ? setHoveredTargetKey(coord.key) : undefined
                }
                onMouseLeave={() =>
                  hoveredTargetKey === coord.key ? setHoveredTargetKey(null) : undefined
                }
                className={cn(isClickable ? "cursor-pointer" : "cursor-default")}
              >
                {/* Invisible generous hit target */}
                <circle r={15.5} fill="transparent" />

                {/* Recessed wooden dimple */}
                <circle
                  r={HOLE_RADIUS}
                  fill={`url(#${uid}-hole)`}
                  stroke="rgba(255, 224, 178, 0.25)"
                  strokeWidth="0.9"
                />

                {/* Legal destination glowing ring */}
                {isReachable && !isOccupied && (
                  <>
                    <circle
                      r={HOLE_RADIUS + 1.5}
                      fill="rgba(253, 224, 71, 0.28)"
                      stroke="#fde047"
                      strokeWidth="2.4"
                    />
                    <circle r={4} fill="#fef9c3" />
                  </>
                )}

                {/* Glossy 3D marble */}
                {isOccupied && corner !== undefined && (
                  <g filter={`url(#${uid}-marble-shadow)`}>
                    {isSelected && (
                      <circle
                        r={MARBLE_RADIUS + 4}
                        fill="none"
                        stroke="#fde047"
                        strokeWidth="2.8"
                      />
                    )}
                    {isLastTo && !isSelected && (
                      <circle
                        r={MARBLE_RADIUS + 2.8}
                        fill="none"
                        stroke="#fef08a"
                        strokeWidth="1.6"
                        strokeOpacity="0.8"
                      />
                    )}
                    <circle
                      r={isSelected ? MARBLE_RADIUS + 0.8 : MARBLE_RADIUS}
                      fill={`url(#${uid}-jewel-${corner})`}
                      stroke={JEWELS[corner].ring}
                      strokeWidth="0.8"
                      strokeOpacity="0.7"
                    />
                    {/* Crisp specular highlight */}
                    <ellipse
                      cx={-4.2}
                      cy={-4.5}
                      rx={4.1}
                      ry={2.4}
                      transform="rotate(-32 -4.2 -4.5)"
                      fill="rgba(255,255,255,0.62)"
                      className="pointer-events-none"
                    />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Footer helper hint */}
      <div className="text-center text-[11px] sm:text-xs text-amber-200/70">
        {canAct && viewerPalette && viewerGoalCorner !== null
          ? selectedKey
            ? `${reachableTargets.length} reachable ${
                reachableTargets.length === 1 ? "hole" : "holes"
              } — click a glowing ring to move`
            : `Move all 10 ${viewerPalette.name} marbles into the opposite corner`
          : view.phase === "finished"
            ? "Match complete!"
            : mySeat
              ? "Waiting for opponent to move..."
              : "Spectating Chinese Checkers"}
      </div>
    </div>
  );
}
