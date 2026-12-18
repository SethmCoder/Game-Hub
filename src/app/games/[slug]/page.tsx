import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { GameArtwork } from "@/components/ui/GameArtwork";
import { GameLauncher } from "@/components/games/GameLauncher";
import { TutorialButton } from "@/components/games/TutorialButton";
import { CATEGORY_BY_ID } from "@/games/categories";
import { GAMES_META, getGameMeta } from "@/games/metadata";
import { cn } from "@/lib/utils";
import { ArrowLeft, Users, Clock, Gauge, Cpu } from "lucide-react";

export function generateStaticParams() {
  return GAMES_META.map((g) => ({ slug: g.slug }));
}

export default async function GameDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = getGameMeta(slug);
  if (!game) notFound();

  const playerLabel =
    game.minPlayers === game.maxPlayers
      ? `${game.minPlayers} ${game.minPlayers === 1 ? "Player" : "Players"}`
      : `${game.minPlayers}–${game.maxPlayers} Players`;

  return (
    <>
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <Link
          href="/games"
          className="inline-flex items-center gap-1.5 text-sm text-[#a9a295] hover:text-[#f5f0e6] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to library
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-3xl overflow-hidden border border-white/12 shadow-2xl">
              <GameArtwork slug={game.slug} className="h-56 sm:h-64 w-full" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                {game.tags.map((t) => {
                  const info = CATEGORY_BY_ID[t];
                  return (
                    <Link
                      key={t}
                      href={`/games?category=${t}`}
                      className={cn(
                        "text-[10px] uppercase tracking-[0.14em] px-2.5 py-0.5 rounded-full border font-semibold hover:opacity-90",
                        info.badgeClass
                      )}
                    >
                      {info.label}
                    </Link>
                  );
                })}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#f5f0e6] mt-2">
                {game.name}
              </h1>
              <p className="text-base text-[#b8b1a5] mt-3 leading-relaxed">{game.description}</p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#15171d] border border-white/8 p-4">
                <Users className="w-4 h-4 text-[#d9ab4e] mb-1.5" />
                <div className="text-[11px] text-[#8d867b] uppercase tracking-wider">Players</div>
                <div className="text-sm font-semibold text-[#f5f0e6] mt-0.5">{playerLabel}</div>
              </div>
              <div className="rounded-2xl bg-[#15171d] border border-white/8 p-4">
                <Clock className="w-4 h-4 text-[#d9ab4e] mb-1.5" />
                <div className="text-[11px] text-[#8d867b] uppercase tracking-wider">Play Time</div>
                <div className="text-sm font-semibold text-[#f5f0e6] mt-0.5">
                  {game.estimatedMinutes}
                </div>
              </div>
              <div className="rounded-2xl bg-[#15171d] border border-white/8 p-4">
                <Gauge className="w-4 h-4 text-[#d9ab4e] mb-1.5" />
                <div className="text-[11px] text-[#8d867b] uppercase tracking-wider">Complexity</div>
                <div className="text-sm font-semibold text-[#f5f0e6] mt-0.5">{game.complexity}</div>
              </div>
            </div>

            <div className="rounded-3xl bg-[#14161c] border border-white/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-[#f5f0e6]">Rules &amp; Guide</h2>
                <TutorialButton meta={game} size="sm" />
              </div>
              <div className="space-y-4 text-sm text-[#cfc8bc] leading-relaxed">
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                    Objective
                  </h3>
                  <p>{game.rules.objective}</p>
                </div>
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                    Setup
                  </h3>
                  <p>{game.rules.setup}</p>
                </div>
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1.5">
                    How to Play
                  </h3>
                  <ol className="list-decimal pl-5 space-y-1.5">
                    {game.rules.gameplay.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                    Winning
                  </h3>
                  <p>{game.rules.winning}</p>
                </div>
                <div className="rounded-2xl bg-black/30 border border-white/8 p-4 flex gap-3">
                  <Cpu className="w-4 h-4 text-[#d9ab4e] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[#f5f0e6]">Computer Opponents</div>
                    <p className="text-xs text-[#a59e92] mt-0.5 leading-relaxed">
                      {game.rules.aiNote}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 lg:sticky lg:top-24">
            <GameLauncher game={game} />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
