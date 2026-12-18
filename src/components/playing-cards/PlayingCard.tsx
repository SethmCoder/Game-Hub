"use client";

import React from "react";
import { motion } from "framer-motion";
import { isRedSuit, SUIT_SYMBOLS, type Card } from "@/lib/game-engine/cards";
import { cn } from "@/lib/utils";

export type CardSize = "xs" | "sm" | "md" | "lg";
export type CardBackVariant = "crimson" | "navy" | "emerald" | "obsidian";

interface PlayingCardProps {
  card?: Card | null;
  faceDown?: boolean;
  size?: CardSize;
  backVariant?: CardBackVariant;
  selected?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  layoutId?: string;
  delay?: number;
  className?: string;
  style?: React.CSSProperties;
}

const SIZE_CLASSES: Record<CardSize, { box: string; rank: string; suitSm: string; center: string }> = {
  xs: { box: "w-10 h-14 rounded-md", rank: "text-[10px]", suitSm: "text-[9px]", center: "text-base" },
  sm: { box: "w-14 h-20 rounded-lg", rank: "text-xs", suitSm: "text-[11px]", center: "text-2xl" },
  md: { box: "w-[72px] h-[104px] sm:w-20 sm:h-[114px] rounded-xl", rank: "text-sm", suitSm: "text-xs", center: "text-3xl" },
  lg: { box: "w-20 h-[116px] sm:w-24 sm:h-[138px] rounded-xl", rank: "text-base", suitSm: "text-sm", center: "text-4xl" },
};

const BACK_GRADIENTS: Record<CardBackVariant, string> = {
  crimson: "from-[#7f1d1d] via-[#991b1b] to-[#5c1212] border-[#fca5a5]/30",
  navy: "from-[#1e3a5f] via-[#1d406b] to-[#13253e] border-[#93c5fd]/30",
  emerald: "from-[#0f4c3a] via-[#145e49] to-[#0a3025] border-[#6ee7b7]/30",
  obsidian: "from-[#27272a] via-[#3f3f46] to-[#18181b] border-[#d9ab4e]/40",
};

export function PlayingCard({
  card,
  faceDown = false,
  size = "md",
  backVariant = "navy",
  selected = false,
  playable = false,
  dimmed = false,
  disabled = false,
  onClick,
  onDoubleClick,
  layoutId,
  delay = 0,
  className,
  style,
}: PlayingCardProps) {
  const s = SIZE_CLASSES[size];
  const showBack = faceDown || !card;
  const red = card ? isRedSuit(card.suit) : false;
  const sym = card ? SUIT_SYMBOLS[card.suit] : "";
  const isFaceCard = card ? ["J", "Q", "K", "A"].includes(card.rank) : false;

  const interactive = Boolean((onClick || onDoubleClick) && !disabled);

  return (
    <motion.div
      layout={Boolean(layoutId)}
      layoutId={layoutId}
      initial={{ opacity: 0, y: -18, scale: 0.9 }}
      animate={{
        opacity: dimmed ? 0.52 : 1,
        y: selected ? -14 : 0,
        scale: 1,
      }}
      exit={{ opacity: 0, scale: 0.85, y: 12 }}
      whileHover={interactive ? { y: selected ? -18 : -8, scale: 1.03 } : undefined}
      whileTap={interactive ? { scale: 0.97 } : undefined}
      transition={{
        type: "spring",
        stiffness: 380,
        damping: 28,
        delay,
      }}
      onClick={interactive ? onClick : undefined}
      onDoubleClick={interactive ? onDoubleClick : undefined}
      style={style}
      className={cn(
        "relative perspective-1000 select-none shrink-0",
        s.box,
        interactive ? "cursor-pointer" : "cursor-default",
        className
      )}
    >
      <motion.div
        animate={{ rotateY: showBack ? 180 : 0 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative w-full h-full preserve-3d rounded-[inherit] transition-shadow duration-150",
          selected && "ring-2 ring-[#f4c761] shadow-[0_12px_28px_rgba(244,199,97,0.35)]",
          playable && !selected && "ring-2 ring-emerald-300/65 shadow-[0_6px_18px_rgba(110,231,183,0.22)]",
          !selected && !playable && "shadow-[0_6px_16px_rgba(0,0,0,0.42)]"
        )}
      >
        {/* Front Face */}
        <div
          className={cn(
            "absolute inset-0 backface-hidden rounded-[inherit] bg-gradient-to-br from-[#fffdf8] to-[#f1eadc] border border-stone-300/90 flex flex-col justify-between p-1.5 overflow-hidden",
            red ? "text-[#b91c1c]" : "text-[#17191e]"
          )}
        >
          {card && (
            <>
              <div className="flex flex-col items-center leading-none self-start font-bold">
                <span className={cn("tracking-tighter", s.rank)}>{card.rank}</span>
                <span className={s.suitSm}>{sym}</span>
              </div>

              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                {isFaceCard && size !== "xs" ? (
                  <div
                    className={cn(
                      "flex flex-col items-center justify-center rounded-md border px-2 py-1",
                      red ? "border-red-700/20 bg-red-50/40" : "border-slate-800/15 bg-slate-100/40"
                    )}
                  >
                    <span className={cn("leading-none", s.center)}>{sym}</span>
                    {card.rank !== "A" && (
                      <span className="font-display text-[10px] font-bold tracking-widest opacity-80 -mt-0.5">
                        {card.rank}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className={cn("leading-none opacity-92", s.center)}>{sym}</span>
                )}
              </div>

              {size !== "xs" && (
                <div className="flex flex-col items-center leading-none self-end rotate-180 font-bold">
                  <span className={cn("tracking-tighter", s.rank)}>{card.rank}</span>
                  <span className={s.suitSm}>{sym}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Back Face */}
        <div
          style={{ transform: "rotateY(180deg)" }}
          className="absolute inset-0 backface-hidden rounded-[inherit] bg-[#faf6ee] p-[3px] border border-stone-300/80 overflow-hidden"
        >
          <div
            className={cn(
              "w-full h-full rounded-[calc(inherit-2px)] bg-gradient-to-br border flex items-center justify-center relative overflow-hidden",
              BACK_GRADIENTS[backVariant]
            )}
          >
            <svg
              className="absolute inset-0 w-full h-full opacity-25"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <pattern
                  id={`lattice-${backVariant}`}
                  width="10"
                  height="10"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="4" height="4" fill="#f5e6c4" fillOpacity="0.6" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill={`url(#lattice-${backVariant})`} />
            </svg>
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-[#f5e6c4]/55 flex items-center justify-center bg-black/20">
              <div className="w-2 h-2 rotate-45 bg-[#f5e6c4]/75" />
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
