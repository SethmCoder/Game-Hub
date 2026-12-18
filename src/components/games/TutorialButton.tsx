"use client";

import React, { useState } from "react";
import type { GameMeta } from "@/lib/game-engine/types";
import { TutorialModal } from "@/components/game-room/TutorialModal";
import { Button } from "@/components/ui/Button";
import { GraduationCap } from "lucide-react";

export function TutorialButton({
  meta,
  variant = "secondary",
  size = "md",
  className,
}: {
  meta: GameMeta;
  variant?: "primary" | "secondary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => setOpen(true)}
        className={className}
      >
        <GraduationCap className="w-4 h-4 text-[#d9ab4e]" />
        Interactive Tutorial
      </Button>
      <TutorialModal open={open} onClose={() => setOpen(false)} meta={meta} />
    </>
  );
}
