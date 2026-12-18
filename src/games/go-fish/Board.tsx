"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Fish, Sparkles, Waves } from "lucide-react";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { CardHand, OpponentHand } from "@/components/playing-cards/CardHand";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { rankPlural, type Card, type Rank } from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type {
  GoFishAction,
  GoFishAskAction,
  GoFishAskLog,
  GoFishPlayerView,
  GoFishView,
} from "./types";

function isAskAction(action: GoFishAction): action is GoFishAskAction {
  return action.type === "ask";
}

function displayPlayerName(
  players: readonly GoFishPlayerView[],
  id: string,
  viewerId: string | null
): string {
  if (viewerId !== null && id === viewerId) return "You";
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function formatAskCallout(
  log: GoFishAskLog,
  players: readonly GoFishPlayerView[],
  viewerId: string | null
): string {
  const asker = displayPlayerName(players, log.askerId, viewerId);
  const target = displayPlayerName(players, log.targetId, viewerId);
  const rankText = rankPlural(log.rank);

  if (log.gotCount > 0) {
    return `${asker} asked ${target} for ${rankText} — got ${log.gotCount}!`;
  }
  if (log.drewMatch) {
    return `${asker} asked ${target} for ${rankText} — Go Fish! Drew a ${log.rank}!`;
  }
  if (log.drewCard) {
    return `${asker} asked ${target} for ${rankText} — Go Fish!`;
  }
  return `${asker} asked ${target} for ${rankText} — none left.`;
}

function BookChips({
  ranks,
  tone = "teal",
}: {
  ranks: readonly Rank[];
  tone?: "teal" | "gold";
}) {
  if (ranks.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 justify-center">
      {ranks.map((rank) => (
        <span
          key={rank}
          className={cn(
            "inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-md text-[10px] font-mono font-bold border shadow-xs",
            tone === "gold"
              ? "bg-amber-300/20 text-amber-100 border-amber-300/45"
              : "bg-cyan-300/15 text-cyan-100 border-cyan-300/30"
          )}
        >
          {rank}
        </span>
      ))}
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
}: GameBoardProps<GoFishView, GoFishAction>) {
  const [selectedRank, setSelectedRank] = useState<Rank | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  const effectiveViewerId = isSpectator ? null : (viewerId ?? view.viewerId);
  const activeTurn = isMyTurn && canAct && view.phase === "playing";

  const askActions = useMemo(
    () => legalActions.filter(isAskAction),
    [legalActions]
  );
  const canDrawRefill = useMemo(
    () => legalActions.some((a) => a.type === "draw_refill"),
    [legalActions]
  );

  const askableTargetIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const action of askActions) {
      if (!seen.has(action.targetId)) {
        seen.add(action.targetId);
        ids.push(action.targetId);
      }
    }
    return ids;
  }, [askActions]);

  const askableRanks = useMemo(() => {
    const set = new Set<Rank>();
    for (const action of askActions) {
      set.add(action.rank);
    }
    return set;
  }, [askActions]);

  // Order opponents clockwise relative to the viewer
  const { viewerSeat, opponents } = useMemo(() => {
    if (effectiveViewerId === null) {
      return { viewerSeat: null, opponents: view.players };
    }
    const idx = view.players.findIndex((p) => p.id === effectiveViewerId);
    if (idx === -1) {
      return { viewerSeat: null, opponents: view.players };
    }
    const ordered: GoFishPlayerView[] = [];
    for (let i = 1; i < view.players.length; i++) {
      ordered.push(view.players[(idx + i) % view.players.length]);
    }
    return { viewerSeat: view.players[idx], opponents: ordered };
  }, [effectiveViewerId, view.players]);

  // Derive valid selections without cascading setState calls in effects
  const effectiveRank: Rank | null =
    activeTurn && selectedRank !== null && askableRanks.has(selectedRank)
      ? selectedRank
      : null;

  const effectiveTargetId: string | null = useMemo(() => {
    if (!activeTurn || askableTargetIds.length === 0) return null;
    if (
      selectedTargetId !== null &&
      askableTargetIds.includes(selectedTargetId)
    ) {
      return selectedTargetId;
    }
    // Auto-select the sole askable opponent (e.g. 2-player games)
    if (askableTargetIds.length === 1) {
      return askableTargetIds[0];
    }
    return null;
  }, [activeTurn, askableTargetIds, selectedTargetId]);

  const selectedCardIds = useMemo(() => {
    if (effectiveRank === null) return [];
    return view.myHand
      .filter((card) => card.rank === effectiveRank)
      .map((card) => card.id);
  }, [effectiveRank, view.myHand]);

  const matchedAction = useMemo(() => {
    if (!activeTurn || effectiveRank === null || effectiveTargetId === null) {
      return null;
    }
    return (
      askActions.find(
        (a) => a.rank === effectiveRank && a.targetId === effectiveTargetId
      ) ?? null
    );
  }, [activeTurn, askActions, effectiveRank, effectiveTargetId]);

  const recentLogs = useMemo(
    () => [...view.askHistory].reverse().slice(0, 30),
    [view.askHistory]
  );

  const lastAsk = view.lastAsk;
  const didSomeoneFish = lastAsk !== null && lastAsk.gotCount === 0 && lastAsk.drewCard;
  const pondPulseKey = lastAsk ? `fish-${lastAsk.id}-${lastAsk.drewCard}` : "fish-init";
  const currentPlayerName = view.currentPlayerId
    ? displayPlayerName(view.players, view.currentPlayerId, effectiveViewerId)
    : null;

  const targetPlayerName = effectiveTargetId
    ? displayPlayerName(view.players, effectiveTargetId, effectiveViewerId)
    : null;

  const calloutDuration = animDuration(settings.animationSpeed, 0.28);

  function handleCardClick(card: Card) {
    if (!activeTurn || !askableRanks.has(card.rank)) return;
    setSelectedRank((prev) => (prev === card.rank ? null : card.rank));
  }

  function handleSelectTarget(targetId: string) {
    if (!activeTurn || !askableTargetIds.includes(targetId)) return;
    setSelectedTargetId((prev) => (prev === targetId ? null : targetId));
  }

  function handleSubmitAsk() {
    if (!matchedAction) return;
    onAction(matchedAction);
    setSelectedRank(null);
  }

  function handleDrawRefill() {
    if (!activeTurn || !canDrawRefill) return;
    onAction({ type: "draw_refill" });
  }

  const viewerBooks = viewerSeat?.books ?? [];
  const selectedRankCount = selectedCardIds.length;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Coastal Teal-Slate Parlor Table with Soft Wooden Border Rail */}
      <div
        className={cn(
          "relative w-full max-w-6xl flex-1 min-h-[540px] sm:min-h-[600px] rounded-[28px] sm:rounded-[38px] p-[6px] sm:p-[10px]",
          "bg-gradient-to-b from-[#6e4c35] via-[#4f3423] to-[#3a2518]",
          "shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,232,200,0.28)]"
        )}
      >
        {/* Inner Brass Trim + Felt Surface */}
        <div
          className={cn(
            "relative w-full h-full rounded-[22px] sm:rounded-[28px] overflow-hidden flex flex-col justify-between",
            "bg-[radial-gradient(ellipse_at_50%_40%,rgba(28,116,138,0.88)_0%,rgba(14,62,78,0.96)_54%,rgba(7,31,42,1)_100%)]",
            "border border-[#e5c587]/25 table-rail"
          )}
        >
          {/* Subtle Coastal Wave-Dot Motif */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.09] pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern
                id="go-fish-wave-dots"
                width="48"
                height="24"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 0 12 Q 12 4 24 12 T 48 12"
                  fill="none"
                  stroke="#99e2f2"
                  strokeWidth="1"
                  strokeDasharray="2 5"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="19" r="0.9" fill="#99e2f2" />
                <circle cx="36" cy="5" r="0.9" fill="#99e2f2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#go-fish-wave-dots)" />
          </svg>

          {/* Soft ambient oval rim glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-8 rounded-[999px] border border-cyan-200/10"
          />

          {/* TOP: Opponents */}
          <section
            aria-label="Opponents"
            className="relative z-10 w-full px-3 pt-3 sm:px-6 sm:pt-4"
          >
            <div className="flex flex-wrap items-start justify-center gap-2.5 sm:gap-5">
              {opponents.map((opp) => {
                const isOppTurn = view.currentPlayerId === opp.id;
                const isTargetable = activeTurn && askableTargetIds.includes(opp.id);
                const isSelectedTarget = effectiveTargetId === opp.id;
                const cardWord = opp.handCount === 1 ? "card" : "cards";

                return (
                  <motion.div
                    key={opp.id}
                    layout
                    whileHover={isTargetable ? { y: -3 } : undefined}
                    whileTap={isTargetable ? { scale: 0.98 } : undefined}
                    onClick={isTargetable ? () => handleSelectTarget(opp.id) : undefined}
                    onKeyDown={
                      isTargetable
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectTarget(opp.id);
                            }
                          }
                        : undefined
                    }
                    role={isTargetable ? "button" : undefined}
                    tabIndex={isTargetable ? 0 : undefined}
                    aria-pressed={isTargetable ? isSelectedTarget : undefined}
                    aria-label={
                      isTargetable
                        ? `Select ${opp.name} as ask target (${opp.handCount} ${cardWord}, ${opp.bookCount} books)`
                        : `${opp.name}: ${opp.handCount} ${cardWord}, ${opp.bookCount} books`
                    }
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-2xl p-1.5 sm:p-2 transition-all duration-150",
                      isTargetable && "cursor-pointer",
                      isSelectedTarget
                        ? "bg-cyan-300/16 ring-2 ring-[#67c7d8] shadow-[0_0_24px_rgba(103,199,216,0.35)]"
                        : isTargetable
                          ? "hover:bg-white/6 hover:ring-1 hover:ring-cyan-200/40"
                          : "",
                      opp.handCount === 0 && view.phase === "playing" && "opacity-75"
                    )}
                  >
                    <TableSeat
                      player={opp}
                      isActive={isOppTurn}
                      compact
                      subtitle={`${opp.handCount} ${cardWord}`}
                      badge={isSelectedTarget ? "Target" : undefined}
                      className={cn(
                        "bg-[#081d26]/78",
                        isSelectedTarget && "border-[#67c7d8]/80"
                      )}
                    >
                      <span
                        title={`${opp.bookCount} completed ${opp.bookCount === 1 ? "book" : "books"}`}
                        className="ml-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-cyan-300/15 border border-cyan-300/30 text-[10px] font-mono font-semibold text-cyan-100 shrink-0"
                      >
                        <BookOpen className="w-2.5 h-2.5 text-cyan-200" />
                        {opp.bookCount}
                      </span>
                    </TableSeat>

                    {opp.handCount > 0 ? (
                      <OpponentHand
                        count={opp.handCount}
                        backVariant="navy"
                        maxVisible={6}
                        className="mt-0.5"
                      />
                    ) : (
                      <span className="h-14 flex items-center text-[10px] uppercase tracking-wider text-cyan-100/45 font-medium">
                        Empty hand
                      </span>
                    )}

                    <BookChips ranks={opp.books} tone="teal" />
                  </motion.div>
                );
              })}
            </div>
          </section>

          {/* CENTER: Pond Deck + Live Callout + Compact Ask Log */}
          <section className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row items-center justify-center gap-3 sm:gap-5 px-3 sm:px-6 py-2">
            {/* Fishing Pond */}
            <div className="relative flex flex-col items-center justify-center shrink-0">
              <div className="relative">
                {/* Pulsing coastal ripple when someone fishes or refill is ready */}
                <AnimatePresence>
                  {(didSomeoneFish || (activeTurn && canDrawRefill)) && (
                    <motion.div
                      key={pondPulseKey}
                      initial={{ opacity: 0.75, scale: 0.9 }}
                      animate={{
                        opacity: activeTurn && canDrawRefill ? [0.25, 0.7, 0.25] : [0.75, 0],
                        scale: activeTurn && canDrawRefill ? [0.98, 1.18, 0.98] : [0.95, 1.48],
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        duration: animDuration(settings.animationSpeed, activeTurn && canDrawRefill ? 1.8 : 0.95),
                        repeat: activeTurn && canDrawRefill ? Infinity : 1,
                        ease: "easeOut",
                      }}
                      className="pointer-events-none absolute -inset-3 rounded-2xl border-2 border-[#67c7d8]/80 shadow-[0_0_28px_rgba(103,199,216,0.55)]"
                    />
                  )}
                </AnimatePresence>

                <CardDeck
                  count={view.pondCount}
                  label={activeTurn && canDrawRefill ? "Tap to Fish" : "Fishing Pond"}
                  size="md"
                  backVariant="navy"
                  clickable={activeTurn && canDrawRefill}
                  onClick={handleDrawRefill}
                />
              </div>

              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#071c25]/70 border border-cyan-200/15 text-[10px] font-mono text-cyan-100/80">
                <Waves className="w-3 h-3 text-[#67c7d8]" />
                <span>{view.totalBooks}/13 books</span>
              </div>
            </div>

            {/* Live Callout + Ask Log Column */}
            <div className="w-full max-w-md flex flex-col gap-2 min-w-0">
              {/* Animated Live Callout Banner */}
              <div className="min-h-[54px] flex items-center justify-center">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={
                      view.result
                        ? "game-over"
                        : lastAsk
                          ? `callout-${lastAsk.id}`
                          : "callout-start"
                    }
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={{ duration: calloutDuration, ease: "easeOut" }}
                    className={cn(
                      "w-full rounded-2xl px-3.5 py-2.5 border backdrop-blur-md shadow-lg text-center",
                      view.result
                        ? "bg-amber-400/18 border-amber-300/50 text-amber-50"
                        : lastAsk && lastAsk.gotCount > 0
                          ? "bg-emerald-500/16 border-emerald-300/40 text-emerald-50"
                          : lastAsk && lastAsk.drewMatch
                            ? "bg-amber-400/16 border-amber-300/40 text-amber-50"
                            : "bg-[#071d26]/78 border-cyan-200/22 text-[#f5f0e6]"
                    )}
                  >
                    <p className="text-xs sm:text-sm font-medium leading-snug">
                      {view.result
                        ? view.result.summary
                        : lastAsk
                          ? formatAskCallout(lastAsk, view.players, effectiveViewerId)
                          : activeTurn
                            ? "Select a card rank below and tap an opponent to ask."
                            : view.statusText}
                    </p>

                    {view.lastBooksCompleted.length > 0 && !view.result && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                        {view.lastBooksCompleted.map((notice, idx) => (
                          <span
                            key={`${notice.playerId}-${notice.rank}-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-300/20 border border-amber-300/45 text-[10px] font-semibold text-amber-100"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                            {displayPlayerName(view.players, notice.playerId, effectiveViewerId)}: Book of{" "}
                            {rankPlural(notice.rank)}!
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Compact Scrollable Ask Log */}
              <div className="rounded-2xl bg-[#061820]/65 border border-cyan-200/14 backdrop-blur-sm overflow-hidden">
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/8">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-cyan-100/70">
                    Table Log
                  </span>
                  <span className="text-[10px] font-mono text-cyan-100/50">
                    {view.askHistory.length} {view.askHistory.length === 1 ? "ask" : "asks"}
                  </span>
                </div>
                <div className="max-h-20 sm:max-h-28 overflow-y-auto px-2.5 py-1.5 space-y-1">
                  {recentLogs.length === 0 ? (
                    <p className="text-[11px] text-cyan-100/45 text-center py-2">
                      No requests yet — listen closely to remember ranks!
                    </p>
                  ) : (
                    recentLogs.map((entry) => {
                      const asker = displayPlayerName(view.players, entry.askerId, effectiveViewerId);
                      const target = displayPlayerName(view.players, entry.targetId, effectiveViewerId);
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 text-[11px] leading-tight py-0.5 px-1.5 rounded-lg bg-white/[0.03]"
                        >
                          <div className="min-w-0 truncate text-cyan-50/90">
                            <span className="font-mono text-[9px] text-cyan-200/45 mr-1.5">
                              #{entry.turn}
                            </span>
                            <span className="font-medium">{asker}</span>
                            <span className="text-cyan-200/50 mx-1">→</span>
                            <span>{target}</span>
                            <span className="text-cyan-200/50 mx-1">·</span>
                            <span className="font-semibold text-cyan-100">
                              {rankPlural(entry.rank)}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-semibold border",
                              entry.gotCount > 0
                                ? "bg-emerald-400/15 text-emerald-200 border-emerald-300/30"
                                : entry.drewMatch
                                  ? "bg-amber-400/15 text-amber-200 border-amber-300/30"
                                  : "bg-cyan-400/12 text-cyan-200/85 border-cyan-300/20"
                            )}
                          >
                            {entry.gotCount > 0
                              ? `+${entry.gotCount}`
                              : entry.drewMatch
                                ? `Drew ${entry.rank}!`
                                : entry.drewCard
                                  ? "Go Fish"
                                  : "None"}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* BOTTOM: Viewer Books, Contextual Action Bar, Fanned Hand */}
          <section className="relative z-10 w-full px-3 pb-3 sm:px-6 sm:pb-4 flex flex-col items-center gap-2">
            {/* Viewer Info + Completed Books Row */}
            {viewerSeat && (
              <div className="w-full max-w-4xl flex flex-wrap items-center justify-center sm:justify-between gap-2 px-2">
                <div className="flex items-center gap-2">
                  <TableSeat
                    player={viewerSeat}
                    isActive={view.currentPlayerId === viewerSeat.id}
                    compact
                    subtitle={`${view.myHand.length} ${view.myHand.length === 1 ? "card" : "cards"}`}
                    className="bg-[#071c25]/80"
                  />
                </div>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#071c25]/70 border border-amber-200/20">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-100">
                    <BookOpen className="w-3.5 h-3.5 text-amber-300" />
                    Your Books ({viewerBooks.length})
                  </span>
                  {viewerBooks.length > 0 ? (
                    <BookChips ranks={viewerBooks} tone="gold" />
                  ) : (
                    <span className="text-[11px] text-cyan-100/45">None yet</span>
                  )}
                </div>
              </div>
            )}

            {/* Contextual Action Bar */}
            {viewerSeat && view.phase === "playing" && (
              <div className="w-full max-w-3xl flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-[#071c25]/78 border border-cyan-200/18 backdrop-blur-md px-3 py-2 shadow-lg">
                {activeTurn ? (
                  canDrawRefill && askActions.length === 0 ? (
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-cyan-100/85">
                        All opponents are out of cards.
                      </span>
                      <Button size="sm" onClick={handleDrawRefill}>
                        <Fish className="w-3.5 h-3.5" />
                        Fish from Pond
                      </Button>
                    </div>
                  ) : (
                    <>
                      {/* Quick opponent pills when not yet selected or multiple opponents */}
                      {askableTargetIds.length > 1 && (
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-wider text-cyan-100/55 mr-0.5">
                            Ask:
                          </span>
                          {askableTargetIds.map((tid) => {
                            const selected = effectiveTargetId === tid;
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => handleSelectTarget(tid)}
                                className={cn(
                                  "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer",
                                  selected
                                    ? "bg-[#67c7d8]/25 text-white border-[#67c7d8]"
                                    : "bg-white/6 text-cyan-100/80 border-white/12 hover:bg-white/12 hover:text-white"
                                )}
                              >
                                {displayPlayerName(view.players, tid, effectiveViewerId)}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <Button
                        size="sm"
                        disabled={!matchedAction}
                        onClick={handleSubmitAsk}
                        className="min-w-[180px]"
                      >
                        <Fish className="w-3.5 h-3.5" />
                        {targetPlayerName && effectiveRank
                          ? `Ask ${targetPlayerName} for ${rankPlural(effectiveRank)}`
                          : targetPlayerName
                            ? `Pick a rank to ask ${targetPlayerName}`
                            : effectiveRank
                              ? `Pick an opponent for ${rankPlural(effectiveRank)}`
                              : "Select target & rank"}
                      </Button>

                      {effectiveRank && selectedRankCount > 0 && (
                        <span className="text-[11px] font-mono text-amber-200/90">
                          Holding {selectedRankCount}
                        </span>
                      )}
                    </>
                  )
                ) : (
                  <div className="flex items-center gap-2 py-0.5 text-xs text-cyan-100/80">
                    <span className="w-2 h-2 rounded-full bg-[#67c7d8] animate-pulse" />
                    <span>
                      {currentPlayerName
                        ? `Waiting for ${currentPlayerName}…`
                        : view.statusText}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Spectator Note */}
            {!viewerSeat && view.phase === "playing" && (
              <div className="px-3.5 py-1.5 rounded-full bg-[#071c25]/75 border border-cyan-200/18 text-xs text-cyan-100/80">
                Spectating — {view.statusText}
              </div>
            )}

            {/* Viewer's Fanned CardHand */}
            {viewerSeat && (
              <div className="w-full flex justify-center min-h-[126px] sm:min-h-[138px]">
                {view.myHand.length > 0 ? (
                  <CardHand
                    cards={view.myHand}
                    selectedIds={selectedCardIds}
                    size="md"
                    backVariant="navy"
                    fan
                    onCardClick={
                      activeTurn && askActions.length > 0
                        ? handleCardClick
                        : undefined
                    }
                  />
                ) : (
                  <div className="flex items-center justify-center text-xs text-cyan-100/50 italic">
                    {view.phase === "finished"
                      ? "Game complete."
                      : "Your hand is empty."}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
