import React from "react";
import type { GameSlug } from "@/lib/game-engine/types";
import { GAMES_BY_SLUG } from "@/games/metadata";
import { cn } from "@/lib/utils";
import { ExpansionArtwork } from "./ExpansionArtwork";

interface GameArtworkProps {
  slug: GameSlug;
  className?: string;
  compact?: boolean;
}

/**
 * Distinct miniature tabletop illustrations for each game so every card in the
 * library, home screen, and lobby immediately signals its real-world identity.
 */
export function GameArtwork({ slug, className, compact = false }: GameArtworkProps) {
  const meta = GAMES_BY_SLUG[slug];
  return (
    <div
      className={cn(
        "relative overflow-hidden select-none flex items-center justify-center",
        meta.theme.feltClass,
        className
      )}
    >
      <div className="absolute inset-0 felt-grain pointer-events-none" />
      <div className="absolute inset-0 ring-1 ring-inset ring-white/12 pointer-events-none" />

      {slug === "poker" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-12 h-16 rounded-lg bg-[#faf6ee] text-[#171717] shadow-xl border border-black/15 -rotate-12 -mr-4 flex flex-col justify-between p-1.5 font-bold text-xs">
            <span>A</span>
            <span className="text-center text-xl leading-none">&spades;</span>
            <span className="self-end rotate-180">A</span>
          </div>
          <div className="w-12 h-16 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl border border-black/15 rotate-10 flex flex-col justify-between p-1.5 font-bold text-xs z-10">
            <span>K</span>
            <span className="text-center text-xl leading-none">&hearts;</span>
            <span className="self-end rotate-180">K</span>
          </div>
          <div className="absolute -bottom-3 -right-6 w-8 h-8 rounded-full bg-amber-500 border-4 border-dashed border-amber-100 shadow-lg flex items-center justify-center text-[9px] font-mono font-bold text-amber-950 z-20">
            100
          </div>
          <div className="absolute -bottom-4 -right-10 w-8 h-8 rounded-full bg-rose-700 border-4 border-dashed border-rose-100 shadow-lg" />
        </div>
      )}

      {slug === "blackjack" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-12 h-16 rounded-lg bg-[#faf6ee] text-[#171717] shadow-xl -rotate-8 -mr-5 flex flex-col justify-between p-1.5 font-bold text-xs">
            <span>A</span>
            <span className="text-center text-xl leading-none">&clubs;</span>
            <span className="self-end rotate-180">A</span>
          </div>
          <div className="w-12 h-16 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl rotate-8 flex flex-col justify-between p-1.5 font-bold text-xs z-10">
            <span>J</span>
            <span className="text-center text-xl leading-none">&hearts;</span>
            <span className="self-end rotate-180">J</span>
          </div>
          <div className="absolute -bottom-4 px-2 py-0.5 rounded-full bg-black/50 border border-amber-300/40 text-amber-200 font-mono text-[10px] tracking-wider z-20">
            21 &bull; 3:2
          </div>
        </div>
      )}

      {slug === "go-fish" && (
        <div className={cn("relative flex items-center", compact ? "scale-75" : "scale-100")}>
          {["\u2660", "\u2665", "\u2663", "\u2666"].map((sym, i) => (
            <div
              key={sym}
              className={cn(
                "w-10 h-14 rounded-lg bg-[#faf6ee] shadow-lg border border-black/15 flex flex-col items-center justify-center font-bold",
                i % 2 === 1 ? "text-[#b91c1c]" : "text-[#171717]",
                i > 0 && "-ml-4"
              )}
              style={{ transform: `rotate(${(i - 1.5) * 9}deg) translateY(${Math.abs(i - 1.5) * 3}px)` }}
            >
              <span className="text-[10px]">7</span>
              <span className="text-base leading-none">{sym}</span>
            </div>
          ))}
        </div>
      )}

      {slug === "crazy-eights" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-12 h-16 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl -rotate-12 -mr-4 flex items-center justify-center font-display text-3xl font-bold">
            8
          </div>
          <div className="w-12 h-16 rounded-lg bg-gradient-to-br from-amber-100 to-[#faf6ee] text-[#171717] shadow-2xl rotate-6 flex flex-col items-center justify-center border-2 border-amber-400/70 z-10">
            <span className="font-display text-2xl font-bold leading-none">8</span>
            <span className="text-[8px] uppercase tracking-widest text-amber-800 font-semibold mt-0.5">Wild</span>
          </div>
        </div>
      )}

      {slug === "war" && (
        <div className={cn("relative flex items-center gap-3", compact ? "scale-75" : "scale-100")}>
          <div className="w-11 h-15 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl -rotate-6 flex flex-col items-center justify-center font-bold">
            <span className="text-xs">K</span>
            <span className="text-lg leading-none">&diams;</span>
          </div>
          <span className="font-display italic text-amber-300 text-sm font-semibold">vs</span>
          <div className="w-11 h-15 rounded-lg bg-[#faf6ee] text-[#171717] shadow-xl rotate-6 flex flex-col items-center justify-center font-bold">
            <span className="text-xs">A</span>
            <span className="text-lg leading-none">&spades;</span>
          </div>
        </div>
      )}

      {slug === "rummy" && (
        <div className={cn("relative flex items-center", compact ? "scale-75" : "scale-100")}>
          {["9", "10", "J"].map((r, i) => (
            <div
              key={r}
              className={cn(
                "w-11 h-15 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-lg border border-black/15 flex flex-col justify-between p-1 font-bold text-[10px]",
                i > 0 && "-ml-3"
              )}
              style={{ transform: `rotate(${(i - 1) * 7}deg)` }}
            >
              <span>{r}</span>
              <span className="text-center text-lg leading-none">&hearts;</span>
              <span className="self-end rotate-180">{r}</span>
            </div>
          ))}
        </div>
      )}

      {slug === "solitaire" && (
        <div className={cn("relative flex items-start gap-2", compact ? "scale-75" : "scale-100")}>
          <div className="w-10 h-14 rounded-lg border-2 border-dashed border-white/25 flex items-center justify-center text-white/30 text-lg">
            A
          </div>
          <div className="relative w-10 h-16">
            <div className="w-10 h-12 rounded-md bg-[#1e3a5f] border border-white/30 shadow" />
            <div className="absolute top-3 left-0 w-10 h-12 rounded-md bg-[#faf6ee] text-[#171717] border border-black/15 shadow-md flex items-start p-1 text-[10px] font-bold">
              Q&spades;
            </div>
            <div className="absolute top-6 left-0 w-10 h-12 rounded-md bg-[#faf6ee] text-[#b91c1c] border border-black/15 shadow-lg flex items-start p-1 text-[10px] font-bold">
              J&hearts;
            </div>
          </div>
        </div>
      )}

      {slug === "mahjong" && (
        <div className={cn("relative flex items-center gap-1.5", compact ? "scale-75" : "scale-100")}>
          {[
            { top: "東", sub: "E", color: "text-slate-900" },
            { top: "中", sub: "R", color: "text-red-700" },
            { top: "發", sub: "G", color: "text-emerald-700" },
          ].map((t) => (
            <div
              key={t.top}
              className="w-10 h-14 rounded-md bg-[#fbf7ec] border-b-4 border-emerald-700 shadow-xl flex flex-col items-center justify-center"
            >
              <span className={cn("text-xl font-bold leading-none", t.color)}>{t.top}</span>
              <span className="text-[8px] font-mono text-slate-500 mt-1">{t.sub}</span>
            </div>
          ))}
        </div>
      )}

      {slug === "chess" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="grid grid-cols-4 w-20 h-20 rounded-md overflow-hidden shadow-2xl border-2 border-[#7a583b]">
            {Array.from({ length: 16 }).map((_, i) => {
              const r = Math.floor(i / 4);
              const c = i % 4;
              const dark = (r + c) % 2 === 1;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex items-center justify-center text-sm",
                    dark ? "bg-[#8c6239]" : "bg-[#f0d9b5]"
                  )}
                >
                  {i === 5 && <span className="text-slate-900 drop-shadow">&#9818;</span>}
                  {i === 10 && <span className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">&#9816;</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {slug === "checkers" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="grid grid-cols-3 w-18 h-18 rounded-md overflow-hidden shadow-2xl border-2 border-[#6e352c]">
            {Array.from({ length: 9 }).map((_, i) => {
              const dark = i % 2 === 1;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex items-center justify-center",
                    dark ? "bg-[#5e231c]" : "bg-[#ebd7be]"
                  )}
                >
                  {i === 1 && <div className="w-4 h-4 rounded-full bg-stone-900 border-2 border-stone-600 shadow" />}
                  {i === 7 && <div className="w-4 h-4 rounded-full bg-rose-600 border-2 border-amber-300 shadow" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {slug === "backgammon" && (
        <div className={cn("relative w-24 h-16 rounded-md bg-[#2b1a10] border-2 border-[#8c6239] shadow-2xl overflow-hidden flex", compact ? "scale-75" : "scale-100")}>
          <div className="flex-1 flex justify-around items-end px-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={cn(
                  "w-0 h-0 border-l-[6px] border-r-[6px] border-b-[28px] border-l-transparent border-r-transparent",
                  i % 2 === 0 ? "border-b-[#d9c09e]" : "border-b-[#7c3224]"
                )}
              />
            ))}
          </div>
          <div className="w-1.5 bg-[#5c3a21]" />
          <div className="flex-1 flex justify-around items-start px-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={cn(
                  "w-0 h-0 border-l-[6px] border-r-[6px] border-t-[28px] border-l-transparent border-r-transparent",
                  i % 2 === 0 ? "border-t-[#7c3224]" : "border-t-[#d9c09e]"
                )}
              />
            ))}
          </div>
          <div className="absolute bottom-1.5 left-2 w-4 h-4 rounded-full bg-[#f4ebd9] border border-stone-400 shadow" />
          <div className="absolute top-1.5 right-2 w-4 h-4 rounded-full bg-stone-900 border border-amber-200/40 shadow" />
        </div>
      )}

      {slug === "connect-four" && (
        <div className={cn("relative grid grid-cols-4 gap-1.5 p-2 rounded-lg bg-[#1f4b82] border-2 border-[#3a6fb3] shadow-2xl", compact ? "scale-75" : "scale-100")}>
          {[0, 0, 0, 0, 0, 1, 2, 0, 2, 1, 1, 0, 1, 2, 1, 2].map((v, i) => (
            <div
              key={i}
              className={cn(
                "w-3.5 h-3.5 rounded-full shadow-inner",
                v === 0 && "bg-[#0a1626]",
                v === 1 && "bg-rose-500 shadow-[inset_0_-2px_2px_rgba(0,0,0,0.3)]",
                v === 2 && "bg-amber-400 shadow-[inset_0_-2px_2px_rgba(0,0,0,0.25)]"
              )}
            />
          ))}
        </div>
      )}

      {slug === "hearts" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-11 h-16 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl -rotate-12 -mr-4 flex flex-col justify-between p-1.5 font-bold text-xs">
            <span>A</span>
            <span className="text-center text-xl leading-none">&hearts;</span>
            <span className="self-end rotate-180">A</span>
          </div>
          <div className="w-12 h-17 rounded-lg bg-[#faf6ee] text-[#171717] shadow-2xl rotate-8 border-2 border-rose-400/70 flex flex-col justify-between p-1.5 font-bold text-xs z-10">
            <span>Q</span>
            <span className="text-center text-2xl leading-none">&spades;</span>
            <span className="self-end rotate-180">Q</span>
          </div>
        </div>
      )}

      {slug === "spades" && (
        <div className={cn("relative flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-11 h-16 rounded-lg bg-[#faf6ee] text-[#171717] shadow-xl -rotate-10 -mr-4 flex flex-col justify-between p-1.5 font-bold text-xs">
            <span>K</span>
            <span className="text-center text-xl leading-none">&spades;</span>
            <span className="self-end rotate-180">K</span>
          </div>
          <div className="w-12 h-17 rounded-lg bg-[#faf6ee] text-[#171717] shadow-2xl rotate-6 border-2 border-slate-300/80 flex flex-col justify-between p-1.5 font-bold text-xs z-10">
            <span>A</span>
            <span className="text-center text-2xl leading-none">&spades;</span>
            <span className="self-end rotate-180">A</span>
          </div>
        </div>
      )}

      {slug === "baccarat" && (
        <div className={cn("relative flex items-center gap-2.5", compact ? "scale-75" : "scale-100")}>
          <div className="w-11 h-15 rounded-lg bg-[#faf6ee] text-[#b91c1c] shadow-xl -rotate-6 flex flex-col items-center justify-center font-bold">
            <span className="text-xs">5</span>
            <span className="text-lg leading-none">&hearts;</span>
          </div>
          <div className="w-11 h-15 rounded-lg bg-[#faf6ee] text-[#171717] shadow-xl rotate-6 flex flex-col items-center justify-center font-bold">
            <span className="text-xs">4</span>
            <span className="text-lg leading-none">&clubs;</span>
          </div>
          <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/60 border border-amber-300/50 text-amber-200 font-mono text-[9px] tracking-widest uppercase">
            Natural 9
          </div>
        </div>
      )}

      {slug === "video-poker" && (
        <div className={cn("relative flex items-center", compact ? "scale-70" : "scale-95")}>
          {["10", "J", "Q", "K", "A"].map((r, i) => (
            <div
              key={r}
              className={cn(
                "w-9 h-13 rounded-md bg-[#faf6ee] text-[#b91c1c] shadow-lg border border-amber-400/60 flex flex-col items-center justify-center font-bold text-[10px]",
                i > 0 && "-ml-2"
              )}
              style={{ transform: `translateY(${i % 2 === 0 ? 0 : -3}px)` }}
            >
              <span>{r}</span>
              <span className="text-sm leading-none">&diams;</span>
            </div>
          ))}
        </div>
      )}

      {slug === "pinball" && (
        <div className={cn("relative w-20 h-24 rounded-t-full rounded-b-lg bg-[#160a26] border-2 border-fuchsia-400/70 shadow-[0_0_24px_rgba(232,121,249,0.35)] overflow-hidden", compact ? "scale-75" : "scale-100")}>
          <div className="absolute top-3 left-3 w-4 h-4 rounded-full bg-pink-500 border-2 border-amber-200 shadow-[0_0_10px_#ec4899]" />
          <div className="absolute top-3 right-3 w-4 h-4 rounded-full bg-cyan-400 border-2 border-white shadow-[0_0_10px_#22d3ee]" />
          <div className="absolute top-8 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-amber-400 border-2 border-white shadow-[0_0_10px_#f59e0b]" />
          <div className="absolute top-12 right-5 w-2.5 h-2.5 rounded-full bg-gradient-to-br from-white to-slate-400 shadow" />
          <div className="absolute bottom-3 left-2.5 w-6 h-1.5 rounded-full bg-amber-300 rotate-25 origin-left" />
          <div className="absolute bottom-3 right-2.5 w-6 h-1.5 rounded-full bg-amber-300 -rotate-25 origin-right" />
        </div>
      )}

      {slug === "breakout" && (
        <div className={cn("relative w-28 h-20 rounded-lg bg-[#091324] border border-sky-400/50 p-2 flex flex-col justify-between shadow-xl", compact ? "scale-75" : "scale-100")}>
          <div className="grid grid-cols-5 gap-1">
            {["bg-rose-500","bg-rose-500","bg-amber-400","bg-amber-400","bg-rose-500","bg-sky-400","bg-transparent","bg-emerald-400","bg-sky-400","bg-emerald-400"].map((c, i) => (
              <div key={i} className={cn("h-2 rounded-xs", c)} />
            ))}
          </div>
          <div className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_#fff] self-center translate-x-3 -translate-y-1" />
          <div className="w-10 h-2 rounded-full bg-gradient-to-r from-sky-300 to-cyan-400 self-center shadow-[0_0_8px_#38bdf8]" />
        </div>
      )}

      {slug === "snake" && (
        <div className={cn("relative w-24 h-20 rounded-lg bg-[#08170f] border border-emerald-400/45 shadow-xl flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="relative w-16 h-12">
            <div className="absolute left-0 bottom-1 w-3 h-3 rounded-sm bg-emerald-600" />
            <div className="absolute left-3 bottom-1 w-3 h-3 rounded-sm bg-emerald-500" />
            <div className="absolute left-6 bottom-1 w-3 h-3 rounded-sm bg-emerald-500" />
            <div className="absolute left-6 bottom-4 w-3 h-3 rounded-sm bg-emerald-400" />
            <div className="absolute left-6 bottom-7 w-3 h-3 rounded-sm bg-emerald-300 shadow-[0_0_8px_#34d399]" />
            <div className="absolute right-1 top-1 w-3 h-3 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
          </div>
        </div>
      )}

      {slug === "pong" && (
        <div className={cn("relative w-28 h-18 rounded-lg bg-[#0b0a18] border border-violet-400/50 shadow-xl flex items-center justify-between px-3", compact ? "scale-75" : "scale-100")}>
          <div className="w-1.5 h-8 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9] -translate-y-2" />
          <div className="h-full border-l border-dashed border-white/25" />
          <div className="absolute left-1/2 top-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_10px_#fff] translate-x-2 -translate-y-2" />
          <div className="w-1.5 h-8 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9] translate-y-2" />
        </div>
      )}

      {slug === "tetris" && (
        <div className={cn("relative w-20 h-22 rounded-lg bg-[#090b1a] border border-indigo-400/50 p-1.5 shadow-xl grid grid-cols-6 gap-0.5", compact ? "scale-75" : "scale-100")}>
          {[
            "", "", "bg-violet-400 shadow-[0_0_6px_#a78bfa]", "", "", "",
            "", "bg-violet-400 shadow-[0_0_6px_#a78bfa]", "bg-violet-400 shadow-[0_0_6px_#a78bfa]", "bg-violet-400 shadow-[0_0_6px_#a78bfa]", "", "",
            "", "", "", "", "", "",
            "bg-amber-400", "bg-amber-400", "", "", "bg-emerald-400", "bg-emerald-400",
            "bg-amber-400", "bg-amber-400", "bg-rose-500", "bg-emerald-400", "bg-emerald-400", "",
            "bg-cyan-400", "bg-cyan-400", "bg-cyan-400", "bg-cyan-400", "bg-orange-400", "bg-orange-400",
          ].map((c, i) => (
            <div
              key={i}
              className={cn(
                "rounded-[2px]",
                c ? `${c} border-t border-l border-white/35` : "bg-white/[0.03]"
              )}
            />
          ))}
        </div>
      )}

      {slug === "asteroids" && (
        <div className={cn("relative w-26 h-20 rounded-lg bg-[#05070e] border border-slate-400/50 shadow-xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 104 80" className="w-full h-full">
            <circle cx="14" cy="14" r="1" fill="#e2e8f0" opacity="0.6" />
            <circle cx="88" cy="16" r="1" fill="#e2e8f0" opacity="0.7" />
            <circle cx="24" cy="66" r="1" fill="#e2e8f0" opacity="0.5" />
            <circle cx="72" cy="64" r="1" fill="#e2e8f0" opacity="0.6" />
            <polygon points="18,22 28,16 36,24 32,36 20,35 14,28" fill="none" stroke="#94a3b8" strokeWidth="1.6" strokeLinejoin="round" />
            <polygon points="74,24 84,18 93,27 89,39 78,42 70,33" fill="none" stroke="#cbd5e1" strokeWidth="1.6" strokeLinejoin="round" />
            <polygon points="76,52 84,48 90,56 85,66 75,64" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinejoin="round" />
            <line x1="56" y1="36" x2="64" y2="31" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
            <line x1="68" y1="29" x2="71" y2="27" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" />
            <polygon points="52,39 39,50 44,47 47,53" fill="none" stroke="#f8fafc" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </div>
      )}

      {slug === "space-invaders" && (
        <div className={cn("relative w-28 h-20 rounded-lg bg-[#060913] border border-lime-400/45 shadow-xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 112 80" className="w-full h-full">
            {[20, 48, 76].map((x) => (
              <g key={`top-${x}`} fill="#e879f9" transform={`translate(${x}, 11)`}>
                <rect x="4" y="0" width="2" height="2" />
                <rect x="10" y="0" width="2" height="2" />
                <rect x="2" y="2" width="12" height="2" />
                <rect x="0" y="4" width="4" height="2" />
                <rect x="6" y="4" width="4" height="2" />
                <rect x="12" y="4" width="4" height="2" />
                <rect x="0" y="6" width="16" height="2" />
                <rect x="2" y="8" width="2" height="2" />
                <rect x="12" y="8" width="2" height="2" />
              </g>
            ))}
            {[20, 48, 76].map((x) => (
              <g key={`mid-${x}`} fill="#a3e635" transform={`translate(${x}, 27)`}>
                <rect x="4" y="0" width="8" height="2" />
                <rect x="2" y="2" width="12" height="2" />
                <rect x="0" y="4" width="4" height="2" />
                <rect x="6" y="4" width="4" height="2" />
                <rect x="12" y="4" width="4" height="2" />
                <rect x="0" y="6" width="16" height="2" />
                <rect x="0" y="8" width="2" height="2" />
                <rect x="6" y="8" width="4" height="2" />
                <rect x="14" y="8" width="2" height="2" />
              </g>
            ))}
            <line x1="56" y1="42" x2="56" y2="54" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" />
            <rect x="18" y="54" width="16" height="6" rx="2" fill="#22c55e" opacity="0.85" />
            <rect x="78" y="54" width="16" height="6" rx="2" fill="#22c55e" opacity="0.85" />
            <g fill="#4ade80" transform="translate(47, 63)">
              <rect x="7" y="0" width="4" height="4" />
              <rect x="0" y="4" width="18" height="6" rx="1.5" />
            </g>
          </svg>
        </div>
      )}

      {slug === "pac-maze" && (
        <div className={cn("relative w-28 h-20 rounded-lg bg-[#070b20] border border-blue-500/60 shadow-xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 112 80" className="w-full h-full">
            <rect x="8" y="10" width="96" height="10" rx="4" fill="none" stroke="#3b82f6" strokeWidth="2" />
            <rect x="8" y="60" width="96" height="10" rx="4" fill="none" stroke="#3b82f6" strokeWidth="2" />
            <path d="M28,40 L39,32 A13,13 0 1,0 39,48 Z" fill="#facc15" />
            <circle cx="46" cy="40" r="2" fill="#fef3c7" />
            <circle cx="56" cy="40" r="2" fill="#fef3c7" />
            <circle cx="67" cy="40" r="3.5" fill="#fde047" />
            <g transform="translate(78, 28)">
              <path d="M0,12 A11,11 0 0,1 22,12 L22,24 L18,20 L14,24 L11,20 L8,24 L4,20 L0,24 Z" fill="#f43f5e" />
              <circle cx="7" cy="11" r="2.8" fill="#ffffff" />
              <circle cx="15" cy="11" r="2.8" fill="#ffffff" />
              <circle cx="6" cy="11" r="1.4" fill="#1d4ed8" />
              <circle cx="14" cy="11" r="1.4" fill="#1d4ed8" />
            </g>
          </svg>
        </div>
      )}

      {slug === "air-hockey" && (
        <div className={cn("relative w-28 h-18 rounded-lg bg-gradient-to-b from-[#0b1f3a] to-[#081529] border-2 border-sky-300/60 shadow-xl flex items-center justify-between px-3 overflow-hidden", compact ? "scale-75" : "scale-100")}>
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 rounded-r bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1 h-8 rounded-l bg-pink-400 shadow-[0_0_8px_#f472b6]" />
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-rose-400/50" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border border-sky-300/35" />
          <div className="relative z-10 w-6 h-6 rounded-full bg-cyan-400 border-2 border-cyan-100 shadow-[0_0_10px_#22d3ee] flex items-center justify-center -translate-y-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-cyan-100/90" />
          </div>
          <div className="relative z-10 w-3.5 h-3.5 rounded-full bg-amber-300 border border-white shadow-[0_0_10px_#fde047] translate-x-1 translate-y-1" />
          <div className="relative z-10 w-6 h-6 rounded-full bg-pink-500 border-2 border-pink-100 shadow-[0_0_10px_#f472b6] flex items-center justify-center translate-y-2">
            <div className="w-2.5 h-2.5 rounded-full bg-pink-100/90" />
          </div>
        </div>
      )}

      {slug === "skee-ball" && (
        <div className={cn("relative w-24 h-22 rounded-lg bg-gradient-to-b from-[#3d2110] to-[#7a4520] border-2 border-amber-400/60 shadow-xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 96 88" className="w-full h-full">
            <line x1="20" y1="88" x2="32" y2="48" stroke="#f59e0b" strokeWidth="1.2" opacity="0.35" />
            <line x1="76" y1="88" x2="64" y2="48" stroke="#f59e0b" strokeWidth="1.2" opacity="0.35" />
            <circle cx="48" cy="30" r="24" fill="#1e1008" stroke="#fbbf24" strokeWidth="2" />
            <circle cx="48" cy="28" r="16" fill="#2a160b" stroke="#f97316" strokeWidth="2" />
            <circle cx="48" cy="25" r="8.5" fill="#140a05" stroke="#fde047" strokeWidth="2" />
            <circle cx="19" cy="14" r="5" fill="#140a05" stroke="#f43f5e" strokeWidth="1.8" />
            <circle cx="77" cy="14" r="5" fill="#140a05" stroke="#f43f5e" strokeWidth="1.8" />
            <circle cx="48" cy="70" r="8" fill="#fef3c7" stroke="#d97706" strokeWidth="1.5" />
            <circle cx="45" cy="67" r="2.2" fill="#ffffff" opacity="0.85" />
          </svg>
        </div>
      )}

      {slug === "minesweeper" && (
        <div className={cn("relative w-22 h-22 rounded-lg bg-slate-900 border border-slate-500/60 p-1.5 shadow-xl grid grid-cols-3 gap-1", compact ? "scale-75" : "scale-100")}>
          {[
            { kind: "num", label: "1", color: "text-sky-400" },
            { kind: "num", label: "2", color: "text-emerald-400" },
            { kind: "flag" },
            { kind: "num", label: "1", color: "text-sky-400" },
            { kind: "mine" },
            { kind: "num", label: "2", color: "text-emerald-400" },
            { kind: "cover" },
            { kind: "num", label: "1", color: "text-sky-400" },
            { kind: "cover" },
          ].map((cell, i) => (
            <div
              key={i}
              className={cn(
                "rounded-[3px] flex items-center justify-center text-[11px] font-bold leading-none",
                cell.kind === "num" && `bg-slate-800 border border-slate-700/80 ${cell.color}`,
                cell.kind === "cover" && "bg-gradient-to-br from-slate-500 to-slate-600 border-t border-l border-slate-300/60 border-b border-r border-slate-900/80",
                cell.kind === "flag" && "bg-gradient-to-br from-slate-500 to-slate-600 border-t border-l border-slate-300/60 border-b border-r border-slate-900/80",
                cell.kind === "mine" && "bg-rose-600 border border-rose-300 shadow-[0_0_8px_rgba(244,63,94,0.75)]"
              )}
            >
              {cell.kind === "num" && cell.label}
              {cell.kind === "flag" && (
                <svg viewBox="0 0 12 12" className="w-3.5 h-3.5">
                  <rect x="3" y="2" width="1.4" height="8.5" fill="#1e293b" />
                  <polygon points="4.2,2 10.5,4.3 4.2,6.6" fill="#fbbf24" />
                </svg>
              )}
              {cell.kind === "mine" && (
                <div className="w-2.5 h-2.5 rounded-full bg-slate-950 ring-2 ring-rose-200/70" />
              )}
            </div>
          ))}
        </div>
      )}

      {slug === "othello" && (
        <div className={cn("relative w-20 h-20 rounded-md bg-[#0f6b3e] border-2 border-[#083820] shadow-2xl grid grid-cols-4 overflow-hidden", compact ? "scale-75" : "scale-100")}>
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} className="border-[0.5px] border-black/30 flex items-center justify-center">
              {(i === 5 || i === 10 || i === 6) && (
                <div className="w-3.5 h-3.5 rounded-full bg-stone-900 border-b-2 border-stone-200/80 shadow" />
              )}
              {(i === 9 || i === 11 || i === 7) && (
                <div className="w-3.5 h-3.5 rounded-full bg-[#faf6ee] border-b-2 border-stone-800/70 shadow" />
              )}
            </div>
          ))}
        </div>
      )}

      {slug === "battleship" && (
        <div className={cn("relative w-22 h-22 rounded-lg bg-[#071c2c] border-2 border-cyan-400/50 p-1.5 shadow-2xl grid grid-cols-4 gap-0.5", compact ? "scale-75" : "scale-100")}>
          {Array.from({ length: 16 }).map((_, i) => {
            const isShip = i === 5 || i === 6 || i === 7;
            const isHit = i === 5 || i === 6;
            const isMiss = i === 1 || i === 14;
            return (
              <div
                key={i}
                className={cn(
                  "rounded-[2px] flex items-center justify-center",
                  isShip ? "bg-slate-400/90" : "bg-cyan-950/80 border border-cyan-500/20"
                )}
              >
                {isHit && <div className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-amber-200 shadow-[0_0_6px_#f43f5e]" />}
                {isMiss && <div className="w-2 h-2 rounded-full bg-slate-100/90" />}
              </div>
            );
          })}
        </div>
      )}

      {slug === "mancala" && (
        <div className={cn("relative w-28 h-14 rounded-full bg-gradient-to-b from-[#8b5a2b] to-[#5e3a18] border-2 border-[#c28e54]/75 shadow-2xl flex items-center justify-between px-1.5 py-1.5 gap-1", compact ? "scale-75" : "scale-100")}>
          <div className="w-5 h-full rounded-full bg-[#2e1a0a]/90 shadow-inner flex flex-col items-center justify-center gap-0.5">
            <div className="w-2 h-2 rounded-full bg-teal-400" />
            <div className="w-2 h-2 rounded-full bg-amber-300" />
            <div className="w-2 h-2 rounded-full bg-rose-400" />
          </div>
          <div className="flex-1 grid grid-cols-3 grid-rows-2 gap-1 h-full">
            {[
              ["bg-sky-400", "bg-amber-300"],
              ["bg-emerald-400", "bg-rose-400"],
              ["bg-violet-400", "bg-teal-300"],
              ["bg-amber-400", "bg-sky-300"],
              ["bg-rose-400", "bg-emerald-300"],
              ["bg-teal-400", "bg-amber-300"],
            ].map((gems, i) => (
              <div key={i} className="rounded-full bg-[#2e1a0a]/90 shadow-inner flex items-center justify-center gap-0.5">
                <div className={cn("w-1.5 h-1.5 rounded-full", gems[0])} />
                <div className={cn("w-1.5 h-1.5 rounded-full", gems[1])} />
              </div>
            ))}
          </div>
          <div className="w-5 h-full rounded-full bg-[#2e1a0a]/90 shadow-inner flex flex-col items-center justify-center gap-0.5">
            <div className="w-2 h-2 rounded-full bg-emerald-400" />
            <div className="w-2 h-2 rounded-full bg-sky-400" />
            <div className="w-2 h-2 rounded-full bg-amber-400" />
          </div>
        </div>
      )}

      {slug === "dominoes" && (
        <div className={cn("relative flex items-center justify-center gap-1.5", compact ? "scale-75" : "scale-100")}>
          <div className="w-10 h-18 rounded-md bg-[#faf6ee] border-b-4 border-stone-300 shadow-2xl -rotate-12 flex flex-col justify-between p-1.5">
            <div className="grid grid-cols-2 gap-1 place-items-center flex-1">
              {[0, 1, 2, 3].map((p) => (
                <span key={p} className="w-1.5 h-1.5 rounded-full bg-stone-900" />
              ))}
            </div>
            <div className="h-px bg-stone-800/70 my-0.5" />
            <div className="flex items-center justify-center flex-1">
              <span className="w-2 h-2 rounded-full bg-rose-700" />
            </div>
          </div>
          <div className="w-18 h-10 rounded-md bg-[#faf6ee] border-b-4 border-stone-300 shadow-2xl rotate-6 flex items-center justify-between p-1.5 -ml-2 mt-4">
            <div className="flex items-center justify-center flex-1">
              <span className="w-2 h-2 rounded-full bg-rose-700" />
            </div>
            <div className="w-px h-full bg-stone-800/70 mx-0.5" />
            <div className="grid grid-cols-3 gap-0.5 place-items-center flex-1">
              {[0, 1, 2, 3, 4, 5].map((p) => (
                <span key={p} className="w-1.5 h-1.5 rounded-full bg-stone-900" />
              ))}
            </div>
          </div>
        </div>
      )}

      {slug === "gomoku" && (
        <div className={cn("relative w-20 h-20 rounded-md bg-[#e0b266] border-2 border-[#8c5e24] shadow-2xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 80 80" className="w-full h-full">
            {[16, 28, 40, 52, 64].map((p) => (
              <React.Fragment key={p}>
                <line x1="12" y1={p} x2="68" y2={p} stroke="#6b4415" strokeWidth="1" opacity="0.7" />
                <line x1={p} y1="12" x2={p} y2="68" stroke="#6b4415" strokeWidth="1" opacity="0.7" />
              </React.Fragment>
            ))}
            {[16, 28, 40, 52, 64].map((p) => (
              <circle key={`b-${p}`} cx={p} cy={p} r="4.8" fill="#18181b" stroke="#fbbf24" strokeWidth="0.9" />
            ))}
            <circle cx="40" cy="28" r="4.8" fill="#fafaf9" stroke="#78716c" strokeWidth="0.8" />
            <circle cx="28" cy="40" r="4.8" fill="#fafaf9" stroke="#78716c" strokeWidth="0.8" />
            <circle cx="52" cy="40" r="4.8" fill="#fafaf9" stroke="#78716c" strokeWidth="0.8" />
          </svg>
        </div>
      )}

      {slug === "chinese-checkers" && (
        <div className={cn("relative w-22 h-22 rounded-full bg-[#2a1c12] border-2 border-[#c28e54]/75 shadow-2xl flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <svg viewBox="0 0 88 88" className="w-full h-full">
            <polygon points="44,8 75,62 13,62" fill="#d9b382" opacity="0.92" />
            <polygon points="44,80 75,26 13,26" fill="#d9b382" opacity="0.92" />
            <polygon points="44,8 54,26 34,26" fill="#ef4444" />
            <polygon points="75,26 65,44 54,26" fill="#facc15" />
            <polygon points="75,62 54,62 65,44" fill="#22c55e" />
            <polygon points="44,80 34,62 54,62" fill="#3b82f6" />
            <polygon points="13,62 23,44 34,62" fill="#a855f7" />
            <polygon points="13,26 34,26 23,44" fill="#f97316" />
            <circle cx="44" cy="44" r="3" fill="#ef4444" stroke="#ffffff" strokeWidth="0.8" />
            <circle cx="44" cy="34" r="2.6" fill="#3b82f6" />
            <circle cx="44" cy="54" r="2.6" fill="#3b82f6" />
          </svg>
        </div>
      )}

      {slug === "yahtzee" && (
        <div className={cn("relative flex flex-col items-center justify-center gap-1", compact ? "scale-75" : "scale-100")}>
          <div className="flex items-center gap-1.5">
            {[-8, 2, 10].map((rot, idx) => (
              <div
                key={`t-${idx}`}
                className="w-7 h-7 rounded-md bg-[#faf6ee] border-b-2 border-stone-300 shadow-lg grid grid-cols-2 gap-0.5 p-1 place-items-center ring-1 ring-amber-300/60"
                style={{ transform: `rotate(${rot}deg)` }}
              >
                {[0, 1, 2, 3, 4, 5].map((p) => (
                  <span key={p} className="w-1 h-1 rounded-full bg-rose-700" />
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {[-5, 7].map((rot, idx) => (
              <div
                key={`b-${idx}`}
                className="w-7 h-7 rounded-md bg-[#faf6ee] border-b-2 border-stone-300 shadow-lg grid grid-cols-2 gap-0.5 p-1 place-items-center ring-1 ring-amber-300/60"
                style={{ transform: `rotate(${rot}deg)` }}
              >
                {[0, 1, 2, 3, 4, 5].map((p) => (
                  <span key={p} className="w-1 h-1 rounded-full bg-rose-700" />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {slug === "2048" && (
        <div className={cn("relative w-22 h-22 rounded-lg bg-[#bbada0] border border-[#8f7a66]/80 p-1.5 shadow-2xl grid grid-cols-2 gap-1.5", compact ? "scale-75" : "scale-100")}>
          {[
            { label: "64", cls: "bg-[#f65e3b] text-white text-xs" },
            { label: "256", cls: "bg-[#edcc61] text-white text-[11px]" },
            { label: "512", cls: "bg-[#edc850] text-white text-[11px]" },
            { label: "2048", cls: "bg-[#edc22e] text-white text-[10px] ring-2 ring-amber-100 shadow-[0_0_10px_#fde047]" },
          ].map((tile) => (
            <div
              key={tile.label}
              className={cn("rounded-md flex items-center justify-center font-extrabold tracking-tight shadow-sm", tile.cls)}
            >
              {tile.label}
            </div>
          ))}
        </div>
      )}

      {slug === "word-guess" && (
        <div className={cn("relative w-28 h-18 rounded-lg bg-[#121216] border border-white/15 p-1.5 shadow-xl flex flex-col justify-center gap-1", compact ? "scale-75" : "scale-100")}>
          {[
            [
              { ch: "P", cls: "bg-zinc-700" },
              { ch: "L", cls: "bg-zinc-700" },
              { ch: "A", cls: "bg-emerald-600" },
              { ch: "T", cls: "bg-zinc-700" },
              { ch: "E", cls: "bg-emerald-600" },
            ],
            [
              { ch: "S", cls: "bg-zinc-700" },
              { ch: "H", cls: "bg-zinc-700" },
              { ch: "A", cls: "bg-emerald-600" },
              { ch: "R", cls: "bg-amber-500" },
              { ch: "E", cls: "bg-emerald-600" },
            ],
            [
              { ch: "C", cls: "bg-emerald-500" },
              { ch: "R", cls: "bg-emerald-500" },
              { ch: "A", cls: "bg-emerald-500" },
              { ch: "N", cls: "bg-emerald-500" },
              { ch: "E", cls: "bg-emerald-500" },
            ],
          ].map((row, ri) => (
            <div key={ri} className="grid grid-cols-5 gap-1">
              {row.map((tile, ci) => (
                <div
                  key={ci}
                  className={cn("h-4.5 rounded-[3px] flex items-center justify-center text-[9px] font-bold text-white leading-none", tile.cls)}
                >
                  {tile.ch}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {slug === "liars-dice" && (
        <div className={cn("relative flex flex-col items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="w-12 h-10 rounded-t-xl rounded-b-sm bg-gradient-to-b from-[#4a2614] to-[#241108] border-2 border-amber-500/60 shadow-2xl -rotate-12 -translate-x-2 flex items-end justify-center pb-1">
            <div className="w-8 h-px border-b border-dashed border-amber-300/60" />
          </div>
          <div className="flex items-center gap-1.5 -mt-2 translate-x-2 z-10">
            <div className="w-6.5 h-6.5 rounded-md bg-[#faf6ee] border-b-2 border-stone-300 shadow-lg flex items-center justify-center -rotate-6">
              <span className="w-2 h-2 rounded-full bg-rose-600" />
            </div>
            <div className="w-6.5 h-6.5 rounded-md bg-[#faf6ee] border-b-2 border-stone-300 shadow-lg grid grid-cols-2 gap-1 p-1.5 place-items-center rotate-8">
              {[0, 1, 2, 3].map((p) => (
                <span key={p} className="w-1 h-1 rounded-full bg-stone-900" />
              ))}
            </div>
            <div className="w-6.5 h-6.5 rounded-md bg-[#faf6ee] border-b-2 border-stone-300 shadow-lg grid grid-cols-2 gap-0.5 p-1 place-items-center -rotate-12">
              {[0, 1, 2, 3].map((p) => (
                <span key={p} className="w-1 h-1 rounded-full bg-stone-900" />
              ))}
            </div>
          </div>
        </div>
      )}

      {slug === "billiards" && (
        <div className={cn("relative w-28 h-18 rounded-lg bg-[#0d6e43] border-4 border-[#5a3218] shadow-2xl overflow-hidden flex items-center justify-center", compact ? "scale-75" : "scale-100")}>
          <div className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-stone-950" />
          <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-stone-950" />
          <div className="absolute -bottom-1 -left-1 w-2.5 h-2.5 rounded-full bg-stone-950" />
          <div className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full bg-stone-950" />
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-8 h-1 rounded-r bg-gradient-to-r from-[#8c5223] via-[#d9a76a] to-[#38bdf8] rotate-6 origin-left shadow" />
          <div className="absolute left-9 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#faf6ee] shadow-md" />
          <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center -space-x-0.5">
            <div className="w-3.5 h-3.5 rounded-full bg-amber-400 shadow" />
            <div className="flex flex-col -space-y-0.5">
              <div className="w-3.5 h-3.5 rounded-full bg-rose-500 shadow" />
              <div className="w-3.5 h-3.5 rounded-full bg-stone-950 shadow flex items-center justify-center">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
              </div>
            </div>
            <div className="flex flex-col -space-y-0.5">
              <div className="w-3.5 h-3.5 rounded-full bg-blue-500 shadow" />
              <div className="w-3.5 h-3.5 rounded-full bg-purple-500 shadow" />
              <div className="w-3.5 h-3.5 rounded-full bg-orange-500 shadow" />
            </div>
          </div>
        </div>
      )}

      <VideoArtwork slug={slug} compact={compact} />
      <ExpansionArtwork slug={slug} compact={compact} />

      {slug === "sudoku" && (
        <div className={cn("relative w-22 h-22 rounded-lg bg-[#101524] border-2 border-[#d9ab4e]/70 p-1 shadow-2xl grid grid-cols-3 gap-0.5", compact ? "scale-75" : "scale-100")}>
          {[
            { v: "5", cls: "bg-[#1b223a] text-[#f5f0e6]" },
            { v: "3", cls: "bg-[#12172a] text-sky-300" },
            { v: "", cls: "bg-[#12172a]" },
            { v: "6", cls: "bg-[#12172a] text-sky-300" },
            { v: "7", cls: "bg-[#d9ab4e]/30 text-amber-200 ring-1 ring-[#f0c975]" },
            { v: "2", cls: "bg-[#1b223a] text-[#f5f0e6]" },
            { v: "", cls: "bg-[#12172a]" },
            { v: "9", cls: "bg-[#1b223a] text-[#f5f0e6]" },
            { v: "8", cls: "bg-[#12172a] text-sky-300" },
          ].map((cell, i) => (
            <div
              key={i}
              className={cn("rounded-[3px] flex items-center justify-center font-mono text-xs font-bold leading-none", cell.cls)}
            >
              {cell.v}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VideoArtwork({ slug, compact }: { slug: GameSlug; compact: boolean }) {
  const scale = compact ? "scale-75" : "scale-100";
  const wrap = cn("relative flex items-center justify-center", scale);

  if (slug === "mesa-runner") {
    return (
      <div className={cn(wrap, "w-32 h-20")}>
        <div className="absolute bottom-2 inset-x-0 h-1 bg-amber-200/70" />
        <div className="absolute left-5 bottom-3 w-9 h-10 rounded-t-full bg-orange-400 border-2 border-orange-700">
          <div className="absolute -top-2 left-1 w-2 h-4 rounded-full bg-orange-400 -rotate-12" />
          <div className="absolute -top-2 right-1 w-2 h-4 rounded-full bg-orange-400 rotate-12" />
          <div className="absolute top-3 left-2 w-1.5 h-1.5 rounded-full bg-slate-900" />
          <div className="absolute top-6 -left-1 right-0 h-1.5 bg-teal-400" />
        </div>
        <div className="absolute right-6 bottom-3 flex items-end gap-1">
          <div className="w-3 h-9 rounded-full bg-green-600" />
          <div className="w-3 h-12 rounded-full bg-green-700" />
        </div>
        <div className="absolute right-14 top-3 w-4 h-4 rounded-full bg-yellow-300 shadow-[0_0_8px_#fde047]" />
      </div>
    );
  }
  if (slug === "cloud-hopper") {
    return (
      <div className={cn(wrap, "w-32 h-20")}>
        <div className="absolute left-1 top-0 w-6 h-8 bg-green-500 border-2 border-green-800 rounded-b" />
        <div className="absolute right-1 bottom-0 w-6 h-9 bg-green-500 border-2 border-green-800 rounded-t" />
        <div className="w-10 h-8 rounded-full bg-yellow-300 border-2 border-amber-700 relative -rotate-12">
          <div className="absolute right-1 top-1 w-3 h-3 rounded-full bg-white">
            <div className="absolute right-0 top-1 w-1.5 h-1.5 rounded-full bg-black" />
          </div>
          <div className="absolute -right-3 top-3 w-0 h-0 border-y-[4px] border-y-transparent border-l-[10px] border-l-orange-500" />
        </div>
      </div>
    );
  }
  if (slug === "jetstream") {
    return (
      <div className={cn(wrap, "w-28 h-20")}>
        <div className="absolute left-3 top-1 bottom-8 w-5 rounded bg-slate-500" />
        <div className="absolute right-3 top-10 bottom-1 w-5 rounded bg-rose-500" />
        <div className="w-10 h-9 rounded-xl bg-sky-300 border-2 border-sky-700 relative">
          <div className="absolute right-1 top-1 w-4 h-3 rounded bg-slate-900" />
          <div className="absolute -left-3 top-1 w-3 h-7 rounded bg-slate-400" />
          <div className="absolute -left-2 top-9 w-2 h-5 bg-orange-400 rounded-b-full" />
        </div>
      </div>
    );
  }
  if (slug === "river-crossing") {
    return (
      <div className={cn(wrap, "flex-col gap-1 w-28")}>
        <div className="w-24 h-4 rounded-full bg-amber-800" />
        <div className="relative w-10 h-9 rounded-full bg-green-500 border-2 border-green-800">
          <div className="absolute -top-1 left-1 w-3 h-3 rounded-full bg-white border border-green-900" />
          <div className="absolute -top-1 right-1 w-3 h-3 rounded-full bg-white border border-green-900" />
        </div>
        <div className="w-12 h-4 rounded bg-red-500" />
      </div>
    );
  }
  if (slug === "tower-stack") {
    return (
      <div className={cn(wrap, "flex-col-reverse gap-0.5")}>
        {["bg-cyan-400 w-20", "bg-sky-400 w-16", "bg-indigo-400 w-14", "bg-violet-400 w-11", "bg-fuchsia-400 w-12 translate-x-5"].map((c) => (
          <div key={c} className={cn("h-3.5 rounded-sm shadow", c)} />
        ))}
      </div>
    );
  }
  if (slug === "bubble-pop") {
    const colors = ["bg-red-500", "bg-blue-500", "bg-green-500", "bg-yellow-400", "bg-purple-500", "bg-orange-500", "bg-red-500"];
    return (
      <div className={cn(wrap, "grid grid-cols-4 gap-0.5")}>
        {colors.map((c, i) => (
          <div key={i} className={cn("w-5 h-5 rounded-full shadow-inner ring-1 ring-white/40", c, i > 3 && "ml-2")} />
        ))}
      </div>
    );
  }
  if (slug === "ridge-glider") {
    return (
      <div className={cn(wrap, "w-28 h-20")}>
        <div className="absolute bottom-0 inset-x-0 h-6 bg-lime-800 rounded-t-[50%]" />
        <div className="absolute right-3 top-2 w-5 h-12 rounded-full border-4 border-yellow-300" />
        <div className="relative -rotate-6">
          <div className="w-20 h-3 rounded-full bg-gradient-to-r from-red-500 via-amber-300 to-red-500" />
          <div className="mx-auto w-3 h-3 rounded-full bg-blue-600" />
        </div>
      </div>
    );
  }
  if (slug === "moonfall") {
    return (
      <div className={cn(wrap, "flex-col w-24")}>
        <div className="relative w-9 h-10 bg-slate-200 rounded-t-full border border-slate-500">
          <div className="absolute top-3 left-3 w-3 h-3 rounded-full bg-sky-400" />
          <div className="absolute -bottom-3 left-0 w-1 h-4 bg-slate-300 -rotate-12" />
          <div className="absolute -bottom-3 right-0 w-1 h-4 bg-slate-300 rotate-12" />
        </div>
        <div className="w-3 h-5 bg-gradient-to-b from-yellow-300 to-orange-500 rounded-b-full" />
        <div className="mt-2 w-16 h-1.5 bg-green-400 shadow-[0_0_8px_#4ade80]" />
      </div>
    );
  }
  if (slug === "neon-circuit") {
    return (
      <div className={cn(wrap, "w-28 h-20 rounded-[50%] border-[10px] border-slate-700 shadow-[0_0_0_2px_#22d3ee,inset_0_0_0_2px_#e879f9]")}>
        <div className="absolute -top-4 w-8 h-4 rounded bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
        <div className="absolute bottom-0 right-2 w-8 h-4 rounded bg-rose-500" />
      </div>
    );
  }
  if (slug === "star-tunnel") {
    return (
      <div className={cn(wrap, "w-20 h-20")}>
        {[20, 15, 10, 5].map((size, i) => (
          <div
            key={size}
            className="absolute rounded-full border-4 border-purple-400"
            style={{ width: size * 4, height: size * 3.4, opacity: 0.35 + i * 0.2, borderStyle: i % 2 ? "dashed" : "solid" }}
          />
        ))}
        <div className="absolute bottom-0 w-0 h-0 border-x-[7px] border-x-transparent border-b-[14px] border-b-cyan-200" />
      </div>
    );
  }
  if (slug === "slice-frenzy") {
    return (
      <div className={cn(wrap, "w-28 h-20")}>
        <div className="absolute left-3 top-3 w-10 h-10 rounded-full bg-green-600 border-4 border-green-800 overflow-hidden">
          <div className="absolute inset-1 rounded-full bg-rose-400" />
        </div>
        <div className="absolute right-4 bottom-2 w-9 h-9 rounded-full bg-orange-500" />
        <div className="absolute inset-x-2 top-1/2 h-1 bg-white rotate-[-25deg] shadow-[0_0_8px_#7dd3fc]" />
        <div className="absolute right-2 top-1 w-7 h-7 rounded-full bg-slate-900 text-red-400 text-xs font-black flex items-center justify-center">!</div>
      </div>
    );
  }
  if (slug === "spiral-drop") {
    return (
      <div className={cn(wrap, "flex-col gap-2")}>
        <div className="w-4 h-4 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9] z-10" />
        {["border-pink-400", "border-violet-400", "border-red-500", "border-sky-400"].map((c, i) => (
          <div key={c} className={cn("-mt-3 w-20 h-6 rounded-[50%] border-[6px] bg-pink-900/40", c, i === 1 && "border-l-transparent")} />
        ))}
        <div className="absolute top-3 bottom-0 w-2 bg-pink-700" />
      </div>
    );
  }
  if (slug === "platform-quest") {
    return (
      <div className={cn(wrap, "w-28 h-20")}>
        <div className="absolute bottom-1 inset-x-0 h-4 bg-amber-800 border-t-4 border-green-400" />
        <div className="absolute left-4 bottom-5 w-5 h-7">
          <div className="w-5 h-3 rounded-t-full bg-red-600" />
          <div className="w-5 h-4 bg-blue-600" />
        </div>
        <div className="absolute left-14 bottom-10 w-12 h-3 bg-amber-600" />
        <div className="absolute right-3 bottom-5 w-1 h-12 bg-slate-200" />
        <div className="absolute right-4 top-3 w-6 h-4 bg-green-500" style={{ clipPath: "polygon(0 0, 100% 50%, 0 100%)" }} />
        <div className="absolute left-16 top-3 w-3 h-3 rounded-full bg-yellow-300" />
      </div>
    );
  }
  if (slug === "cave-climber") {
    return (
      <div className={cn(wrap, "w-24 h-20")}>
        <div className="absolute left-0 inset-y-0 w-3 bg-stone-900" />
        <div className="absolute right-0 inset-y-0 w-3 bg-stone-900" />
        <div className="absolute bottom-2 left-5 w-12 h-2 rounded bg-green-400" />
        <div className="absolute top-7 right-5 w-10 h-2 rounded bg-blue-400" />
        <div className="absolute top-2 left-8 w-4 h-4 rotate-45 bg-cyan-300 shadow-[0_0_8px_#22d3ee]" />
        <div className="relative w-7 h-7 rounded-full bg-amber-400 border-t-4 border-red-500" />
      </div>
    );
  }
  if (slug === "frost-run") {
    return (
      <div className={cn(wrap, "w-28 h-20")}>
        <div className="absolute left-2 bottom-2 w-0 h-0 border-x-[14px] border-x-transparent border-b-[34px] border-b-green-700" />
        <div className="absolute left-4 bottom-[30px] w-0 h-0 border-x-[9px] border-x-transparent border-b-[14px] border-b-white" />
        <div className="relative flex flex-col items-center">
          <div className="w-5 h-5 rounded-full bg-sky-500 border-b-4 border-slate-900" />
          <div className="w-6 h-7 rounded-lg bg-rose-600" />
          <div className="flex gap-1"><div className="w-1 h-6 bg-slate-800" /><div className="w-1 h-6 bg-slate-800" /></div>
        </div>
        <div className="absolute right-3 bottom-3 w-1 h-10 bg-slate-600" />
        <div className="absolute right-4 top-5 w-5 h-4 bg-blue-600" />
      </div>
    );
  }
  if (slug === "garden-defense") {
    return (
      <div className={cn(wrap, "w-32 h-20 rounded-lg overflow-hidden bg-green-700 border border-green-900")}>
        <div className="absolute left-0 top-4 w-20 h-5 bg-amber-700" />
        <div className="absolute left-[60px] top-4 w-5 h-14 bg-amber-700" />
        <div className="absolute left-[60px] bottom-1 w-16 h-5 bg-amber-700" />
        <div className="absolute left-5 bottom-3 w-7 h-7 rounded-full bg-stone-300 border-2 border-stone-600 flex items-center justify-center">
          <div className="w-3 h-3 rounded-full bg-green-600" />
        </div>
        <div className="absolute right-3 top-2 w-7 h-7 rounded-full bg-stone-300 border-2 border-stone-600 flex items-center justify-center">
          <div className="w-3 h-3 rotate-45 bg-sky-300" />
        </div>
        <div className="absolute left-2 top-[15px] w-3 h-3 rounded-full bg-lime-400" />
        <div className="absolute right-1 bottom-1 w-6 h-7 bg-slate-300 border border-slate-600" />
      </div>
    );
  }
  return null;
}
