"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, Eye, Layers, Send, Sparkles, Trophy, X } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { tileLabel, windGlyph, windName, windShort } from "./handEval";
import type {
  MahjongAction,
  MahjongMeld,
  MahjongPlayerView,
  MahjongTile,
  MahjongView,
} from "./types";

const CHINESE_NUMS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const WIND_CHARS = ["", "東", "南", "西", "北"];
const WIND_CORNER = ["", "E", "S", "W", "N"];
const DRAGON_CORNER = ["", "R", "G", "W"];

type TileSize = "xs" | "sm" | "md" | "lg";

const DOT_NAVY = "#1e3a5f";
const DOT_GREEN = "#15803d";
const DOT_RED = "#b91c1c";

interface PipSpec {
  cx: number;
  cy: number;
  r: number;
  color: string;
}

function getDotPips(value: number): PipSpec[] {
  switch (value) {
    case 2:
      return [
        { cx: 50, cy: 40, r: 16, color: DOT_GREEN },
        { cx: 50, cy: 92, r: 16, color: DOT_NAVY },
      ];
    case 3:
      return [
        { cx: 30, cy: 33, r: 13.5, color: DOT_NAVY },
        { cx: 50, cy: 66, r: 13.5, color: DOT_RED },
        { cx: 70, cy: 99, r: 13.5, color: DOT_GREEN },
      ];
    case 4:
      return [
        { cx: 32, cy: 42, r: 14.5, color: DOT_NAVY },
        { cx: 68, cy: 42, r: 14.5, color: DOT_GREEN },
        { cx: 32, cy: 90, r: 14.5, color: DOT_GREEN },
        { cx: 68, cy: 90, r: 14.5, color: DOT_NAVY },
      ];
    case 5:
      return [
        { cx: 30, cy: 36, r: 13, color: DOT_NAVY },
        { cx: 70, cy: 36, r: 13, color: DOT_GREEN },
        { cx: 50, cy: 66, r: 13, color: DOT_RED },
        { cx: 30, cy: 96, r: 13, color: DOT_GREEN },
        { cx: 70, cy: 96, r: 13, color: DOT_NAVY },
      ];
    case 6:
      return [
        { cx: 32, cy: 32, r: 12.5, color: DOT_GREEN },
        { cx: 68, cy: 32, r: 12.5, color: DOT_GREEN },
        { cx: 32, cy: 70, r: 12.5, color: DOT_RED },
        { cx: 68, cy: 70, r: 12.5, color: DOT_RED },
        { cx: 32, cy: 100, r: 12.5, color: DOT_RED },
        { cx: 68, cy: 100, r: 12.5, color: DOT_RED },
      ];
    case 7:
      return [
        { cx: 26, cy: 28, r: 10.5, color: DOT_GREEN },
        { cx: 50, cy: 37, r: 10.5, color: DOT_GREEN },
        { cx: 74, cy: 46, r: 10.5, color: DOT_GREEN },
        { cx: 32, cy: 76, r: 11.5, color: DOT_RED },
        { cx: 68, cy: 76, r: 11.5, color: DOT_RED },
        { cx: 32, cy: 104, r: 11.5, color: DOT_RED },
        { cx: 68, cy: 104, r: 11.5, color: DOT_RED },
      ];
    case 8:
      return [
        { cx: 33, cy: 27, r: 10.5, color: DOT_NAVY },
        { cx: 67, cy: 27, r: 10.5, color: DOT_NAVY },
        { cx: 33, cy: 53, r: 10.5, color: DOT_NAVY },
        { cx: 67, cy: 53, r: 10.5, color: DOT_NAVY },
        { cx: 33, cy: 79, r: 10.5, color: DOT_NAVY },
        { cx: 67, cy: 79, r: 10.5, color: DOT_NAVY },
        { cx: 33, cy: 105, r: 10.5, color: DOT_NAVY },
        { cx: 67, cy: 105, r: 10.5, color: DOT_NAVY },
      ];
    case 9:
      return [
        { cx: 24, cy: 32, r: 10.5, color: DOT_GREEN },
        { cx: 50, cy: 32, r: 10.5, color: DOT_GREEN },
        { cx: 76, cy: 32, r: 10.5, color: DOT_GREEN },
        { cx: 24, cy: 66, r: 10.5, color: DOT_RED },
        { cx: 50, cy: 66, r: 10.5, color: DOT_RED },
        { cx: 76, cy: 66, r: 10.5, color: DOT_RED },
        { cx: 24, cy: 100, r: 10.5, color: DOT_NAVY },
        { cx: 50, cy: 100, r: 10.5, color: DOT_NAVY },
        { cx: 76, cy: 100, r: 10.5, color: DOT_NAVY },
      ];
    default:
      return [];
  }
}

interface StickSpec {
  x: number;
  y: number;
  h: number;
  color: string;
  rotate?: number;
}

function getBambooSticks(value: number): StickSpec[] {
  const G = "#15803d";
  const R = "#b91c1c";
  const N = "#1e3a5f";
  switch (value) {
    case 2:
      return [
        { x: 50, y: 24, h: 36, color: N },
        { x: 50, y: 72, h: 36, color: G },
      ];
    case 3:
      return [
        { x: 50, y: 24, h: 35, color: N },
        { x: 32, y: 72, h: 35, color: G },
        { x: 68, y: 72, h: 35, color: G },
      ];
    case 4:
      return [
        { x: 32, y: 24, h: 35, color: N },
        { x: 68, y: 24, h: 35, color: G },
        { x: 32, y: 72, h: 35, color: G },
        { x: 68, y: 72, h: 35, color: N },
      ];
    case 5:
      return [
        { x: 26, y: 24, h: 34, color: G },
        { x: 74, y: 24, h: 34, color: N },
        { x: 50, y: 49, h: 34, color: R },
        { x: 26, y: 74, h: 34, color: N },
        { x: 74, y: 74, h: 34, color: G },
      ];
    case 6:
      return [
        { x: 26, y: 24, h: 34, color: G },
        { x: 50, y: 24, h: 34, color: G },
        { x: 74, y: 24, h: 34, color: G },
        { x: 26, y: 72, h: 34, color: N },
        { x: 50, y: 72, h: 34, color: N },
        { x: 74, y: 72, h: 34, color: N },
      ];
    case 7:
      return [
        { x: 50, y: 18, h: 27, color: R },
        { x: 26, y: 52, h: 27, color: N },
        { x: 50, y: 52, h: 27, color: G },
        { x: 74, y: 52, h: 27, color: N },
        { x: 26, y: 86, h: 27, color: N },
        { x: 50, y: 86, h: 27, color: G },
        { x: 74, y: 86, h: 27, color: N },
      ];
    case 8:
      return [
        { x: 24, y: 22, h: 34, color: G },
        { x: 40, y: 24, h: 30, color: G, rotate: -26 },
        { x: 60, y: 24, h: 30, color: G, rotate: 26 },
        { x: 76, y: 22, h: 34, color: G },
        { x: 24, y: 74, h: 34, color: N },
        { x: 40, y: 76, h: 30, color: N, rotate: 26 },
        { x: 60, y: 76, h: 30, color: N, rotate: -26 },
        { x: 76, y: 74, h: 34, color: N },
      ];
    case 9:
      return [
        { x: 24, y: 19, h: 26, color: R },
        { x: 50, y: 19, h: 26, color: N },
        { x: 76, y: 19, h: 26, color: G },
        { x: 24, y: 53, h: 26, color: R },
        { x: 50, y: 53, h: 26, color: N },
        { x: 76, y: 53, h: 26, color: G },
        { x: 24, y: 87, h: 26, color: R },
        { x: 50, y: 87, h: 26, color: N },
        { x: 76, y: 87, h: 26, color: G },
      ];
    default:
      return [];
  }
}

function BambooStick({ x, y, h, color, rotate }: StickSpec) {
  const w = h > 30 ? 13 : 11;
  const cx = x;
  const cy = y + h / 2;
  const transform = rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined;
  return (
    <g transform={transform}>
      <rect
        x={x - w / 2}
        y={y}
        width={w}
        height={h}
        rx={w * 0.42}
        fill={color}
      />
      <line
        x1={x}
        y1={y + 4}
        x2={x}
        y2={y + h - 4}
        stroke="#fffdf7"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.85"
      />
      <line
        x1={x - w / 2 - 0.5}
        y1={y + h / 2}
        x2={x + w / 2 + 0.5}
        y2={y + h / 2}
        stroke="#f7f0df"
        strokeWidth="2.2"
      />
    </g>
  );
}

function TileArtwork({ tile }: { tile: MahjongTile }) {
  if (tile.suit === "dots") {
    if (tile.value === 1) {
      return (
        <svg viewBox="0 0 100 130" className="w-full h-full">
          <circle cx="50" cy="68" r="32" fill="#15803d" />
          <circle cx="50" cy="68" r="27" fill="none" stroke="#fffdf7" strokeWidth="2.2" strokeDasharray="4 4" />
          <circle cx="50" cy="68" r="21" fill="#1e3a5f" />
          <circle cx="50" cy="68" r="14" fill="#b91c1c" />
          <circle cx="50" cy="68" r="7" fill="#fffdf7" />
          <circle cx="50" cy="68" r="3.5" fill="#d97706" />
        </svg>
      );
    }
    const pips = getDotPips(tile.value);
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        {pips.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.cx} cy={p.cy} r={p.r} fill={p.color} />
            <circle
              cx={p.cx}
              cy={p.cy}
              r={p.r * 0.68}
              fill="none"
              stroke="#fffdf7"
              strokeWidth="1.9"
            />
            <circle cx={p.cx} cy={p.cy} r={p.r * 0.24} fill="#fffdf7" />
          </g>
        ))}
      </svg>
    );
  }

  if (tile.suit === "bamboo") {
    if (tile.value === 1) {
      // Stylized jade sparrow
      return (
        <svg viewBox="0 0 100 130" className="w-full h-full">
          <ellipse cx="52" cy="74" rx="22" ry="18" fill="#15803d" />
          <circle cx="42" cy="52" r="13" fill="#047857" />
          <polygon points="30,50 18,55 31,58" fill="#d97706" />
          <circle cx="39" cy="49" r="2.8" fill="#fffdf7" />
          <circle cx="38.5" cy="49" r="1.4" fill="#1c1917" />
          <path d="M56 70 Q76 58 82 76 Q70 84 56 80 Z" fill="#b91c1c" />
          <path d="M62 84 L82 104 L68 100 L56 88 Z" fill="#1e3a5f" />
          <path d="M40 70 Q52 62 62 72 Q52 80 40 76 Z" fill="#f4c761" opacity="0.85" />
          <line x1="46" y1="91" x2="42" y2="108" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
          <line x1="56" y1="91" x2="58" y2="108" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    }
    const sticks = getBambooSticks(tile.value);
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        {sticks.map((s, idx) => (
          <BambooStick key={idx} {...s} />
        ))}
      </svg>
    );
  }

  if (tile.suit === "characters") {
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        <text
          x="52"
          y="58"
          textAnchor="middle"
          fontSize="44"
          fontWeight="800"
          fill="#1c1917"
          fontFamily="Georgia, 'Songti SC', 'Noto Serif TC', serif"
        >
          {CHINESE_NUMS[tile.value] ?? tile.value}
        </text>
        <text
          x="52"
          y="107"
          textAnchor="middle"
          fontSize="42"
          fontWeight="800"
          fill="#b91c1c"
          fontFamily="Georgia, 'Songti SC', 'Noto Serif TC', serif"
        >
          萬
        </text>
      </svg>
    );
  }

  if (tile.suit === "wind") {
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        <text
          x="50"
          y="85"
          textAnchor="middle"
          fontSize="58"
          fontWeight="900"
          fill="#1c1917"
          fontFamily="Georgia, 'Songti SC', 'Noto Serif TC', serif"
        >
          {WIND_CHARS[tile.value] ?? "?"}
        </text>
      </svg>
    );
  }

  // Dragons
  if (tile.value === 1) {
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        <text
          x="50"
          y="86"
          textAnchor="middle"
          fontSize="60"
          fontWeight="900"
          fill="#b91c1c"
          fontFamily="Georgia, 'Songti SC', 'Noto Serif TC', serif"
        >
          中
        </text>
      </svg>
    );
  }
  if (tile.value === 2) {
    return (
      <svg viewBox="0 0 100 130" className="w-full h-full">
        <text
          x="50"
          y="86"
          textAnchor="middle"
          fontSize="56"
          fontWeight="900"
          fill="#047857"
          fontFamily="Georgia, 'Songti SC', 'Noto Serif TC', serif"
        >
          發
        </text>
      </svg>
    );
  }
  // White Dragon (framed blue border)
  return (
    <svg viewBox="0 0 100 130" className="w-full h-full">
      <rect
        x="18"
        y="24"
        width="64"
        height="86"
        rx="6"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="5.5"
      />
      <rect
        x="26"
        y="32"
        width="48"
        height="70"
        rx="3"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="2.4"
        strokeDasharray="6 4"
      />
    </svg>
  );
}

function getCornerBadge(tile: MahjongTile): { text: string; colorClass: string } {
  if (tile.suit === "wind") {
    return { text: WIND_CORNER[tile.value] ?? "", colorClass: "text-stone-700" };
  }
  if (tile.suit === "dragon") {
    const colorClass =
      tile.value === 1
        ? "text-red-700"
        : tile.value === 2
          ? "text-emerald-700"
          : "text-blue-700";
    return { text: DRAGON_CORNER[tile.value] ?? "", colorClass };
  }
  if (tile.suit === "dots") return { text: String(tile.value), colorClass: "text-sky-900" };
  if (tile.suit === "bamboo") return { text: String(tile.value), colorClass: "text-emerald-800" };
  return { text: String(tile.value), colorClass: "text-red-800" };
}

const SIZE_CLASSES: Record<TileSize, string> = {
  xs: "w-[22px] h-[31px] sm:w-[27px] sm:h-[38px] lg:w-[30px] lg:h-[42px] rounded-[3.5px] sm:rounded-[4px] border-b-[2px] border-r-[1.5px]",
  sm: "w-[26px] h-[37px] sm:w-[33px] sm:h-[46px] rounded-[4px] sm:rounded-[5px] border-b-[2.5px] border-r-[2px]",
  md: "w-[38px] h-[53px] sm:w-[46px] sm:h-[64px] rounded-[5px] sm:rounded-[6px] border-b-[3px] border-r-[2px]",
  lg: "w-[calc((100vw-34px)/15.2)] min-w-[21px] max-w-[46px] h-[calc(((100vw-34px)/15.2)*1.4)] min-h-[30px] max-h-[64px] sm:w-[44px] sm:h-[62px] sm:max-w-none sm:max-h-none md:w-[50px] md:h-[70px] lg:w-[54px] lg:h-[76px] rounded-[5px] sm:rounded-[7px] border-b-[3px] sm:border-b-[4px] border-r-[2px]",
};

function MahjongTileView({
  tile,
  size = "md",
  faceDown = false,
  selected = false,
  highlighted = false,
  interactive = false,
  dimmed = false,
  onClick,
  className,
}: {
  tile?: MahjongTile;
  size?: TileSize;
  faceDown?: boolean;
  selected?: boolean;
  highlighted?: boolean;
  interactive?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const isHidden = faceDown || !tile || tile.kind === "hidden";

  if (isHidden) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "relative shrink-0 select-none border border-[#e8dec8]/45 border-b-[#0a2f24] border-r-[#0d3b2d]",
          "bg-gradient-to-br from-[#238c6b] via-[#15644b] to-[#0b3e2e]",
          "shadow-[0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]",
          SIZE_CLASSES[size],
          className
        )}
      >
        <div className="absolute inset-[2px] rounded-[2px] border border-emerald-200/18" />
      </div>
    );
  }

  const corner = getCornerBadge(tile);
  const label = tileLabel(tile);

  const Tag = interactive ? "button" : "div";

  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={interactive ? onClick : undefined}
      title={label}
      aria-label={interactive ? `${selected ? "Discard " : "Select "}${label}` : label}
      aria-pressed={interactive ? selected : undefined}
      className={cn(
        "relative shrink-0 select-none overflow-hidden transition-transform duration-150",
        "bg-gradient-to-b from-[#fffef9] via-[#f8f1e1] to-[#e9dcc0]",
        "border-t border-l border-[#ffffff] border-b-[#135c45] border-r-[#1b6e53]",
        "shadow-[0_3px_6px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(120,96,60,0.14)]",
        SIZE_CLASSES[size],
        interactive &&
          "cursor-pointer hover:-translate-y-1.5 sm:hover:-translate-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f4c761]",
        selected &&
          "-translate-y-2.5 sm:-translate-y-3.5 ring-2 ring-[#f4c761] shadow-[0_10px_22px_rgba(244,199,97,0.45)] z-20",
        highlighted &&
          "ring-2 ring-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.75)]",
        dimmed && "opacity-75",
        className
      )}
    >
      {/* Subtle corner index for beginner readability */}
      <span
        className={cn(
          "absolute top-[0.5px] left-[2px] font-bold leading-none pointer-events-none select-none z-10",
          size === "xs" && "text-[6.5px] sm:text-[7.5px]",
          size === "sm" && "text-[7.5px] sm:text-[8.5px]",
          size === "md" && "text-[9px] sm:text-[10px]",
          size === "lg" && "text-[8px] sm:text-[10px] md:text-[11px]",
          corner.colorClass
        )}
      >
        {corner.text}
      </span>
      <div className="w-full h-full pt-[3px] px-[1px] pb-[1px]">
        <TileArtwork tile={tile} />
      </div>
      {highlighted && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-amber-300/15 animate-pulse"
        />
      )}
    </Tag>
  );
}

function OpponentTileBacks({
  count,
  orientation,
}: {
  count: number;
  orientation: "horizontal" | "vertical";
}) {
  const clamped = Math.max(0, Math.min(14, count));
  if (orientation === "vertical") {
    return (
      <div className="flex flex-col items-center -space-y-[3px]">
        {Array.from({ length: clamped }).map((_, i) => (
          <div
            key={i}
            className="w-[22px] h-[14px] lg:w-[26px] lg:h-[16px] rounded-[2.5px] border border-[#e8dec8]/45 border-r-[#0b382a] border-r-[2.5px] bg-gradient-to-r from-[#238c6b] via-[#15644b] to-[#0d4232] shadow-sm"
          />
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-center -space-x-[2px]">
      {Array.from({ length: clamped }).map((_, i) => (
        <div
          key={i}
          className="w-[15px] h-[22px] sm:w-[19px] sm:h-[28px] rounded-[2.5px] border border-[#e8dec8]/45 border-b-[#0b382a] border-b-[2.5px] bg-gradient-to-b from-[#238c6b] via-[#15644b] to-[#0d4232] shadow-sm"
        />
      ))}
    </div>
  );
}

function MeldStrip({
  melds,
  isOwner,
  size = "sm",
  compact = false,
}: {
  melds: readonly MahjongMeld[];
  isOwner: boolean;
  size?: TileSize;
  compact?: boolean;
}) {
  if (melds.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", compact && "gap-1")}>
      {melds.map((meld, mIdx) => (
        <div
          key={mIdx}
          className="flex flex-col items-center gap-0.5 rounded-lg bg-black/28 border border-[#e6c36a]/20 px-1 py-0.5"
        >
          <div className="flex items-center gap-[1px]">
            {meld.tiles.map((t, tIdx) => {
              const hideTile =
                t.kind === "hidden" ||
                (meld.concealed && isOwner && (tIdx === 0 || tIdx === meld.tiles.length - 1));
              return (
                <MahjongTileView
                  key={t.id}
                  tile={t}
                  faceDown={hideTile}
                  size={size}
                />
              );
            })}
          </div>
          {!compact && (
            <span className="text-[8.5px] uppercase tracking-wider font-semibold text-amber-200/75 leading-none">
              {meld.concealed ? `Closed ${meld.type}` : meld.type}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function DiscardRiver({
  discards,
  lastDiscardId,
  label,
  isActive,
  align = "left",
}: {
  discards: readonly MahjongTile[];
  lastDiscardId: string | null;
  label?: string;
  isActive?: boolean;
  align?: "left" | "center" | "right";
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 min-w-0",
        align === "center" && "items-center",
        align === "right" && "items-end"
      )}
    >
      {label && (
        <span
          className={cn(
            "text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full leading-none",
            isActive
              ? "bg-amber-300/20 text-amber-200 border border-amber-300/35"
              : "text-emerald-100/45"
          )}
        >
          {label}
        </span>
      )}
      <div
        className={cn(
          "flex flex-wrap gap-[2px] sm:gap-[3px] min-h-[34px] sm:min-h-[42px]",
          align === "center" && "justify-center max-w-[196px] sm:max-w-[230px]",
          align === "left" && "justify-start",
          align === "right" && "justify-end"
        )}
      >
        {discards.map((tile) => (
          <MahjongTileView
            key={tile.id}
            tile={tile}
            size="xs"
            highlighted={tile.id === lastDiscardId}
          />
        ))}
      </div>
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
}: GameBoardProps<MahjongView, MahjongAction>) {
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [showChowPicker, setShowChowPicker] = useState(false);
  const [showWinnerCard, setShowWinnerCard] = useState(true);

  const speed = animDuration(settings.animationSpeed, 0.22);

  // Rotate seats relative to viewer (or East if spectator)
  const { bottomId, rightId, topId, leftId } = useMemo(() => {
    const order = view.seatOrder;
    if (order.length < 4) {
      return {
        bottomId: order[0] ?? "",
        rightId: order[1] ?? "",
        topId: order[2] ?? "",
        leftId: order[3] ?? "",
      };
    }
    const vIdx = viewerId ? order.indexOf(viewerId) : 0;
    const base = vIdx >= 0 ? vIdx : 0;
    return {
      bottomId: order[base],
      rightId: order[(base + 1) % 4],
      topId: order[(base + 2) % 4],
      leftId: order[(base + 3) % 4],
    };
  }, [view.seatOrder, viewerId]);

  const seatById = useMemo(() => {
    const map = new Map<string, SeatConfig>();
    for (const p of view.players) map.set(p.id, p);
    return map;
  }, [view.players]);

  const tileById = useMemo(() => {
    const map = new Map<string, MahjongTile>();
    for (const t of view.myHand) map.set(t.id, t);
    return map;
  }, [view.myHand]);

  // Clear selection when turn/phase changes or tile disappears
  useEffect(() => {
    if (
      view.phase !== "discard" ||
      !canAct ||
      (selectedTileId && !tileById.has(selectedTileId))
    ) {
      setSelectedTileId(null);
    }
  }, [view.phase, canAct, selectedTileId, tileById]);

  // Reset chow picker when claim window changes
  useEffect(() => {
    setShowChowPicker(false);
  }, [view.phase, view.lastDiscard?.tile.id]);

  // Show winner overlay automatically when hand ends
  useEffect(() => {
    if (view.phase === "finished") {
      setShowWinnerCard(true);
    }
  }, [view.phase]);

  // Split viewer's hand into sorted main rack + drawn tile offset to the right
  const { mainHand, drawnTile } = useMemo(() => {
    if (!view.lastDrawnTileId) {
      return { mainHand: view.myHand, drawnTile: null as MahjongTile | null };
    }
    const found = view.myHand.find((t) => t.id === view.lastDrawnTileId) ?? null;
    if (!found) {
      return { mainHand: view.myHand, drawnTile: null as MahjongTile | null };
    }
    return {
      mainHand: view.myHand.filter((t) => t.id !== found.id),
      drawnTile: found,
    };
  }, [view.myHand, view.lastDrawnTileId]);

  // Categorize legal actions
  const selfHuAction = useMemo(
    () => legalActions.find((a) => a.type === "self_hu") ?? null,
    [legalActions]
  );
  const kongDiscardActions = useMemo(
    () =>
      legalActions.filter(
        (a): a is Extract<MahjongAction, { type: "concealed_kong" | "add_kong" }> =>
          a.type === "concealed_kong" || a.type === "add_kong"
      ),
    [legalActions]
  );
  const discardActionByTileId = useMemo(() => {
    const map = new Map<string, Extract<MahjongAction, { type: "discard" }>>();
    for (const a of legalActions) {
      if (a.type === "discard") map.set(a.tileId, a);
    }
    return map;
  }, [legalActions]);

  const claimHu = useMemo(
    () => legalActions.find((a) => a.type === "claim_hu") ?? null,
    [legalActions]
  );
  const claimKong = useMemo(
    () => legalActions.find((a) => a.type === "claim_kong") ?? null,
    [legalActions]
  );
  const claimPung = useMemo(
    () => legalActions.find((a) => a.type === "claim_pung") ?? null,
    [legalActions]
  );
  const claimChows = useMemo(
    () =>
      legalActions.filter(
        (a): a is Extract<MahjongAction, { type: "claim_chow" }> =>
          a.type === "claim_chow"
      ),
    [legalActions]
  );
  const claimPass = useMemo(
    () => legalActions.find((a) => a.type === "claim_pass") ?? null,
    [legalActions]
  );

  const canDiscardNow = view.phase === "discard" && canAct && !isSpectator;
  const showClaimBar =
    view.phase === "claim" &&
    canAct &&
    !isSpectator &&
    !view.viewerClaimSubmitted &&
    view.lastDiscard !== null;

  const selectedTile = selectedTileId ? tileById.get(selectedTileId) ?? null : null;

  const handleTileClick = (tile: MahjongTile) => {
    if (!canDiscardNow) return;
    if (selectedTileId === tile.id) {
      const act = discardActionByTileId.get(tile.id);
      if (act) {
        onAction(act);
        setSelectedTileId(null);
      }
      return;
    }
    setSelectedTileId(tile.id);
  };

  const handleDiscardSelected = () => {
    if (!selectedTileId) return;
    const act = discardActionByTileId.get(selectedTileId);
    if (act) {
      onAction(act);
      setSelectedTileId(null);
    }
  };

  const getPlayerView = (id: string): MahjongPlayerView | undefined =>
    view.playerViews[id];

  const topSeat = seatById.get(topId);
  const leftSeat = seatById.get(leftId);
  const rightSeat = seatById.get(rightId);
  const bottomSeat = seatById.get(bottomId);

  const topPv = getPlayerView(topId);
  const leftPv = getPlayerView(leftId);
  const rightPv = getPlayerView(rightId);
  const bottomPv = getPlayerView(bottomId);

  const lastDiscardId = view.lastDiscard?.tile.id ?? null;

  const showLastClaimBanner =
    view.lastClaim !== null &&
    view.phase !== "finished" &&
    view.turnNumber - view.lastClaim.turnNumber <= 1;

  const compassWindBadge = (id: string) => {
    const pv = getPlayerView(id);
    const wind = pv?.seatWind ?? 1;
    const isTurn = view.currentTurnId === id && view.phase !== "finished";
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-black transition-all border",
          isTurn
            ? "bg-[#f4c761] text-[#171208] border-[#fff3c4] shadow-[0_0_12px_rgba(244,199,97,0.7)] scale-110"
            : "bg-black/40 text-emerald-100/70 border-white/10"
        )}
        title={`${seatById.get(id)?.name ?? ""} (${windName(wind)})`}
      >
        {windGlyph(wind)}
      </span>
    );
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-1 sm:p-3 select-none">
      {/* Warm Teak & Brass Mahjong Table Rail */}
      <div
        className={cn(
          "relative w-full max-w-[1200px] flex-1 min-h-[600px] sm:min-h-[660px] rounded-[22px] sm:rounded-[34px] p-[6px] sm:p-[10px]",
          "bg-gradient-to-b from-[#724628] via-[#4c2c16] to-[#2a170b]",
          "shadow-[0_26px_70px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(255,226,176,0.34)]"
        )}
      >
        {/* Jade-Green Lacquer Tabletop */}
        <div
          className={cn(
            "relative w-full h-full rounded-[16px] sm:rounded-[24px] overflow-hidden flex flex-col justify-between",
            "felt-jade border border-[#e6c36a]/38 table-rail"
          )}
        >
          {/* Subtle woven texture */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 felt-grain opacity-75"
          />
          {/* Fine brass inlay pinstripe */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[6px] sm:inset-[10px] rounded-[12px] sm:rounded-[18px] border border-[#e6c36a]/16"
          />

          {/* ================= MOBILE COMPACT OPPONENT STRIP (< md) ================= */}
          <div className="relative z-10 flex md:hidden items-start justify-between gap-1 px-2 pt-2">
            {[
              { id: leftId, seat: leftSeat, pv: leftPv, pos: "L" },
              { id: topId, seat: topSeat, pv: topPv, pos: "T" },
              { id: rightId, seat: rightSeat, pv: rightPv, pos: "R" },
            ].map(({ id, seat, pv }) =>
              seat && pv ? (
                <div key={id} className="flex flex-col items-center gap-1 min-w-0 flex-1">
                  <TableSeat
                    player={seat}
                    compact
                    isActive={
                      view.currentPlayerIds.includes(id) && view.phase !== "finished"
                    }
                    isDealer={pv.isDealer}
                    badge={windShort(pv.seatWind)}
                    subtitle={`${pv.handCount}t`}
                    className="w-full justify-between"
                  />
                  {pv.melds.length > 0 && (
                    <MeldStrip melds={pv.melds} isOwner={false} size="xs" compact />
                  )}
                </div>
              ) : null
            )}
          </div>

          {/* ================= DESKTOP TOP SEAT (md+) ================= */}
          <div className="relative z-10 hidden md:flex items-center justify-center gap-3 px-6 pt-3">
            {topSeat && topPv && (
              <>
                <TableSeat
                  player={topSeat}
                  compact
                  isActive={
                    view.currentPlayerIds.includes(topId) && view.phase !== "finished"
                  }
                  isDealer={topPv.isDealer}
                  badge={`${windShort(topPv.seatWind)} · ${windGlyph(topPv.seatWind)}`}
                  subtitle={`${topPv.handCount} tiles · ${view.scores?.[topId] ?? 0} pts`}
                />
                <OpponentTileBacks count={topPv.handCount} orientation="horizontal" />
                <MeldStrip melds={topPv.melds} isOwner={false} size="xs" />
              </>
            )}
          </div>

          {/* ================= MIDDLE ROW: LEFT SEAT + CENTER RIVER + RIGHT SEAT ================= */}
          <div className="relative z-10 flex-1 min-h-0 flex items-center justify-between gap-2 lg:gap-4 px-2 md:px-4 py-1.5 sm:py-2">
            {/* Desktop Left Seat (Kamicha — Chow feeder) */}
            <div className="hidden md:flex flex-col items-center gap-2 shrink-0 w-[132px] lg:w-[152px]">
              {leftSeat && leftPv && (
                <>
                  <TableSeat
                    player={leftSeat}
                    compact
                    isActive={
                      view.currentPlayerIds.includes(leftId) &&
                      view.phase !== "finished"
                    }
                    isDealer={leftPv.isDealer}
                    badge={windShort(leftPv.seatWind)}
                    subtitle={`${leftPv.handCount}t · ${view.scores?.[leftId] ?? 0}p`}
                    className="w-full"
                  />
                  <div className="flex items-center gap-2">
                    <OpponentTileBacks count={leftPv.handCount} orientation="vertical" />
                    {leftPv.melds.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <MeldStrip melds={leftPv.melds} isOwner={false} size="xs" compact />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Center Recessed Tile River & Compass Hub */}
            <div className="relative flex-1 min-w-0 h-full max-h-[390px] sm:max-h-[430px] rounded-2xl bg-[#052119]/78 border border-[#e6c36a]/25 shadow-[inset_0_8px_28px_rgba(0,0,0,0.65)] p-2 sm:p-3 flex flex-col justify-center overflow-hidden">
              {/* Animated Recent Claim Banner */}
              <AnimatePresence>
                {showLastClaimBanner && view.lastClaim && (
                  <motion.div
                    key={`${view.lastClaim.turnNumber}-${view.lastClaim.type}-${view.lastClaim.playerId}`}
                    initial={{ opacity: 0, y: -12, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.92 }}
                    transition={{ duration: speed }}
                    className="absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full bg-gradient-to-r from-[#2d210b]/95 via-[#493410]/95 to-[#2d210b]/95 border border-[#f4c761]/70 px-3.5 py-1 shadow-[0_0_24px_rgba(244,199,97,0.35)]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#f4c761]" />
                    <span className="text-xs font-bold tracking-wide text-[#fef3c7] uppercase">
                      {view.lastClaim.playerName} · {view.lastClaim.type}!
                    </span>
                    {view.lastClaim.tiles.length > 0 && (
                      <div className="hidden sm:flex items-center gap-0.5 ml-1">
                        {view.lastClaim.tiles.map((t) => (
                          <MahjongTileView key={t.id} tile={t} size="xs" />
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Desktop 3x3 Compass + 4 Rivers */}
              <div className="hidden md:grid grid-cols-[1fr_auto_1fr] grid-rows-[1fr_auto_1fr] gap-2 lg:gap-3 h-full items-center">
                {/* Top River */}
                <div className="col-start-2 row-start-1 self-end flex justify-center">
                  <DiscardRiver
                    discards={topPv?.discards ?? []}
                    lastDiscardId={lastDiscardId}
                    align="center"
                  />
                </div>

                {/* Left River */}
                <div className="col-start-1 row-start-2 self-center justify-self-end max-w-[210px] lg:max-w-[250px]">
                  <DiscardRiver
                    discards={leftPv?.discards ?? []}
                    lastDiscardId={lastDiscardId}
                    align="right"
                  />
                </div>

                {/* Central Compass Hub */}
                <div className="col-start-2 row-start-2 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-[#0b3327]/95 to-[#062018]/95 border border-[#e6c36a]/38 px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)] min-w-[158px]">
                  <div className="grid grid-cols-3 grid-rows-3 items-center justify-items-center gap-1 mb-1.5">
                    <div className="col-start-2 row-start-1">{compassWindBadge(topId)}</div>
                    <div className="col-start-1 row-start-2">{compassWindBadge(leftId)}</div>
                    <div className="col-start-2 row-start-2 w-8 h-8 rounded-full bg-black/45 border border-[#e6c36a]/35 flex flex-col items-center justify-center">
                      <span className="text-[11px] font-mono font-bold text-[#f4c761] leading-none">
                        {view.wallCount}
                      </span>
                      <span className="text-[7px] uppercase tracking-wider text-emerald-100/60 leading-none mt-0.5">
                        wall
                      </span>
                    </div>
                    <div className="col-start-3 row-start-2">{compassWindBadge(rightId)}</div>
                    <div className="col-start-2 row-start-3">{compassWindBadge(bottomId)}</div>
                  </div>
                  <div className="text-[10px] font-semibold tracking-wider uppercase text-amber-200/85">
                    Prevalent: {windName(view.prevalentWind)}
                  </div>
                  <div className="text-[9.5px] font-mono text-emerald-100/60 mt-0.5">
                    Min {view.config.minFaan} Faan · T{view.turnNumber}
                  </div>
                </div>

                {/* Right River */}
                <div className="col-start-3 row-start-2 self-center justify-self-start max-w-[210px] lg:max-w-[250px]">
                  <DiscardRiver
                    discards={rightPv?.discards ?? []}
                    lastDiscardId={lastDiscardId}
                    align="left"
                  />
                </div>

                {/* Bottom River */}
                <div className="col-start-2 row-start-3 self-start flex justify-center">
                  <DiscardRiver
                    discards={bottomPv?.discards ?? []}
                    lastDiscardId={lastDiscardId}
                    align="center"
                  />
                </div>
              </div>

              {/* Mobile Compact Compass + 2x2 Rivers */}
              <div className="flex md:hidden flex-col gap-2 h-full overflow-y-auto">
                <div className="flex items-center justify-between rounded-xl bg-black/40 border border-[#e6c36a]/30 px-2.5 py-1.5 text-[10px] shrink-0">
                  <span className="font-mono font-bold text-[#f4c761]">
                    Wall: {view.wallCount}
                  </span>
                  <span className="text-amber-100/85 font-semibold uppercase tracking-wide">
                    {windName(view.prevalentWind)} Round
                  </span>
                  <span className="font-mono text-emerald-100/65">
                    Min {view.config.minFaan}F
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
                  {[
                    { id: leftId, seat: leftSeat, pv: leftPv },
                    { id: topId, seat: topSeat, pv: topPv },
                    { id: bottomId, seat: bottomSeat, pv: bottomPv },
                    { id: rightId, seat: rightSeat, pv: rightPv },
                  ].map(({ id, seat, pv }) => (
                    <div
                      key={id}
                      className="rounded-xl bg-black/22 border border-white/6 p-1.5"
                    >
                      <DiscardRiver
                        discards={pv?.discards ?? []}
                        lastDiscardId={lastDiscardId}
                        label={`${windShort(pv?.seatWind ?? 1)} · ${id === viewerId ? "You" : (seat?.name ?? "").slice(0, 8)}`}
                        isActive={view.currentTurnId === id && view.phase !== "finished"}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Waiting pill during claim window when viewer can't act */}
              {view.phase === "claim" && !showClaimBar && (
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 rounded-full bg-black/70 border border-amber-300/35 px-3 py-1 text-[11px] text-amber-100/90 backdrop-blur-md">
                  {view.viewerClaimSubmitted
                    ? "Choice locked — waiting for other players…"
                    : "Claim window — waiting for other players…"}
                </div>
              )}

              {/* Finished Show-Score Pill if user dismissed overlay */}
              {view.phase === "finished" && !showWinnerCard && (
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setShowWinnerCard(true)}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Show Result
                  </Button>
                </div>
              )}
            </div>

            {/* Desktop Right Seat (Shimocha) */}
            <div className="hidden md:flex flex-col items-center gap-2 shrink-0 w-[132px] lg:w-[152px]">
              {rightSeat && rightPv && (
                <>
                  <TableSeat
                    player={rightSeat}
                    compact
                    isActive={
                      view.currentPlayerIds.includes(rightId) &&
                      view.phase !== "finished"
                    }
                    isDealer={rightPv.isDealer}
                    badge={windShort(rightPv.seatWind)}
                    subtitle={`${rightPv.handCount}t · ${view.scores?.[rightId] ?? 0}p`}
                    className="w-full"
                  />
                  <div className="flex items-center gap-2">
                    {rightPv.melds.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <MeldStrip melds={rightPv.melds} isOwner={false} size="xs" compact />
                      </div>
                    )}
                    <OpponentTileBacks count={rightPv.handCount} orientation="vertical" />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ================= FLOATING CLAIM BAR ================= */}
          <AnimatePresence>
            {showClaimBar && view.lastDiscard && (
              <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.96 }}
                transition={{ duration: speed }}
                className="relative z-30 mx-auto mb-1.5 sm:mb-2 max-w-[96%] rounded-2xl bg-[#07261d]/95 border border-[#f4c761]/65 px-3 py-2 sm:px-4 sm:py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.65),0_0_24px_rgba(244,199,97,0.22)] backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
                  <div className="flex items-center gap-2">
                    <MahjongTileView tile={view.lastDiscard.tile} size="sm" highlighted />
                    <div className="leading-tight">
                      <div className="text-[10px] uppercase tracking-wider text-amber-200/75 font-semibold">
                        Claim Discard
                      </div>
                      <div className="text-xs font-bold text-[#f5f0e6]">
                        {tileLabel(view.lastDiscard.tile)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {claimHu && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => onAction(claimHu)}
                        className="font-bold shadow-[0_0_18px_rgba(244,199,97,0.6)] animate-pulse"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        Hu!
                      </Button>
                    )}
                    {claimKong && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onAction(claimKong)}
                        className="border-[#f4c761]/50 text-amber-100 hover:bg-amber-400/20"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Kong
                      </Button>
                    )}
                    {claimPung && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onAction(claimPung)}
                        className="border-emerald-300/45 text-emerald-100 hover:bg-emerald-400/20"
                      >
                        Pung
                      </Button>
                    )}
                    {claimChows.length === 1 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onAction(claimChows[0])}
                        className="border-sky-300/45 text-sky-100 hover:bg-sky-400/20"
                      >
                        Chow
                      </Button>
                    )}
                    {claimChows.length > 1 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setShowChowPicker((prev) => !prev)}
                        className={cn(
                          "border-sky-300/45 text-sky-100 hover:bg-sky-400/20",
                          showChowPicker && "bg-sky-400/25 ring-1 ring-sky-300"
                        )}
                      >
                        Chow ({claimChows.length})
                      </Button>
                    )}
                    {claimPass && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onAction(claimPass)}
                        className="text-stone-300 hover:text-white"
                      >
                        Pass
                      </Button>
                    )}
                  </div>
                </div>

                {/* Inline Chow variant selector */}
                <AnimatePresence>
                  {showChowPicker && claimChows.length > 1 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center justify-center gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-sky-200/80 font-semibold">
                          Pick sequence:
                        </span>
                        {claimChows.map((chow, idx) => {
                          const tA = tileById.get(chow.tileIds[0]);
                          const tB = tileById.get(chow.tileIds[1]);
                          const seqTiles = [tA, view.lastDiscard?.tile, tB]
                            .filter((t): t is MahjongTile => Boolean(t))
                            .sort((a, b) => a.value - b.value);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => onAction(chow)}
                              className="flex items-center gap-0.5 rounded-xl bg-black/45 hover:bg-sky-400/20 border border-sky-300/35 hover:border-sky-300 px-2 py-1 transition-colors cursor-pointer"
                            >
                              {seqTiles.map((t) => (
                                <MahjongTileView
                                  key={t.id}
                                  tile={t}
                                  size="xs"
                                  highlighted={t.id === view.lastDiscard?.tile.id}
                                />
                              ))}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ================= BOTTOM VIEWER AREA ================= */}
          <div className="relative z-10 px-2 sm:px-4 pb-2.5 sm:pb-3.5 pt-1 flex flex-col gap-1.5 sm:gap-2">
            {/* Viewer info + melds + discard actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {bottomSeat && bottomPv && (
                  <TableSeat
                    player={bottomSeat}
                    compact
                    isActive={
                      view.currentPlayerIds.includes(bottomId) &&
                      view.phase !== "finished"
                    }
                    isDealer={bottomPv.isDealer}
                    badge={`${windShort(bottomPv.seatWind)} · ${windGlyph(bottomPv.seatWind)}`}
                    subtitle={`${view.scores?.[bottomId] ?? 0} pts`}
                  />
                )}
                {bottomPv && (
                  <MeldStrip
                    melds={bottomPv.melds}
                    isOwner={viewerId === bottomId}
                    size="sm"
                  />
                )}
              </div>

              {/* Action buttons for viewer's discard turn */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
                {selectedTile && canDiscardNow && (
                  <span className="hidden sm:inline text-xs font-medium text-amber-100/85 mr-1">
                    {tileLabel(selectedTile)}
                  </span>
                )}
                {selfHuAction && canDiscardNow && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => onAction(selfHuAction)}
                    className="font-bold shadow-[0_0_20px_rgba(244,199,97,0.65)] animate-pulse"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Hu! (Self-Draw)
                  </Button>
                )}
                {kongDiscardActions.map((ka, idx) => (
                  <Button
                    key={idx}
                    size="sm"
                    variant="secondary"
                    onClick={() => onAction(ka)}
                    className="border-[#f4c761]/45 text-amber-100 hover:bg-amber-400/20"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    {ka.type === "concealed_kong" ? "Concealed Kong" : "Add Kong"}
                  </Button>
                ))}
                {canDiscardNow && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!selectedTileId}
                    onClick={handleDiscardSelected}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Discard
                  </Button>
                )}
              </div>
            </div>

            {/* Viewer's Upright Tile Rack */}
            <div className="flex items-end justify-center pt-2 sm:pt-3 pb-1 rounded-2xl bg-gradient-to-t from-black/48 via-black/22 to-transparent border-t border-[#e6c36a]/15 min-h-[54px] sm:min-h-[84px]">
              {view.myHand.length > 0 ? (
                <div className="flex items-end justify-center gap-[2px] sm:gap-[3px]">
                  {mainHand.map((tile) => (
                    <MahjongTileView
                      key={tile.id}
                      tile={tile}
                      size="lg"
                      interactive={canDiscardNow}
                      selected={selectedTileId === tile.id}
                      onClick={() => handleTileClick(tile)}
                    />
                  ))}
                  {drawnTile && (
                    <div className="ml-2 sm:ml-4 flex flex-col items-center">
                      <span className="text-[7px] sm:text-[8px] uppercase tracking-wider font-bold text-amber-300/80 leading-none mb-0.5">
                        New
                      </span>
                      <MahjongTileView
                        tile={drawnTile}
                        size="lg"
                        interactive={canDiscardNow}
                        selected={selectedTileId === drawnTile.id}
                        highlighted={canDiscardNow && selectedTileId !== drawnTile.id}
                        onClick={() => handleTileClick(drawnTile)}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <OpponentTileBacks
                  count={bottomPv?.handCount ?? 0}
                  orientation="horizontal"
                />
              )}
            </div>
          </div>

          {/* ================= FINISHED / WINNING BREAKDOWN OVERLAY ================= */}
          <AnimatePresence>
            {view.phase === "finished" && showWinnerCard && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-6"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: 10 }}
                  transition={{ duration: speed }}
                  className="relative w-full max-w-xl rounded-3xl bg-gradient-to-b from-[#0d3b2e] via-[#08261d] to-[#051a14] border border-[#f4c761]/55 p-4 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.8)] max-h-full overflow-y-auto"
                >
                  <button
                    type="button"
                    onClick={() => setShowWinnerCard(false)}
                    aria-label="Hide result overlay"
                    className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-[#f5f0e6] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  {view.winningSummary ? (
                    <div className="flex flex-col items-center text-center gap-3.5">
                      <div className="inline-flex items-center gap-2 rounded-full bg-[#f4c761]/18 border border-[#f4c761]/50 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-[#f4c761]">
                        <Crown className="w-3.5 h-3.5" />
                        {view.winningSummary.selfDraw ? "Self-Draw Hu!" : "Hu!"}
                      </div>

                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold text-[#f5f0e6]">
                          {seatById.get(view.winningSummary.winnerId)?.name ?? "Winner"}
                        </h3>
                        <p className="text-xs sm:text-sm text-emerald-100/75 mt-0.5">
                          {view.winningSummary.selfDraw
                            ? "Completed by drawing the winning tile"
                            : `Won off ${
                                view.winningSummary.fromPlayerId
                                  ? (seatById.get(view.winningSummary.fromPlayerId)
                                      ?.name ?? "discard")
                                  : "a discard"
                              }`}
                        </p>
                      </div>

                      {/* Winning Hand Display */}
                      <div className="w-full rounded-2xl bg-black/35 border border-white/10 p-3 flex flex-wrap items-center justify-center gap-2">
                        {view.winningSummary.melds.map((meld, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-[1.5px] rounded-lg bg-white/5 border border-[#e6c36a]/20 p-1"
                          >
                            {meld.tiles.map((t) => (
                              <MahjongTileView key={t.id} tile={t} size="sm" />
                            ))}
                          </div>
                        ))}
                        <div className="flex flex-wrap items-center justify-center gap-[2px]">
                          {view.winningSummary.concealed.map((t) => (
                            <MahjongTileView
                              key={t.id}
                              tile={t}
                              size="sm"
                              highlighted={
                                t.id === view.winningSummary?.winningTile?.id
                              }
                            />
                          ))}
                        </div>
                      </div>

                      {/* Faan Breakdown */}
                      <div className="w-full rounded-2xl bg-black/30 border border-[#e6c36a]/20 divide-y divide-white/8 text-left">
                        {view.winningSummary.breakdown.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between px-3.5 py-2 text-xs sm:text-sm"
                          >
                            <span className="text-[#f5f0e6] font-medium">
                              {item.name}
                            </span>
                            <span className="font-mono font-bold text-[#f4c761]">
                              {item.faan > 0 ? `+${item.faan} Faan` : "0 Faan"}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#f4c761]/10 text-sm sm:text-base font-bold">
                          <span className="text-[#fef3c7]">
                            Total: {view.winningSummary.totalFaan} Faan
                          </span>
                          <span className="font-mono text-[#f4c761]">
                            +{view.winningSummary.points} pts
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center text-center gap-3 py-4">
                      <div className="w-12 h-12 rounded-2xl bg-amber-300/15 border border-amber-300/35 flex items-center justify-center text-amber-200">
                        <Layers className="w-6 h-6" />
                      </div>
                      <h3 className="text-xl font-bold text-[#f5f0e6]">
                        Exhaustive Draw
                      </h3>
                      <p className="text-sm text-emerald-100/75 max-w-sm">
                        The wall ran out of tiles with no winner. No points awarded this
                        hand.
                      </p>
                    </div>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
