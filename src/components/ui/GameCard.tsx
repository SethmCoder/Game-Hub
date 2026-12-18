import React from "react";
import Link from "next/link";
import type { GameMeta } from "@/lib/game-engine/types";
import { CATEGORY_BY_ID } from "@/games/categories";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { Users, Clock, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface GameCardProps {
  game: GameMeta;
  className?: string;
}

export function GameCard({ game, className }: GameCardProps) {
  const playerLabel =
    game.minPlayers === game.maxPlayers
      ? `${game.minPlayers} ${game.minPlayers === 1 ? "player" : "players"}`
      : `${game.minPlayers}–${game.maxPlayers} players`;

  const cat = CATEGORY_BY_ID[game.category];
  const secondaryTag = game.tags.find((t) => t !== game.category);
  const secondary = secondaryTag ? CATEGORY_BY_ID[secondaryTag] : null;

  return (
    <Link
      href={`/games/${game.slug}`}
      className={cn(
        "group relative flex flex-col rounded-2xl bg-[#15171d] border border-white/9 overflow-hidden hover:border-[#d9ab4e]/45 transition-all duration-200 hover:-translate-y-0.5 shadow-lg shadow-black/25",
        className
      )}
    >
      <GameArtwork
        slug={game.slug}
        className="h-36 sm:h-40 w-full transition-transform duration-300 group-hover:scale-[1.02]"
      />
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "text-[10px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full border font-semibold",
                  cat.badgeClass
                )}
              >
                {cat.shortLabel}
              </span>
              {secondary && (
                <span className="text-[10px] uppercase tracking-[0.1em] px-1.5 py-0.5 rounded-full bg-white/5 text-[#9d968a] font-medium">
                  {secondary.shortLabel}
                </span>
              )}
            </div>
            <h3 className="font-display text-lg font-semibold text-[#f5f0e6] leading-snug mt-1.5 group-hover:text-[#f2cc7a] transition-colors">
              {game.name}
            </h3>
          </div>
          <ArrowUpRight className="w-4 h-4 text-white/35 group-hover:text-[#d9ab4e] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-1" />
        </div>
        <p className="text-xs sm:text-sm text-[#a59e92] mt-1.5 line-clamp-2 leading-relaxed">
          {game.tagline}
        </p>
        <div className="mt-auto pt-3.5 flex items-center justify-between text-[11px] text-[#8d867b] border-t border-white/6">
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {playerLabel}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {game.estimatedMinutes}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/6 text-[#c8c1b4] font-medium">
            {game.complexity}
          </span>
        </div>
      </div>
    </Link>
  );
}
