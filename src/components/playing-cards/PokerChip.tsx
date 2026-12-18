"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface PokerChipProps {
  value: number;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

function chipColor(value: number): string {
  if (value >= 500) return "bg-purple-700 border-purple-200 text-purple-50";
  if (value >= 100) return "bg-stone-900 border-amber-300 text-amber-200";
  if (value >= 25) return "bg-emerald-700 border-emerald-100 text-emerald-50";
  if (value >= 10) return "bg-blue-700 border-blue-100 text-blue-50";
  if (value >= 5) return "bg-rose-700 border-rose-100 text-rose-50";
  return "bg-stone-200 border-stone-600 text-stone-900";
}

export function PokerChip({
  value,
  size = "md",
  onClick,
  disabled = false,
  className,
}: PokerChipProps) {
  const dims =
    size === "sm"
      ? "w-7 h-7 text-[9px] border-[3px]"
      : size === "lg"
        ? "w-12 h-12 text-xs border-4"
        : "w-10 h-10 text-[10px] border-4";

  return (
    <motion.button
      type="button"
      disabled={!onClick || disabled}
      onClick={onClick}
      whileHover={onClick && !disabled ? { scale: 1.08, y: -2 } : undefined}
      whileTap={onClick && !disabled ? { scale: 0.94 } : undefined}
      className={cn(
        "rounded-full border-dashed font-mono font-bold shadow-[0_4px_10px_rgba(0,0,0,0.45),inset_0_0_0_2px_rgba(0,0,0,0.28)] flex items-center justify-center select-none shrink-0",
        dims,
        chipColor(value),
        onClick && !disabled ? "cursor-pointer" : "cursor-default",
        disabled && "opacity-40",
        className
      )}
    >
      {value}
    </motion.button>
  );
}

export function ChipStackBadge({
  amount,
  label,
  className,
}: {
  amount: number;
  label?: string;
  className?: string;
}) {
  return (
    <motion.div
      key={amount}
      initial={{ scale: 0.9, opacity: 0.7 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
      className={cn(
        "inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/50 border border-amber-300/35 shadow-lg backdrop-blur-sm",
        className
      )}
    >
      <span className="w-4 h-4 rounded-full bg-amber-400 border-2 border-dashed border-amber-950 inline-block" />
      <div className="flex items-baseline gap-1.5 leading-none">
        {label && (
          <span className="text-[10px] uppercase tracking-wider text-amber-200/75 font-medium">
            {label}
          </span>
        )}
        <span className="font-mono text-sm font-bold text-amber-100">
          ${amount.toLocaleString()}
        </span>
      </div>
    </motion.div>
  );
}
