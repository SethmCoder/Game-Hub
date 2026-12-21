"use client";

import React, { useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { GameCard } from "@/components/ui/GameCard";
import { GAMES_META } from "@/games/metadata";
import { CATEGORY_LIST } from "@/games/categories";
import type { GameCategory } from "@/lib/game-engine/types";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

type FilterCat = "all" | GameCategory;

function isCategory(val: string | null): val is GameCategory {
  return CATEGORY_LIST.some((c) => c.id === val);
}

function LibraryContent() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("category");

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FilterCat>(
    isCategory(initialCat) ? initialCat : "all"
  );
  const [complexity, setComplexity] = useState<string>("all");

  const counts = useMemo(() => {
    const map: Record<FilterCat, number> = {
      all: GAMES_META.length,
      gambling: 0,
      card: 0,
      arcade: 0,
      board: 0,
      casual: 0,
      video: 0,
    };
    for (const g of GAMES_META) {
      for (const t of g.tags) map[t] += 1;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES_META.filter((g) => {
      if (category !== "all" && !g.tags.includes(category)) return false;
      if (complexity !== "all" && g.complexity !== complexity) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.tags.some((t) => t.includes(q))
      );
    });
  }, [query, category, complexity]);

  const activeCatInfo = CATEGORY_LIST.find((c) => c.id === category);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="mb-8">
        <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
          Games Library &bull; {GAMES_META.length} Playable
        </span>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#f5f0e6] mt-1">
          {activeCatInfo ? activeCatInfo.label : "Choose Your Table or Cabinet"}
        </h1>
        <p className="text-[#a9a295] mt-2 max-w-2xl">
          {activeCatInfo
            ? activeCatInfo.description
            : "Every game includes an interactive step-by-step tutorial, complete rules, animated play, and local AI or arcade physics."}
        </p>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2 mb-5">
        <button
          onClick={() => setCategory("all")}
          className={cn(
            "px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors cursor-pointer",
            category === "all"
              ? "bg-[#d9ab4e] text-[#14110b] border-[#d9ab4e]"
              : "bg-[#15171d] text-[#c8c1b4] border-white/12 hover:border-white/25"
          )}
        >
          All Games ({counts.all})
        </button>
        {CATEGORY_LIST.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setCategory(cat.id)}
            className={cn(
              "px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors cursor-pointer",
              category === cat.id
                ? "bg-[#d9ab4e] text-[#14110b] border-[#d9ab4e]"
                : "bg-[#15171d] text-[#c8c1b4] border-white/12 hover:border-white/25"
            )}
          >
            {cat.label} ({counts[cat.id]})
          </button>
        ))}
      </div>

      {/* Search & Complexity */}
      <div className="flex flex-col sm:flex-row gap-3 mb-8">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8d867b] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search games (e.g. pinball, hearts, baccarat, mahjong)..."
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#15171d] border border-white/12 text-sm text-[#f5f0e6] placeholder:text-[#767067] focus:outline-none focus:border-[#d9ab4e]"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8d867b] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <select
          value={complexity}
          onChange={(e) => setComplexity(e.target.value)}
          className="h-11 px-3.5 rounded-xl bg-[#15171d] border border-white/12 text-xs font-medium text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
        >
          <option value="all" className="bg-[#15171d]">Any Complexity</option>
          <option value="Casual" className="bg-[#15171d]">Casual</option>
          <option value="Moderate" className="bg-[#15171d]">Moderate</option>
          <option value="Strategic" className="bg-[#15171d]">Strategic</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#15171d] border border-white/10 p-12 text-center">
          <p className="text-[#c2bbb0] font-medium">No games match your filter.</p>
          <button
            onClick={() => {
              setQuery("");
              setCategory("all");
              setComplexity("all");
            }}
            className="mt-3 text-sm text-[#d9ab4e] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      )}
    </main>
  );
}

export default function GamesLibraryPage() {
  return (
    <>
      <Navbar />
      <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-[#a9a295]">Loading library...</div>}>
        <LibraryContent />
      </Suspense>
      <Footer />
    </>
  );
}
