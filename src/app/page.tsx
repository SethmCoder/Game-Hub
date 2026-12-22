import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { GameCard } from "@/components/ui/GameCard";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { HomeDynamicSections, QuickJoinForm } from "@/components/home/HomeDynamicSections";
import { GAMES_META } from "@/games/metadata";
import { CATEGORY_LIST } from "@/games/categories";
import { ArrowRight, Users, Globe, Cpu, ShieldCheck, GraduationCap } from "lucide-react";

export default function HomePage() {
  const featured = GAMES_META.filter((g) => g.featured);

  return (
    <>
      <Navbar />
      <main className="flex-1 pb-20">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-white/8">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(217,171,78,0.14),_transparent_58%)] pointer-events-none" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#d9ab4e]/12 border border-[#d9ab4e]/30 text-xs font-medium text-[#f0c975]">
                <span>101 Games</span>
                <span className="text-[#d9ab4e]/50">&bull;</span>
                <span>Interactive Tutorials</span>
                <span className="text-[#d9ab4e]/50">&bull;</span>
                <span>Arcade &amp; Tabletop</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-[#f5f0e6] leading-[1.06]">
                Pull up a chair at the digital{" "}
                <span className="text-[#e2b85e] italic">game table.</span>
              </h1>
              <p className="text-base sm:text-lg text-[#b3aca0] max-w-xl leading-relaxed">
                Play 101 games—from Texas Hold&apos;em, Hearts, Mahjong, Chess, Othello, and
                8-Ball Pool to 60fps Pinball, Tetris, Pac-Maze, Air Hockey, and Yahtzee—each
                complete with an interactive tutorial.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/games"
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-xl bg-[#d9ab4e] text-[#14110b] font-semibold hover:bg-[#e6bc67] transition-colors shadow-lg shadow-amber-950/30"
                >
                  Browse All Games
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/lobby"
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-[#f5f0e6] font-medium transition-colors"
                >
                  <Globe className="w-4 h-4 text-[#d9ab4e]" />
                  Public Lobby
                </Link>
              </div>

              <div className="pt-2">
                <p className="text-xs uppercase tracking-[0.16em] text-[#8d867b] font-semibold mb-2">
                  Have an invite code?
                </p>
                <QuickJoinForm />
              </div>
            </div>

            {/* Tactile Mini-Table Collage */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
              <Link href="/games/poker" className="group col-span-2 rounded-2xl overflow-hidden border border-white/12 shadow-2xl">
                <GameArtwork slug="poker" className="h-40 sm:h-44 group-hover:scale-[1.02] transition-transform" />
              </Link>
              <Link href="/games/mahjong" className="group rounded-2xl overflow-hidden border border-white/12 shadow-xl">
                <GameArtwork slug="mahjong" className="h-32 sm:h-36 group-hover:scale-[1.03] transition-transform" />
              </Link>
              <Link href="/games/chess" className="group rounded-2xl overflow-hidden border border-white/12 shadow-xl">
                <GameArtwork slug="chess" className="h-32 sm:h-36 group-hover:scale-[1.03] transition-transform" />
              </Link>
              <Link href="/games/pinball" className="group rounded-2xl overflow-hidden border border-white/12 shadow-xl">
                <GameArtwork slug="pinball" className="h-28 sm:h-32 group-hover:scale-[1.03] transition-transform" />
              </Link>
              <Link href="/games/baccarat" className="group rounded-2xl overflow-hidden border border-white/12 shadow-xl">
                <GameArtwork slug="baccarat" className="h-28 sm:h-32 group-hover:scale-[1.03] transition-transform" />
              </Link>
            </div>
          </div>
        </section>

        {/* Continue Playing & Recently Played (client localStorage) */}
        <HomeDynamicSections />

        {/* Featured Games */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16">
          <div className="flex items-end justify-between mb-6 gap-4">
            <div>
              <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
                House Favorites
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#f5f0e6] mt-1">
                Featured Tables
              </h2>
            </div>
            <Link
              href="/games"
              className="text-sm font-medium text-[#d9ab4e] hover:text-[#f0c975] inline-flex items-center gap-1"
            >
              View all 101
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featured.map((game) => (
              <GameCard key={game.slug} game={game} />
            ))}
          </div>
        </section>

        {/* Play With Friends / Join a Game Callouts */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-3xl bg-gradient-to-br from-[#191d26] to-[#12141a] border border-white/10 p-7 flex flex-col justify-between gap-5">
            <div>
              <div className="w-11 h-11 rounded-2xl bg-[#d9ab4e]/15 border border-[#d9ab4e]/30 text-[#d9ab4e] flex items-center justify-center mb-4">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-display text-2xl font-semibold text-[#f5f0e6]">
                Play with Friends
              </h3>
              <p className="text-sm text-[#a9a295] mt-2 leading-relaxed max-w-md">
                Open a private room in any multiplayer game, share the 6-character code or invite
                link, configure stakes or rules, and fill spare seats with local AI opponents. Or
                pass one device around the couch with private hand shields.
              </p>
            </div>
            <div className="flex gap-3">
              <Link
                href="/lobby?create=1"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#d9ab4e] text-[#14110b] text-sm font-semibold hover:bg-[#e6bc67]"
              >
                Create Private Room
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="rounded-3xl bg-gradient-to-br from-[#16201e] to-[#111517] border border-white/10 p-7 flex flex-col justify-between gap-5">
            <div>
              <div className="w-11 h-11 rounded-2xl bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center mb-4">
                <Globe className="w-5 h-5" />
              </div>
              <h3 className="font-display text-2xl font-semibold text-[#f5f0e6]">
                Join a Public Match
              </h3>
              <p className="text-sm text-[#a9a295] mt-2 leading-relaxed max-w-md">
                Browse open tables with live seat counts or queue into quick matchmaking. Every
                online move is validated server-side, and opponents&apos; private cards never leave
                the server.
              </p>
            </div>
            <div className="flex gap-3">
              <Link
                href="/lobby"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-[#f5f0e6] text-sm font-medium"
              >
                Open Matchmaking Lobby
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Browse by Category Shelves */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 space-y-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs uppercase tracking-[0.18em] text-[#a9a295] font-semibold">
                Browse by Genre
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#f5f0e6] mt-1">
                Every Table &amp; Cabinet in the House
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_LIST.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/games?category=${cat.id}`}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-white/6 hover:bg-white/12 border border-white/10 text-[#e8e2d6] transition-colors"
                >
                  {cat.shortLabel}
                </Link>
              ))}
            </div>
          </div>

          {CATEGORY_LIST.map((cat) => {
            const items = GAMES_META.filter(
              (g) => g.category === cat.id || (g.slug === "parlor-rush" && g.tags.includes(cat.id))
            );
            if (items.length === 0) return null;
            return (
              <div key={cat.id} className="space-y-4">
                <div className="flex items-end justify-between gap-4 border-b border-white/8 pb-3">
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#f5f0e6]">
                      {cat.label}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#9d968a] mt-0.5">{cat.description}</p>
                  </div>
                  <Link
                    href={`/games?category=${cat.id}`}
                    className="text-xs sm:text-sm font-medium text-[#d9ab4e] hover:text-[#f0c975] inline-flex items-center gap-1 shrink-0"
                  >
                    See all
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {items.map((game) => (
                    <GameCard key={game.slug} game={game} />
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        {/* Architecture Highlights */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="rounded-2xl bg-[#13151b] border border-white/8 p-5">
            <Cpu className="w-5 h-5 text-[#d9ab4e] mb-2.5" />
            <h4 className="font-semibold text-[#f5f0e6]">Local Algorithmic AI</h4>
            <p className="text-[#9d968a] mt-1 leading-relaxed">
              Stockfish 17 WASM for Chess, Monte Carlo equity for Poker, shanten efficiency for
              Mahjong, and alpha-beta search across three fair difficulty tiers.
            </p>
          </div>
          <div className="rounded-2xl bg-[#13151b] border border-white/8 p-5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 mb-2.5" />
            <h4 className="font-semibold text-[#f5f0e6]">Fair Hidden Information</h4>
            <p className="text-[#9d968a] mt-1 leading-relaxed">
              Authoritative game states remain server-only in online matches. Clients and AI
              opponents only ever receive sanitized, seat-scoped views.
            </p>
          </div>
          <div className="rounded-2xl bg-[#13151b] border border-white/8 p-5">
            <GraduationCap className="w-5 h-5 text-sky-400 mb-2.5" />
            <h4 className="font-semibold text-[#f5f0e6]">Built-In Tutorials</h4>
            <p className="text-[#9d968a] mt-1 leading-relaxed">
              Every single game includes an illustrated walkthrough with key bindings, scoring
              tables, and quick-check questions—open it anytime from the top bar.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
