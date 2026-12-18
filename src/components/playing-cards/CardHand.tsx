"use client";

import React from "react";
import { AnimatePresence } from "framer-motion";
import type { Card } from "@/lib/game-engine/cards";
import { PlayingCard, type CardBackVariant, type CardSize } from "./PlayingCard";
import { cn } from "@/lib/utils";

interface CardHandProps {
  cards: readonly Card[];
  selectedIds?: readonly string[];
  playableIds?: readonly string[];
  size?: CardSize;
  backVariant?: CardBackVariant;
  fan?: boolean;
  onCardClick?: (card: Card) => void;
  className?: string;
}

export function CardHand({
  cards,
  selectedIds = [],
  playableIds,
  size = "md",
  backVariant = "navy",
  fan = true,
  onCardClick,
  className,
}: CardHandProps) {
  const n = cards.length;
  const overlapClass =
    n > 11
      ? "-ml-9 sm:-ml-10"
      : n > 7
        ? "-ml-7 sm:-ml-8"
        : n > 4
          ? "-ml-5 sm:-ml-6"
          : "-ml-2 sm:-ml-3";

  return (
    <div
      className={cn(
        "flex items-end justify-center px-4 pt-5 pb-1 max-w-full overflow-x-auto",
        className
      )}
    >
      <div className="flex items-end justify-center">
        <AnimatePresence mode="popLayout">
          {cards.map((card, i) => {
            const mid = (n - 1) / 2;
            const offset = i - mid;
            const angle = fan && n > 2 ? Math.max(-18, Math.min(18, offset * (n > 8 ? 2.1 : 3.2))) : 0;
            const arcY = fan && n > 2 ? Math.abs(offset) * Math.abs(offset) * (n > 8 ? 0.55 : 1.1) : 0;
            const isSelected = selectedIds.includes(card.id);
            const isPlayable = playableIds ? playableIds.includes(card.id) : false;
            const isDimmed = Boolean(playableIds && playableIds.length > 0 && !isPlayable);

            return (
              <div
                key={card.id}
                className={cn(i > 0 && overlapClass, "transition-all duration-150 hover:z-30")}
                style={{
                  zIndex: isSelected ? 25 : i + 1,
                  transform: `rotate(${angle}deg) translateY(${arcY}px)`,
                  transformOrigin: "bottom center",
                }}
              >
                <PlayingCard
                  card={card}
                  size={size}
                  backVariant={backVariant}
                  selected={isSelected}
                  playable={isPlayable}
                  dimmed={isDimmed}
                  disabled={!onCardClick || isDimmed}
                  onClick={onCardClick ? () => onCardClick(card) : undefined}
                />
              </div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

interface OpponentHandProps {
  count: number;
  backVariant?: CardBackVariant;
  maxVisible?: number;
  className?: string;
}

export function OpponentHand({
  count,
  backVariant = "navy",
  maxVisible = 7,
  className,
}: OpponentHandProps) {
  const shown = Math.min(count, maxVisible);
  return (
    <div className={cn("flex items-center justify-center", className)}>
      {Array.from({ length: shown }).map((_, i) => (
        <div
          key={i}
          className={cn(i > 0 && "-ml-6")}
          style={{
            transform: `rotate(${(i - (shown - 1) / 2) * 5}deg)`,
          }}
        >
          <PlayingCard faceDown size="xs" backVariant={backVariant} />
        </div>
      ))}
      {count > maxVisible && (
        <span className="ml-1.5 text-[11px] font-mono text-white/75 bg-black/40 px-1.5 py-0.5 rounded-full border border-white/15">
          +{count - maxVisible}
        </span>
      )}
    </div>
  );
}
