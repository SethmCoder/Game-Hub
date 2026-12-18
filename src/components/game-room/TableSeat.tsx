"use client";

import React from "react";
import { motion } from "framer-motion";
import { Avatar } from "@/components/ui/Avatar";
import type { SeatConfig } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { WifiOff } from "lucide-react";

interface TableSeatProps {
  player: SeatConfig;
  isActive?: boolean;
  isDealer?: boolean;
  isFolded?: boolean;
  isDisconnected?: boolean;
  subtitle?: string;
  badge?: string;
  compact?: boolean;
  children?: React.ReactNode;
  className?: string;
}

export function TableSeat({
  player,
  isActive = false,
  isDealer = false,
  isFolded = false,
  isDisconnected = false,
  subtitle,
  badge,
  compact = false,
  children,
  className,
}: TableSeatProps) {
  return (
    <motion.div
      animate={{
        scale: isActive ? 1.03 : 1,
        opacity: isFolded ? 0.5 : 1,
      }}
      transition={{ duration: 0.2 }}
      className={cn(
        "relative flex items-center gap-2.5 rounded-2xl bg-black/48 backdrop-blur-md border px-2.5 py-2 shadow-lg",
        isActive
          ? "border-[#f4c761] shadow-[0_0_24px_rgba(244,199,97,0.28)]"
          : "border-white/12",
        compact && "px-2 py-1.5 gap-2 rounded-xl",
        className
      )}
    >
      <div className="relative">
        <Avatar
          name={player.name}
          src={player.avatarUrl}
          color={player.avatarColor}
          size={compact ? "xs" : "sm"}
          isAI={player.isAI}
          ring={isActive}
        />
        {isDealer && (
          <span
            title="Dealer"
            className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#faf6ee] text-[#14110b] border border-stone-500 text-[9px] font-bold flex items-center justify-center shadow"
          >
            D
          </span>
        )}
        {isDisconnected && (
          <span
            title="Disconnected"
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center"
          >
            <WifiOff className="w-2.5 h-2.5" />
          </span>
        )}
      </div>

      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5">
          <span className={cn("font-semibold text-[#f5f0e6] truncate", compact ? "text-xs max-w-[84px]" : "text-xs sm:text-sm max-w-[116px]")}>
            {player.name}
          </span>
          {player.isAI && player.aiDifficulty && (
            <span className="text-[9px] uppercase tracking-wider px-1 py-0.5 rounded bg-white/10 text-white/65 font-mono">
              {player.aiDifficulty[0]}
            </span>
          )}
        </div>
        {subtitle && (
          <div className="text-[11px] font-mono text-amber-200/90 truncate">{subtitle}</div>
        )}
      </div>

      {badge && (
        <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-white/12 text-[#f5f0e6] border border-white/15 shrink-0">
          {badge}
        </span>
      )}

      {children}
    </motion.div>
  );
}
