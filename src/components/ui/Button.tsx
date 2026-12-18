import React from "react";
import { cn } from "@/lib/utils";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]",
        variant === "primary" &&
          "bg-[#d9ab4e] text-[#14110b] hover:bg-[#e6bc67] shadow-sm shadow-black/30",
        variant === "secondary" &&
          "bg-white/10 text-[#f5f0e6] hover:bg-white/16 border border-white/10",
        variant === "outline" &&
          "bg-transparent text-[#f5f0e6] border border-white/20 hover:bg-white/8 hover:border-white/35",
        variant === "ghost" &&
          "bg-transparent text-[#c8c1b4] hover:text-[#f5f0e6] hover:bg-white/8",
        variant === "danger" &&
          "bg-rose-600/90 text-white hover:bg-rose-500 border border-rose-400/20",
        size === "sm" && "h-8 px-3 text-xs rounded-lg",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-base",
        className
      )}
      {...props}
    />
  );
}
