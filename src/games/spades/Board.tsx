"use client";

import React, { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ShieldAlert, Spade, Trophy } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { CardHand, OpponentHand } from "@/components/playing-cards/CardHand";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { Button } from "@/components/ui/Button";
import {
  SUIT_NAMES,
  SUIT_SYMBOLS,
  type Card,
  type Suit,
} from "@/lib/game-engine/cards";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  getTeamForSeat,
  getTeamSeats,
  SPADES_BAGS_PER_PENALTY,
  SPADES_HAND_SIZE,
  SPADES_PLAYER_COUNT,
  type SpadesAction,
  type SpadesBidAction,
  type SpadesPlayAction,
  type SpadesTeam,
  type SpadesTeamRoundSummary,
  type SpadesView,
  type TrickPlay,
} from "./types";

type SlotPosition = "bottom" | "left" | "top" | "right";

function isBidAction(action: SpadesAction): action is SpadesBidAction {
  return action.type === "bid";
}

function isPlayAction(action: SpadesAction): action is SpadesPlayAction {
  return action.type === "play";
}

function formatBid(bid: number | null): string {
  if (bid === null) return "—";
  if (bid === 0) return "NIL";
  return String(bid);
}

function formatSeatBidWon(
  bid: number | null,
  won: number,
  phase: SpadesView["phase"]
): string {
  if (phase === "bidding") {
    return bid === null ? "Bid: —" : bid === 0 ? "Bid: NIL" : `Bid: ${bid}`;
  }
  if (bid === 0) {
    return `${won} / NIL`;
  }
  return `${won} / ${bid ?? 0}`;
}

function formatTeamBidSummary(
  players: readonly SeatConfig[],
  bids: Record<string, number | null>,
  team: SpadesTeam
): string {
  const [s0, s1] = getTeamSeats(team);
  const b0 = players[s0] ? bids[players[s0].id] : null;
  const b1 = players[s1] ? bids[players[s1].id] : null;
  if (b0 === null && b1 === null) return "—";

  let nonNilSum = 0;
  let nilCount = 0;
  for (const b of [b0, b1]) {
    if (b === 0) nilCount++;
    else if (b !== null) nonNilSum += b;
  }

  if (nilCount === 2) return "2×NIL";
  if (nilCount === 1) {
    return nonNilSum > 0 ? `${nonNilSum}+NIL` : "NIL";
  }
  return String(nonNilSum);
}

function teamTricksTotal(
  players: readonly SeatConfig[],
  tricksWon: Record<string, number>,
  team: SpadesTeam
): number {
  const [s0, s1] = getTeamSeats(team);
  const t0 = players[s0] ? (tricksWon[players[s0].id] ?? 0) : 0;
  const t1 = players[s1] ? (tricksWon[players[s1].id] ?? 0) : 0;
  return t0 + t1;
}

function formatDelta(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

function slotEntryOffset(pos: SlotPosition): { x: number; y: number } {
  switch (pos) {
    case "bottom":
      return { x: 0, y: 28 };
    case "top":
      return { x: 0, y: -28 };
    case "left":
      return { x: -28, y: 0 };
    case "right":
      return { x: 28, y: 0 };
  }
}

interface TeamScorePillProps {
  title: string;
  score: number;
  target: number;
  bidLabel: string;
  won: number;
  bags: number;
  isOwnTeam: boolean;
}

function TeamScorePill({
  title,
  score,
  target,
  bidLabel,
  won,
  bags,
  isOwnTeam,
}: TeamScorePillProps) {
  const bagDanger = bags >= SPADES_BAGS_PER_PENALTY - 3;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-xl px-3 py-1.5 border backdrop-blur-md text-xs",
        isOwnTeam
          ? "bg-slate-200/10 border-slate-300/25 text-slate-100"
          : "bg-black/38 border-white/12 text-slate-200"
      )}
    >
      <span className="font-semibold tracking-tight text-slate-100 flex items-center gap-1.5">
        <span
          className={cn(
            "w-2 h-2 rounded-full",
            isOwnTeam ? "bg-emerald-300" : "bg-slate-400"
          )}
        />
        {title}
      </span>
      <span className="font-mono font-bold text-white">
        {score}
        <span className="text-slate-400 font-normal">/{target}</span>
      </span>
      <span className="hidden sm:inline text-slate-500">•</span>
      <span className="font-mono text-[11px] text-slate-300">
        Bid <strong className="text-slate-100">{bidLabel}</strong>
      </span>
      <span className="font-mono text-[11px] text-slate-300">
        Won <strong className="text-slate-100">{won}</strong>
      </span>
      <span
        className={cn(
          "font-mono text-[11px] flex items-center gap-0.5",
          bagDanger ? "text-amber-300 font-semibold" : "text-slate-300"
        )}
      >
        Bags <strong className={bagDanger ? "text-amber-200" : "text-slate-100"}>{bags}</strong>
      </span>
    </div>
  );
}

interface RoundSummaryColumnProps {
  label: string;
  summary: SpadesTeamRoundSummary;
  targetScore: number;
  isOwnTeam: boolean;
}

function RoundSummaryColumn({
  label,
  summary,
  targetScore,
  isOwnTeam,
}: RoundSummaryColumnProps) {
  return (
    <div
      className={cn(
        "rounded-xl border p-3 flex flex-col gap-1.5 text-xs",
        isOwnTeam
          ? "bg-emerald-950/45 border-slate-300/25"
          : "bg-black/35 border-white/12"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
        <span className="font-semibold text-slate-100">{label}</span>
        <span
          className={cn(
            "font-mono font-bold text-sm",
            summary.totalDelta >= 0 ? "text-emerald-300" : "text-rose-300"
          )}
        >
          {formatDelta(summary.totalDelta)}
        </span>
      </div>

      {summary.teamBid > 0 ? (
        <div className="flex items-center justify-between text-slate-300">
          <span>
            Contract {summary.teamTricks}/{summary.teamBid}{" "}
            <span
              className={cn(
                "text-[10px] uppercase font-semibold px-1 py-0.5 rounded ml-1",
                summary.contractMade
                  ? "bg-emerald-400/15 text-emerald-200"
                  : "bg-rose-400/15 text-rose-200"
              )}
            >
              {summary.contractMade ? "Made" : "Set"}
            </span>
          </span>
          <span
            className={cn(
              "font-mono",
              summary.contractDelta >= 0 ? "text-slate-100" : "text-rose-300"
            )}
          >
            {formatDelta(summary.contractDelta)}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between text-slate-400">
          <span>Contract</span>
          <span className="font-mono">Double Nil</span>
        </div>
      )}

      {summary.nilResults.map((nil) => (
        <div key={nil.playerId} className="flex items-center justify-between text-slate-300">
          <span className="truncate pr-2">
            {nil.name} Nil ({nil.made ? "Made" : `${nil.tricksWon} taken`})
          </span>
          <span
            className={cn(
              "font-mono shrink-0",
              nil.made ? "text-emerald-300" : "text-rose-300"
            )}
          >
            {formatDelta(nil.delta)}
          </span>
        </div>
      ))}

      <div className="flex items-center justify-between text-slate-400">
        <span>
          Bags {summary.bagsAdded > 0 ? `+${summary.bagsAdded} → ` : ""}
          {summary.bagsAfter}/{SPADES_BAGS_PER_PENALTY}
        </span>
        {summary.bagPenalty < 0 ? (
          <span className="font-mono text-amber-300 font-semibold">
            {summary.bagPenalty}
          </span>
        ) : (
          <span className="font-mono text-slate-500">0</span>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-white/10 pt-1.5 mt-0.5 font-mono text-slate-200">
        <span className="text-[11px] text-slate-400">Total</span>
        <span className="font-bold">
          {summary.scoreAfter}
          <span className="text-slate-400 font-normal"> / {targetScore}</span>
        </span>
      </div>
    </div>
  );
}

export default function Board({
  view,
  viewerId,
  isMyTurn,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<SpadesView, SpadesAction>) {
  const speed = settings.animationSpeed;
  const players = view.players;

  const bottomSeatIndex = useMemo(() => {
    const id = viewerId ?? view.viewerId;
    if (!id) return 0;
    const idx = players.findIndex((p) => p.id === id);
    return idx >= 0 ? idx : 0;
  }, [players, viewerId, view.viewerId]);

  const seatByPos: Record<SlotPosition, SeatConfig | undefined> = {
    bottom: players[bottomSeatIndex],
    left: players[(bottomSeatIndex + 1) % SPADES_PLAYER_COUNT],
    top: players[(bottomSeatIndex + 2) % SPADES_PLAYER_COUNT],
    right: players[(bottomSeatIndex + 3) % SPADES_PLAYER_COUNT],
  };

  const myTeam: SpadesTeam = getTeamForSeat(bottomSeatIndex);
  const oppTeam: SpadesTeam = myTeam === 0 ? 1 : 0;
  const effectiveSpectator = isSpectator || !(viewerId ?? view.viewerId);

  const bidActions = useMemo(
    () => legalActions.filter(isBidAction),
    [legalActions]
  );
  const playActions = useMemo(
    () => legalActions.filter(isPlayAction),
    [legalActions]
  );
  const nextHandAction = useMemo(
    () => legalActions.find((a) => a.type === "next_hand") ?? null,
    [legalActions]
  );

  const playableIds = useMemo(() => {
    if (!canAct || !isMyTurn || view.phase !== "playing") return undefined;
    return playActions.map((a) => a.cardId);
  }, [canAct, isMyTurn, view.phase, playActions]);

  const suitCounts = useMemo(() => {
    const counts: Record<Suit, number> = {
      spades: 0,
      hearts: 0,
      clubs: 0,
      diamonds: 0,
    };
    for (const c of view.myHand) {
      counts[c.suit]++;
    }
    return counts;
  }, [view.myHand]);

  const onlySpadesInHand = useMemo(
    () => view.myHand.length > 0 && view.myHand.every((c) => c.suit === "spades"),
    [view.myHand]
  );

  const activeTrickPlays = view.currentTrick;
  const showingLastTrick =
    view.phase === "playing" &&
    activeTrickPlays.length === 0 &&
    view.lastTrick !== null;
  const displayedPlays: readonly TrickPlay[] = showingLastTrick
    ? view.lastTrick!.plays
    : activeTrickPlays;

  const playByPos = useMemo(() => {
    const map: Partial<Record<SlotPosition, TrickPlay>> = {};
    for (const play of displayedPlays) {
      const rel = (play.seatIndex - bottomSeatIndex + SPADES_PLAYER_COUNT) % SPADES_PLAYER_COUNT;
      const pos: SlotPosition =
        rel === 0 ? "bottom" : rel === 1 ? "left" : rel === 2 ? "top" : "right";
      map[pos] = play;
    }
    return map;
  }, [displayedPlays, bottomSeatIndex]);

  const activePlayerName = useMemo(() => {
    const activeId = view.currentPlayerIds[0];
    if (!activeId) return "";
    return players.find((p) => p.id === activeId)?.name ?? "";
  }, [players, view.currentPlayerIds]);

  const lastTrickWinnerName = useMemo(() => {
    if (!view.lastTrick) return "";
    if (view.lastTrick.winnerId === (viewerId ?? view.viewerId)) return "You";
    return players.find((p) => p.id === view.lastTrick!.winnerId)?.name ?? "";
  }, [players, view.lastTrick, viewerId, view.viewerId]);

  function handleCardClick(card: Card) {
    if (!canAct || !isMyTurn || view.phase !== "playing") return;
    const matched = playActions.find((a) => a.cardId === card.id);
    if (matched) onAction(matched);
  }

  function handleBid(amount: number) {
    if (!canAct || !isMyTurn || view.phase !== "bidding") return;
    const matched = bidActions.find((a) => a.amount === amount);
    if (matched) onAction(matched);
  }

  function renderTrickSlot(pos: SlotPosition, gridAreaClass: string) {
    const play = playByPos[pos];
    const isLastWinner =
      showingLastTrick &&
      play !== undefined &&
      view.lastTrick?.winnerId === play.playerId;
    const offset = slotEntryOffset(pos);

    return (
      <div className={cn("flex items-center justify-center", gridAreaClass)}>
        <div className="relative w-14 h-20 sm:w-[72px] sm:h-[104px] rounded-xl border border-dashed border-slate-300/14 bg-black/14 flex items-center justify-center">
          <AnimatePresence mode="wait">
            {play && (
              <motion.div
                key={`${view.handNumber}-${showingLastTrick ? view.trickNumber - 1 : view.trickNumber}-${play.card.id}`}
                initial={{ opacity: 0, x: offset.x, y: offset.y, scale: 0.88 }}
                animate={{
                  opacity: showingLastTrick && !isLastWinner ? 0.55 : 1,
                  x: 0,
                  y: 0,
                  scale: isLastWinner ? 1.04 : 1,
                }}
                exit={{ opacity: 0, scale: 0.86 }}
                transition={{
                  duration: animDuration(speed, 0.22),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={cn(
                  "rounded-xl",
                  isLastWinner && "ring-2 ring-slate-200 shadow-[0_0_24px_rgba(226,232,240,0.4)]"
                )}
              >
                <PlayingCard
                  card={play.card}
                  size="sm"
                  backVariant="obsidian"
                  className="sm:w-[72px] sm:h-[104px]"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  const bottomPlayer = seatByPos.bottom;
  const topPlayer = seatByPos.top;
  const leftPlayer = seatByPos.left;
  const rightPlayer = seatByPos.right;

  const isSeatActive = (seat?: SeatConfig) =>
    Boolean(seat && view.currentPlayerIds.includes(seat.id));
  const isSeatDealer = (seat?: SeatConfig) =>
    Boolean(seat && seat.seatIndex === view.dealerIndex);

  const showMyBidPanel =
    view.phase === "bidding" && canAct && isMyTurn && bidActions.length > 0;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Charcoal-Silver Club Rail */}
      <div
        className={cn(
          "relative w-full max-w-6xl flex-1 min-h-[560px] sm:min-h-[620px] rounded-[28px] sm:rounded-[36px] p-[6px] sm:p-[9px]",
          "bg-gradient-to-b from-slate-600/75 via-zinc-800 to-zinc-950",
          "shadow-[0_24px_64px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(226,232,240,0.3)]"
        )}
      >
        {/* Inner Brushed Silver Trim + Charcoal-Emerald Club Felt */}
        <div
          className={cn(
            "relative w-full h-full rounded-[22px] sm:rounded-[28px] overflow-hidden flex flex-col justify-between felt-club",
            "border border-slate-300/22"
          )}
        >
          {/* Subtle Brushed Silver Oval Rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-7 rounded-[999px] border border-slate-200/12"
          />

          {/* Faint Center Spade Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.045]"
          >
            <Spade className="w-56 h-56 sm:w-72 sm:h-72 text-slate-100 fill-slate-100" />
          </div>

          {/* TOP SCOREBOARD BAR */}
          <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5 sm:px-5 sm:pt-3.5">
            <TeamScorePill
              title={effectiveSpectator ? "Team 1" : "Team 1 (You & Partner)"}
              score={view.teamScores[myTeam]}
              target={view.config.targetScore}
              bidLabel={formatTeamBidSummary(players, view.bids, myTeam)}
              won={teamTricksTotal(players, view.tricksWon, myTeam)}
              bags={view.teamBags[myTeam]}
              isOwnTeam
            />

            <div className="flex items-center gap-2 rounded-full bg-black/42 border border-slate-300/18 px-3 py-1 text-[11px] font-mono text-slate-200 backdrop-blur-md">
              <Spade className="w-3.5 h-3.5 text-slate-300 fill-slate-300/40" />
              <span>Hand {view.handNumber}</span>
              <span className="text-slate-500">•</span>
              <span>
                {view.phase === "bidding"
                  ? "Bidding"
                  : view.phase === "round_end"
                    ? "Scored"
                    : view.phase === "finished"
                      ? "Final"
                      : `Trick ${view.trickNumber}/${SPADES_HAND_SIZE}`}
              </span>
            </div>

            <TeamScorePill
              title={effectiveSpectator ? "Team 2" : "Team 2 (Opponents)"}
              score={view.teamScores[oppTeam]}
              target={view.config.targetScore}
              bidLabel={formatTeamBidSummary(players, view.bids, oppTeam)}
              won={teamTricksTotal(players, view.tricksWon, oppTeam)}
              bags={view.teamBags[oppTeam]}
              isOwnTeam={false}
            />
          </header>

          {/* PARTNER SEAT (TOP) */}
          <div className="relative z-10 flex flex-col items-center gap-1 pt-1 px-3">
            {topPlayer && (
              <>
                <OpponentHand
                  count={view.handCount[topPlayer.id] ?? 0}
                  backVariant="obsidian"
                  maxVisible={7}
                  className="hidden sm:flex scale-90 -mb-1"
                />
                <TableSeat
                  player={topPlayer}
                  isActive={isSeatActive(topPlayer)}
                  isDealer={isSeatDealer(topPlayer)}
                  subtitle={formatSeatBidWon(
                    view.bids[topPlayer.id] ?? null,
                    view.tricksWon[topPlayer.id] ?? 0,
                    view.phase
                  )}
                  compact
                >
                  <span className="ml-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-emerald-300/15 text-emerald-200 border border-emerald-300/30 shrink-0">
                    Partner
                  </span>
                </TableSeat>
              </>
            )}
          </div>

          {/* MIDDLE ROW: LEFT OPPONENT + CENTER ARENA + RIGHT OPPONENT */}
          <div className="relative z-10 flex-1 min-h-0 flex items-center justify-between gap-2 px-2 sm:px-6 my-1">
            {/* Left Opponent */}
            <div className="flex flex-col items-center gap-1.5 w-[108px] sm:w-[152px] shrink-0">
              {leftPlayer && (
                <>
                  <TableSeat
                    player={leftPlayer}
                    isActive={isSeatActive(leftPlayer)}
                    isDealer={isSeatDealer(leftPlayer)}
                    subtitle={formatSeatBidWon(
                      view.bids[leftPlayer.id] ?? null,
                      view.tricksWon[leftPlayer.id] ?? 0,
                      view.phase
                    )}
                    compact
                    className="w-full"
                  />
                  <OpponentHand
                    count={view.handCount[leftPlayer.id] ?? 0}
                    backVariant="obsidian"
                    maxVisible={5}
                    className="scale-75 sm:scale-90"
                  />
                </>
              )}
            </div>

            {/* Center Trick Arena */}
            <div className="relative flex-1 flex flex-col items-center justify-center min-h-[210px] sm:min-h-[250px]">
              {/* Spades Broken + Led Suit Indicators */}
              <div className="flex items-center gap-2 mb-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider border backdrop-blur-sm transition-colors",
                    view.spadesBroken
                      ? "bg-slate-200/18 text-slate-100 border-slate-200/40"
                      : "bg-black/32 text-slate-400 border-white/10"
                  )}
                >
                  <Spade
                    className={cn(
                      "w-3 h-3",
                      view.spadesBroken
                        ? "text-slate-100 fill-slate-100"
                        : "text-slate-500"
                    )}
                  />
                  {view.spadesBroken ? "Spades Broken" : "Spades Locked"}
                </span>

                {view.phase === "playing" && view.ledSuit && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-black/36 text-slate-200 border border-white/15">
                    Lead: {SUIT_SYMBOLS[view.ledSuit]} {SUIT_NAMES[view.ledSuit]}
                  </span>
                )}

                {showingLastTrick && lastTrickWinnerName && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-slate-200/15 text-slate-100 border border-slate-300/25">
                    {lastTrickWinnerName} won last trick
                  </span>
                )}
              </div>

              {/* 4 Directional Card Slots */}
              <div className="relative w-[204px] h-[196px] sm:w-[260px] sm:h-[248px]">
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <Spade className="w-6 h-6 text-slate-200/20 fill-slate-200/10" />
                </div>
                {renderTrickSlot("top", "absolute top-0 left-1/2 -translate-x-1/2")}
                {renderTrickSlot("left", "absolute left-0 top-1/2 -translate-y-1/2")}
                {renderTrickSlot("right", "absolute right-0 top-1/2 -translate-y-1/2")}
                {renderTrickSlot("bottom", "absolute bottom-0 left-1/2 -translate-x-1/2")}
              </div>

              {/* BIDDING OVERLAY */}
              <AnimatePresence>
                {view.phase === "bidding" && (
                  <motion.div
                    key="bidding-panel"
                    initial={{ opacity: 0, scale: 0.94, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: -8 }}
                    transition={{ duration: animDuration(speed, 0.2) }}
                    className="absolute inset-0 flex items-center justify-center p-1"
                  >
                    {showMyBidPanel ? (
                      <div className="w-full max-w-md rounded-2xl bg-zinc-950/88 backdrop-blur-xl border border-slate-300/28 shadow-[0_18px_48px_rgba(0,0,0,0.65)] p-3.5 sm:p-4">
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-100 tracking-tight">
                              Place Your Bid
                            </h3>
                            <p className="text-[11px] text-slate-400">
                              Partner bid:{" "}
                              <span className="font-mono text-slate-200">
                                {formatBid(topPlayer ? (view.bids[topPlayer.id] ?? null) : null)}
                              </span>
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 rounded-lg bg-white/6 border border-white/10 px-2.5 py-1 text-[11px] font-mono text-slate-200">
                            <span className="text-slate-100 font-semibold">
                              {SUIT_SYMBOLS.spades}
                              {suitCounts.spades}
                            </span>
                            <span className="text-rose-300">
                              {SUIT_SYMBOLS.hearts}
                              {suitCounts.hearts}
                            </span>
                            <span className="text-slate-300">
                              {SUIT_SYMBOLS.clubs}
                              {suitCounts.clubs}
                            </span>
                            <span className="text-rose-300">
                              {SUIT_SYMBOLS.diamonds}
                              {suitCounts.diamonds}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-7 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleBid(0)}
                            title="Bid Nil: +100 if you win 0 tricks, -100 otherwise"
                            className="col-span-1 h-9 rounded-lg border border-amber-300/35 bg-amber-400/12 text-amber-200 hover:bg-amber-400/24 hover:border-amber-200/60 font-semibold text-xs transition-colors cursor-pointer"
                          >
                            Nil
                          </button>
                          {Array.from({ length: 13 }, (_, i) => i + 1).map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => handleBid(amt)}
                              className="h-9 rounded-lg border border-slate-300/20 bg-slate-200/10 text-slate-100 hover:bg-slate-200/24 hover:border-slate-200/50 font-mono font-semibold text-xs transition-colors cursor-pointer"
                            >
                              {amt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-full bg-zinc-950/82 backdrop-blur-md border border-slate-300/25 px-4 py-2 text-xs text-slate-200 shadow-lg flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-slate-300 animate-pulse" />
                        Waiting for <strong className="text-white">{activePlayerName}</strong> to bid…
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ROUND END BREAKDOWN OVERLAY */}
              <AnimatePresence>
                {view.phase === "round_end" && view.lastRoundSummary && (
                  <motion.div
                    key="round-end-panel"
                    initial={{ opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={{ duration: animDuration(speed, 0.24) }}
                    className="absolute inset-0 flex items-center justify-center p-1 z-30"
                  >
                    <div className="w-full max-w-lg rounded-2xl bg-zinc-950/92 backdrop-blur-xl border border-slate-300/30 shadow-[0_22px_56px_rgba(0,0,0,0.75)] p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-slate-200" />
                          <h3 className="text-sm font-semibold text-slate-100">
                            Hand {view.lastRoundSummary.handNumber} Breakdown
                          </h3>
                        </div>
                        {(view.lastRoundSummary.teams[0].bagPenalty < 0 ||
                          view.lastRoundSummary.teams[1].bagPenalty < 0) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/30 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            <ShieldAlert className="w-3 h-3" />
                            Sandbag Penalty
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3.5">
                        <RoundSummaryColumn
                          label={effectiveSpectator ? "Team 1" : "Your Team"}
                          summary={view.lastRoundSummary.teams[myTeam]}
                          targetScore={view.config.targetScore}
                          isOwnTeam
                        />
                        <RoundSummaryColumn
                          label={effectiveSpectator ? "Team 2" : "Opponents"}
                          summary={view.lastRoundSummary.teams[oppTeam]}
                          targetScore={view.config.targetScore}
                          isOwnTeam={false}
                        />
                      </div>

                      <div className="flex justify-center">
                        {canAct && nextHandAction ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onAction(nextHandAction)}
                            className="bg-slate-200 text-zinc-950 hover:bg-white font-semibold"
                          >
                            Deal Next Hand
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Waiting to deal the next hand…
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Opponent */}
            <div className="flex flex-col items-center gap-1.5 w-[108px] sm:w-[152px] shrink-0">
              {rightPlayer && (
                <>
                  <TableSeat
                    player={rightPlayer}
                    isActive={isSeatActive(rightPlayer)}
                    isDealer={isSeatDealer(rightPlayer)}
                    subtitle={formatSeatBidWon(
                      view.bids[rightPlayer.id] ?? null,
                      view.tricksWon[rightPlayer.id] ?? 0,
                      view.phase
                    )}
                    compact
                    className="w-full"
                  />
                  <OpponentHand
                    count={view.handCount[rightPlayer.id] ?? 0}
                    backVariant="obsidian"
                    maxVisible={5}
                    className="scale-75 sm:scale-90"
                  />
                </>
              )}
            </div>
          </div>

          {/* BOTTOM: VIEWER SEAT + FANNED HAND */}
          <footer className="relative z-10 flex flex-col items-center pb-2 sm:pb-3 px-2 sm:px-4">
            <div className="flex items-center justify-center gap-3 mb-0.5">
              {bottomPlayer && (
                <TableSeat
                  player={bottomPlayer}
                  isActive={isSeatActive(bottomPlayer)}
                  isDealer={isSeatDealer(bottomPlayer)}
                  subtitle={formatSeatBidWon(
                    view.bids[bottomPlayer.id] ?? null,
                    view.tricksWon[bottomPlayer.id] ?? 0,
                    view.phase
                  )}
                  badge={!effectiveSpectator ? "You" : undefined}
                  compact
                />
              )}
              {view.phase === "playing" && (
                <span className="hidden sm:inline-flex items-center rounded-full bg-black/38 border border-white/12 px-3 py-1 text-[11px] text-slate-300">
                  {canAct && isMyTurn
                    ? view.ledSuit
                      ? `Your turn — follow ${SUIT_NAMES[view.ledSuit]}`
                      : view.spadesBroken || onlySpadesInHand
                        ? "Your turn — lead any card"
                        : "Your turn — lead a non-spade"
                    : `${activePlayerName}'s turn`}
                </span>
              )}
            </div>

            {!effectiveSpectator ? (
              <CardHand
                cards={view.myHand}
                playableIds={playableIds}
                size="md"
                backVariant="obsidian"
                fan
                onCardClick={
                  canAct && isMyTurn && view.phase === "playing"
                    ? handleCardClick
                    : undefined
                }
                className="pt-4 pb-0"
              />
            ) : (
              <div className="py-3">
                <OpponentHand
                  count={bottomPlayer ? (view.handCount[bottomPlayer.id] ?? 0) : 0}
                  backVariant="obsidian"
                  maxVisible={9}
                />
              </div>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
}
