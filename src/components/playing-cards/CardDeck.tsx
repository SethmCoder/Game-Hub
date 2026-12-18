"use client";

import React from "react";
import { motion } from "framer-motion";
import { PlayingCard, type CardBackVariant, type CardSize } from "./PlayingCard";
import { cn } from "@/lib/utils";

interface CardDeckProps {
  count: number;
  label?: string;
  size?: CardSize;
  backVariant?: CardBackVariant;
  clickable?: boolean;
  shuffling?: boolean;
  onClick?: () => void;
  className?: string;
}

export function CardDeck({
  count,
  label = "Deck",
  size = "md",
  backVariant = "navy",
  clickable = false,
  shuffling = false,
  onClick,
  className,
}: CardDeckProps) {
  const layers = count === 0 ? 0 : Math.min(4, Math.ceil(count / 12));

  return (
    <div className={cn("flex flex-col items-center gap-1.5 select-none", className)}>
      <motion.button
        type="button"
        disabled={!clickable}
        onClick={clickable ? onClick : undefined}
        whileHover={clickable ? { scale: 1.04, y: -3 } : undefined}
        whileTap={clickable ? { scale: 0.96 } : undefined}
        animate={
          shuffling
            ? { x: [0, -8, 8, -4, 4, 0], rotate: [0, -4, 4, -2, 2, 0] }
            : undefined
        }
        transition={{ duration: 0.45 }}
        className={cn(
          "relative flex items-center justify-center",
          clickable ? "cursor-pointer" : "cursor-default"
        )}
      >
        {count === 0 ? (
          <div
            className={cn(
              "rounded-xl border-2 border-dashed border-white/22 bg-black/15 flex items-center justify-center text-xs text-white/40 font-medium",
              size === "sm" && "w-14 h-20 rounded-lg",
              size === "md" && "w-[72px] h-[104px] sm:w-20 sm:h-[114px]",
              size === "lg" && "w-20 h-[116px] sm:w-24 sm:h-[138px]"
            )}
          >
            Empty
          </div>
        ) : (
          <div className="relative">
            {Array.from({ length: layers - 1 }).map((_, idx) => (
              <div
                key={idx}
                className="absolute inset-0 pointer-events-none"
                style={{
                  transform: `translate(${(layers - 1 - idx) * 2}px, ${(layers - 1 - idx) * 2}px)`,
                }}
              >
                <PlayingCard faceDown size={size} backVariant={backVariant} />
              </div>
            ))}
            <div className={cn("relative", clickable && "ring-2 ring-[#f4c761]/70 rounded-xl")}>
              <PlayingCard faceDown size={size} backVariant={backVariant} />
            </div>
          </div>
        )}
        <span className="absolute -bottom-2 -right-2 px-1.5 py-0.5 rounded-full bg-[#0d0e11]/90 border border-white/20 text-[10px] font-mono font-semibold text-[#f5f0e6] shadow">
          {count}
        </span>
      </motion.button>
      {label && (
        <span className="text-[11px] uppercase tracking-wider text-white/60 font-medium">
          {label}
        </span>
      )}
    </div>
  );
}
