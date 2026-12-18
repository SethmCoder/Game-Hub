"use client";

import React from "react";
import { cn, getInitials } from "@/lib/utils";
import { Bot } from "lucide-react";

interface AvatarProps {
  name: string;
  src?: string | null;
  color?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  isAI?: boolean;
  ring?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-12 h-12 text-base",
  xl: "w-20 h-20 text-2xl",
};

export function Avatar({
  name,
  src,
  color = "#334155",
  size = "md",
  isAI = false,
  ring = false,
  className,
}: AvatarProps) {
  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center rounded-full font-semibold text-[#f5f0e6] shrink-0 overflow-hidden select-none border border-white/15 shadow-sm",
        SIZE_MAP[size],
        ring && "ring-2 ring-[#d9ab4e] ring-offset-2 ring-offset-[#0d0e11]",
        className
      )}
      style={{ backgroundColor: src ? undefined : color }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="w-full h-full object-cover" />
      ) : isAI ? (
        <Bot className={cn(size === "xs" ? "w-3.5 h-3.5" : size === "sm" ? "w-4 h-4" : "w-5 h-5")} />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
