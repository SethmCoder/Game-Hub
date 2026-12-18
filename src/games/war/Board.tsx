"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flame, Pause, Play, ShieldAlert, Swords, Trophy } from "lucide-react";
import { PlayingCard, type CardBackVariant } from "@/components/playing-cards/PlayingCard";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import { cardLabel, type Card } from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  TOTAL_DECK_CARDS,
  type WarAction,
  type WarPlayerView,
  type WarView,
} from "./types";

const UNLIMITED_THRESHOLD = 9999;

function warBannerLabel(depth: number): string {
  if (depth <= 1) return "WAR!";
  if (depth === 2) return "DOUBLE WAR!";
  if (depth === 3) return "TRIPLE WAR!";
  return `${depth}× WAR!`;
}

interface WarFaceDownStackProps {
  count: number;
  backVariant: CardBackVariant;
  align: "left" | "right";
  label?: string;
}

function WarFaceDownStack({
  count,
  backVariant,
  align,
  label,
}: WarFaceDownStackProps) {
  if (count <= 0) return null;
  const visible = Math.min(count, 3);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.78, x: align === "left" ? 18 : -18 }}
      animate={{ opacity: 1, scale: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.78 }}
      transition={{ type: "spring", stiffness: 360, damping: 26 }}
      className="flex flex-col items-center gap-1 select-none"
    >
      <div
        className="relative h-14 sm:h-20"
        style={{
          width: `calc(${visible === 1 ? "2.5rem" : `${40 + (visible - 1) * 14}px`})`,
        }}
      >
        {Array.from({ length: visible }).map((_, idx) => (
          <div
            key={idx}
            className="absolute top-0"
            style={{
              left: `${idx * 14}px`,
              transform: `rotate(${(idx - (visible - 1) / 2) * 5}deg)`,
              zIndex: idx + 1,
            }}
          >
            <PlayingCard
              faceDown
              size="xs"
              backVariant={backVariant}
              className="sm:w-12 sm:h-[68px] sm:rounded-lg"
            />
          </div>
        ))}
        <span className="absolute -bottom-1.5 -right-1.5 z-10 px-1.5 py-0.5 rounded-full bg-[#0d0e11]/95 border border-[#d9ab4e]/60 text-[10px] font-mono font-bold text-[#f4c761] shadow">
          ×{count}
        </span>
      </div>
      {label && (
        <span className="text-[9px] uppercase tracking-widest text-amber-200/75 font-semibold">
          {label}
        </span>
      )}
    </motion.div>
  );
}

interface ArenaCardSlotProps {
  card: Card | null;
  backVariant: CardBackVariant;
  isTop: boolean;
  isWinner: boolean;
  isTie: boolean;
  hasCommitted: boolean;
  showWaitingBack: boolean;
  animationKey: string;
  durationScale: number;
  faceDownCount: number;
  warStakeLabel?: string;
}

function ArenaCardSlot({
  card,
  backVariant,
  isTop,
  isWinner,
  isTie,
  hasCommitted,
  showWaitingBack,
  animationKey,
  durationScale,
  faceDownCount,
  warStakeLabel,
}: ArenaCardSlotProps) {
  return (
    <div className="relative flex items-center justify-center gap-3 sm:gap-5 min-h-[116px] sm:min-h-[130px]">
      {/* Face-down war stake stack (left of card on desktop) */}
      <div className="w-[74px] sm:w-[92px] flex justify-end">
        <AnimatePresence mode="popLayout">
          {faceDownCount > 0 && (
            <WarFaceDownStack
              key={`stack-${animationKey}-${faceDownCount}`}
              count={faceDownCount}
              backVariant={backVariant}
              align="left"
              label={warStakeLabel}
            />
          )}
        </AnimatePresence>
      </div>

      {/* Main face-up clash slot */}
      <div className="relative flex items-center justify-center w-[72px] h-[104px] sm:w-20 sm:h-[114px]">
        {/* Winner golden glow halo */}
        <AnimatePresence>
          {isWinner && card && (
            <motion.div
              key={`halo-${animationKey}`}
              initial={{ opacity: 0, scale: 0.72 }}
              animate={{
                opacity: [0.65, 1, 0.7],
                scale: [1.08, 1.22, 1.12],
              }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{
                duration: 1.4,
                repeat: Infinity,
                ease: "easeInOut",
              }}
              className="absolute -inset-3 rounded-2xl pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle, rgba(244,199,97,0.58) 0%, rgba(217,171,78,0.22) 52%, transparent 76%)",
                filter: "blur(6px)",
              }}
            />
          )}
        </AnimatePresence>

        {/* Tie crimson glow halo */}
        <AnimatePresence>
          {isTie && card && (
            <motion.div
              key={`tie-halo-${animationKey}`}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{
                opacity: [0.55, 0.95, 0.55],
                scale: [1.05, 1.18, 1.05],
              }}
              exit={{ opacity: 0 }}
              transition={{
                duration: 0.95,
                repeat: Infinity,
                ease: "easeInOut",
              }}
              className="absolute -inset-3 rounded-2xl pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle, rgba(239,68,68,0.52) 0%, rgba(185,28,28,0.2) 55%, transparent 78%)",
                filter: "blur(6px)",
              }}
            />
          )}
        </AnimatePresence>

        {/* Empty embossed table slot */}
        <div
          className={cn(
            "absolute inset-0 rounded-xl border border-dashed flex items-center justify-center transition-colors",
            hasCommitted
              ? "border-[#f4c761]/55 bg-[#f4c761]/8"
              : "border-[#e3b768]/25 bg-black/20"
          )}
        >
          {!card && !showWaitingBack && (
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#e3b768]/40 font-semibold">
              {hasCommitted ? "Ready" : "Slot"}
            </span>
          )}
        </div>

        {/* Slammed-in battle card */}
        <AnimatePresence mode="popLayout">
          {card ? (
            <motion.div
              key={animationKey}
              initial={{
                opacity: 0,
                y: isTop ? -44 : 44,
                scale: 1.18,
                rotate: isTop ? -7 : 7,
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: isWinner ? 1.04 : 1,
                rotate: 0,
              }}
              exit={{
                opacity: 0,
                y: isTop ? -18 : 18,
                scale: 0.84,
              }}
              transition={{
                type: "spring",
                stiffness: 420 / durationScale,
                damping: 26,
                mass: 0.9,
              }}
              className={cn(
                "relative z-10 rounded-xl",
                isWinner &&
                  "ring-2 ring-[#f4c761] shadow-[0_0_28px_rgba(244,199,97,0.55)]",
                isTie &&
                  "ring-2 ring-rose-400 shadow-[0_0_24px_rgba(244,63,94,0.5)]"
              )}
            >
              <PlayingCard
                card={card}
                size="md"
                backVariant={backVariant}
              />
            </motion.div>
          ) : showWaitingBack ? (
            <motion.div
              key={`waiting-${backVariant}`}
              initial={{ opacity: 0, y: isTop ? -26 : 26, scale: 0.92 }}
              animate={{ opacity: 0.92, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className="relative z-10"
            >
              <PlayingCard faceDown size="md" backVariant={backVariant} />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Winner crown badge */}
        <AnimatePresence>
          {isWinner && card && (
            <motion.span
              key={`crown-${animationKey}`}
              initial={{ opacity: 0, scale: 0.4, y: isTop ? 8 : -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ type: "spring", stiffness: 460, damping: 22 }}
              className={cn(
                "absolute left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d9ab4e] text-[#14110b] text-[9px] font-bold uppercase tracking-wider shadow-md border border-[#fff2cf]/70 whitespace-nowrap",
                isTop ? "-top-3" : "-bottom-3"
              )}
            >
              <Trophy className="w-2.5 h-2.5" />
              Won
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {/* Right balance spacer / committed status pill */}
      <div className="w-[74px] sm:w-[92px] flex justify-start">
        <AnimatePresence>
          {hasCommitted && (
            <motion.span
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d9ab4e]/18 border border-[#f4c761]/45 text-[10px] font-semibold uppercase tracking-wider text-[#f4c761] whitespace-nowrap"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#f4c761] animate-pulse" />
              Ready
            </motion.span>
          )}
        </AnimatePresence>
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
  isLocalMultiplayer = false,
}: GameBoardProps<WarView, WarAction>) {
  const [autoPlay, setAutoPlay] = useState(false);

  const effectiveViewerId = isSpectator ? null : (viewerId ?? view.viewerId);

  const { bottomPlayer, topPlayer } = useMemo<{
    bottomPlayer: WarPlayerView | null;
    topPlayer: WarPlayerView | null;
  }>(() => {
    if (view.players.length < 2) {
      return { bottomPlayer: view.players[0] ?? null, topPlayer: null };
    }
    const viewerIdx = effectiveViewerId
      ? view.players.findIndex((p) => p.id === effectiveViewerId)
      : -1;
    const bottomIdx = viewerIdx === -1 ? 0 : viewerIdx;
    const topIdx = bottomIdx === 0 ? 1 : 0;
    return {
      bottomPlayer: view.players[bottomIdx],
      topPlayer: view.players[topIdx],
    };
  }, [view.players, effectiveViewerId]);

  const hasFlipAction = useMemo(
    () => legalActions.some((action) => action.type === "flip"),
    [legalActions]
  );

  const isFinished = view.phase === "finished" || view.result !== null;
  const isWarPhase = view.phase === "war";
  const canFlip = !isSpectator && !isFinished && isMyTurn && canAct && hasFlipAction;
  const viewerCommitted = Boolean(bottomPlayer?.hasCommitted && !isFinished);
  const autoPlayAllowed = !isSpectator && !isLocalMultiplayer && !isFinished;

  // Disable auto-play automatically when the game ends
  useEffect(() => {
    if (isFinished && autoPlay) {
      setAutoPlay(false);
    }
  }, [isFinished, autoPlay]);

  const handleFlip = useCallback(() => {
    if (!canFlip) return;
    onAction({ type: "flip" });
  }, [canFlip, onAction]);

  // Keep latest flip state accessible inside the auto-play interval
  const canFlipRef = useRef(canFlip);
  const onActionRef = useRef(onAction);
  const stateKeyRef = useRef("");
  const lastAutoKeyRef = useRef("");

  const currentStateKey = `${view.battleNumber}:${view.phase}:${view.committedPlayerIds.join(",")}`;
  canFlipRef.current = canFlip;
  onActionRef.current = onAction;
  stateKeyRef.current = currentStateKey;

  useEffect(() => {
    if (!autoPlay || !autoPlayAllowed) {
      lastAutoKeyRef.current = "";
      return;
    }

    const intervalMs = Math.round(animDuration(settings.animationSpeed, 760));
    const timer = setInterval(() => {
      if (!canFlipRef.current) return;
      if (lastAutoKeyRef.current === stateKeyRef.current) return;
      lastAutoKeyRef.current = stateKeyRef.current;
      onActionRef.current({ type: "flip" });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [autoPlay, autoPlayAllowed, settings.animationSpeed]);

  // Spacebar shortcut to flip when not typing or focusing a button
  useEffect(() => {
    if (!canFlip) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space" && e.key !== " ") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleFlip();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canFlip, handleFlip]);

  if (!bottomPlayer || !topPlayer) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players to take their seats...
      </div>
    );
  }

  const last = view.lastBattle;
  const bottomCard = last
    ? bottomPlayer.seatSlot === 0
      ? last.p0Card
      : last.p1Card
    : null;
  const topCard = last
    ? topPlayer.seatSlot === 0
      ? last.p0Card
      : last.p1Card
    : null;

  const bottomFaceDown = last
    ? bottomPlayer.seatSlot === 0
      ? last.p0FaceDownCount
      : last.p1FaceDownCount
    : 0;
  const topFaceDown = last
    ? topPlayer.seatSlot === 0
      ? last.p0FaceDownCount
      : last.p1FaceDownCount
    : 0;

  const isTieBattle = Boolean(
    last && last.winnerId === null && last.p0Card && last.p1Card
  );
  const bottomWonLast = Boolean(last && last.winnerId === bottomPlayer.id);
  const topWonLast = Boolean(last && last.winnerId === topPlayer.id);

  const bottomOutForWar = isWarPhase && bottomPlayer.deckCount === 0;
  const topOutForWar = isWarPhase && topPlayer.deckCount === 0;

  const displayPotCount =
    view.warPotCount > 0 ? view.warPotCount : (last?.potSize ?? 0);

  // Tug-of-war proportions
  const topCount = isFinished && view.result
    ? (view.result.scores[topPlayer.id] ?? topPlayer.deckCount)
    : topPlayer.deckCount;
  const bottomCount = isFinished && view.result
    ? (view.result.scores[bottomPlayer.id] ?? bottomPlayer.deckCount)
    : bottomPlayer.deckCount;
  const potCount = isFinished ? 0 : view.warPotCount;
  const barTotal = Math.max(1, topCount + bottomCount + potCount, TOTAL_DECK_CARDS);
  const bottomPct = (bottomCount / barTotal) * 100;
  const potPct = (potCount / barTotal) * 100;
  const topPct = (topCount / barTotal) * 100;

  const durationScale = animDuration(settings.animationSpeed, 1);
  const isUnlimited = view.maxBattles >= UNLIMITED_THRESHOLD;
  const battleCounterText = isUnlimited
    ? `Battle ${view.battleNumber}`
    : view.battleNumber > view.maxBattles
      ? `Battle ${view.maxBattles} / ${view.maxBattles} · OT`
      : `Battle ${view.battleNumber} / ${view.maxBattles}`;

  const topSeatBadge = topWonLast && !isFinished
    ? "Winner"
    : topOutForWar
      ? "No Cards"
      : topPlayer.hasCommitted && !isFinished
        ? "Ready"
        : undefined;

  const bottomSeatBadge = bottomWonLast && !isFinished
    ? "Winner"
    : bottomOutForWar
      ? "No Cards"
      : bottomPlayer.hasCommitted && !isFinished
        ? "Ready"
        : isLocalMultiplayer && canFlip
          ? "Your Turn"
          : undefined;

  let clashOutcomePill: string | null = null;
  if (last) {
    if (isTieBattle && bottomCard) {
      clashOutcomePill = `Tied ${bottomCard.rank}s`;
    } else if (last.winnerId) {
      const winnerName =
        last.winnerId === bottomPlayer.id ? bottomPlayer.name : topPlayer.name;
      const wCard = last.winnerId === bottomPlayer.id ? bottomCard : topCard;
      const lCard = last.winnerId === bottomPlayer.id ? topCard : bottomCard;
      clashOutcomePill =
        wCard && lCard
          ? `${cardLabel(wCard)} beats ${cardLabel(lCard)}`
          : `${winnerName} wins`;
    }
  }

  const flipButtonLabel = (() => {
    if (isFinished) return "Match Complete";
    if (viewerCommitted) return "Waiting for Opponent…";
    if (isWarPhase) {
      if (bottomOutForWar) return "Concede War";
      return isLocalMultiplayer
        ? `Go to War! (${bottomPlayer.name})`
        : "Go to War!";
    }
    return isLocalMultiplayer
      ? `Flip Card (${bottomPlayer.name})`
      : "Flip Card";
  })();

  const cardAnimKey = last ? `b${last.battleNumber}` : "empty";

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col justify-between overflow-hidden px-3 py-3 sm:px-6 sm:py-4 select-none">
      {/* Vintage crimson (top) & navy (bottom) parlor cloth split */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "linear-gradient(180deg, rgba(102, 22, 34, 0.72) 0%, rgba(62, 16, 26, 0.42) 44%, rgba(16, 22, 42, 0.15) 50%, rgba(20, 36, 68, 0.48) 56%, rgba(15, 29, 58, 0.78) 100%)",
        }}
      />
      {/* Warm parlor overhead lamp vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 68% 58% at 50% 50%, rgba(227, 183, 104, 0.09) 0%, rgba(0, 0, 0, 0.42) 100%)",
        }}
      />
      {/* Subtle brass inner parlor frame */}
      <div className="absolute inset-2.5 sm:inset-4 rounded-3xl border border-[#e3b768]/16 pointer-events-none table-rail" />

      {/* ─── TOP HUD: Battle Counter + Tug-of-War Bar ─── */}
      <div className="relative z-10 w-full max-w-xl mx-auto flex flex-col items-center gap-1.5 pt-0.5">
        <div className="flex items-center gap-2.5 flex-wrap justify-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-[#e3b768]/35 text-[11px] sm:text-xs font-mono font-semibold text-[#f5e6c4] shadow">
            <Swords className="w-3.5 h-3.5 text-[#e3b768]" />
            {battleCounterText}
          </span>
          {view.warsFought > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-950/70 border border-rose-400/35 text-[10px] sm:text-[11px] font-mono font-semibold text-rose-200">
              <Flame className="w-3 h-3 text-rose-400" />
              {view.warsFought} {view.warsFought === 1 ? "War" : "Wars"}
            </span>
          )}
        </div>

        {/* Tug-of-war card count bar */}
        <div className="w-full max-w-md flex items-center gap-2.5 px-1">
          <div className="flex items-baseline gap-1 min-w-[60px] justify-end">
            <span className="text-xs sm:text-sm font-mono font-bold text-[#93c5fd]">
              {bottomCount}
            </span>
            <span className="text-[10px] text-white/55 truncate max-w-[44px] hidden sm:inline">
              {bottomPlayer.name}
            </span>
          </div>

          <div className="relative flex-1 h-2.5 sm:h-3 rounded-full bg-black/60 border border-[#e3b768]/30 overflow-hidden flex shadow-inner">
            <motion.div
              className="h-full bg-gradient-to-r from-[#1d4ed8] via-[#2563eb] to-[#60a5fa]"
              initial={false}
              animate={{ width: `${bottomPct}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
            />
            {potPct > 0 && (
              <motion.div
                className="h-full bg-gradient-to-r from-[#d9ab4e] to-[#f4c761]"
                initial={false}
                animate={{ width: `${potPct}%` }}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
              />
            )}
            <motion.div
              className="h-full bg-gradient-to-r from-[#f87171] via-[#dc2626] to-[#991b1b]"
              initial={false}
              animate={{ width: `${topPct}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
            />
            {/* Center 26-26 brass tick mark */}
            <div className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-[#fff2cf]/70 pointer-events-none" />
          </div>

          <div className="flex items-baseline gap-1 min-w-[60px]">
            <span className="text-xs sm:text-sm font-mono font-bold text-[#fca5a5]">
              {topCount}
            </span>
            <span className="text-[10px] text-white/55 truncate max-w-[44px] hidden sm:inline">
              {topPlayer.name}
            </span>
          </div>
        </div>
      </div>

      {/* ─── MAIN DUEL COLUMN ─── */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-2xl mx-auto flex flex-col items-center justify-evenly gap-1 py-1">
        {/* TOP SEAT: Opponent + Crimson Deck */}
        <div className="w-full flex items-center justify-center gap-4 sm:gap-7">
          <TableSeat
            player={topPlayer}
            isActive={
              !isFinished && view.currentPlayerIds.includes(topPlayer.id)
            }
            subtitle={`${topPlayer.deckCount} ${topPlayer.deckCount === 1 ? "card" : "cards"}`}
            badge={topSeatBadge}
            compact
          />
          <CardDeck
            count={topPlayer.deckCount}
            label=""
            size="sm"
            backVariant="crimson"
          />
        </div>

        {/* CENTER ARENA: Opposing Cards + Brass Divider */}
        <div className="relative w-full flex flex-col items-center justify-center py-1">
          {/* Opponent's Card Slot */}
          <ArenaCardSlot
            card={topCard}
            backVariant="crimson"
            isTop
            isWinner={topWonLast}
            isTie={isTieBattle}
            hasCommitted={topPlayer.hasCommitted && !isFinished}
            showWaitingBack={!topCard && topPlayer.hasCommitted && !isFinished}
            animationKey={`top-${cardAnimKey}-${topCard?.id ?? "none"}`}
            durationScale={durationScale}
            faceDownCount={topFaceDown}
            warStakeLabel={last?.wasWar ? "Staked" : undefined}
          />

          {/* Brass Center Divider Line + War / Pot Pills */}
          <div className="relative w-full flex items-center justify-center my-1.5 sm:my-2 min-h-[32px]">
            <div
              className="w-full h-px"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, rgba(227,183,104,0.28) 15%, rgba(244,199,97,0.85) 50%, rgba(227,183,104,0.28) 85%, transparent 100%)",
              }}
            />

            <div className="absolute inset-0 flex items-center justify-center gap-2 px-2">
              <AnimatePresence mode="wait">
                {isWarPhase ? (
                  <motion.div
                    key={`war-badge-${view.warDepth}`}
                    initial={{ scale: 0.45, rotate: -8, opacity: 0 }}
                    animate={{
                      scale: [1, 1.08, 1],
                      rotate: 0,
                      opacity: 1,
                    }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={{
                      scale: { duration: 0.9, repeat: Infinity, ease: "easeInOut" },
                      default: { type: "spring", stiffness: 460, damping: 20 },
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#991b1b] border border-[#f4c761] text-[#fff8e7] text-xs sm:text-sm font-display font-extrabold tracking-widest uppercase shadow-[0_0_24px_rgba(220,38,38,0.7)]"
                  >
                    <Flame className="w-3.5 h-3.5 text-[#f4c761] fill-[#f4c761]" />
                    {warBannerLabel(view.warDepth)}
                    <Flame className="w-3.5 h-3.5 text-[#f4c761] fill-[#f4c761]" />
                  </motion.div>
                ) : clashOutcomePill ? (
                  <motion.span
                    key={`outcome-${cardAnimKey}`}
                    initial={{ opacity: 0, y: 4, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="px-3 py-0.5 rounded-full bg-[#111522]/92 border border-[#e3b768]/45 text-[11px] font-medium text-[#f5e6c4] shadow whitespace-nowrap"
                  >
                    {clashOutcomePill}
                  </motion.span>
                ) : (
                  <motion.span
                    key="vs-diamond"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="px-2.5 py-0.5 rounded-full bg-[#101422]/90 border border-[#e3b768]/40 text-[10px] font-display font-bold tracking-[0.22em] text-[#e3b768] uppercase shadow"
                  >
                    VS
                  </motion.span>
                )}
              </AnimatePresence>

              {/* Pot pill */}
              <AnimatePresence>
                {displayPotCount > 0 && (
                  <motion.span
                    key={`pot-${displayPotCount}-${isWarPhase ? "live" : cardAnimKey}`}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-mono font-semibold border shadow whitespace-nowrap",
                      isWarPhase
                        ? "bg-[#d9ab4e] text-[#14110b] border-[#fff2cf]/80"
                        : "bg-black/65 text-[#f4c761] border-[#e3b768]/35"
                    )}
                  >
                    Pot: {displayPotCount} {displayPotCount === 1 ? "card" : "cards"}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Viewer's Card Slot */}
          <ArenaCardSlot
            card={bottomCard}
            backVariant="navy"
            isTop={false}
            isWinner={bottomWonLast}
            isTie={isTieBattle}
            hasCommitted={bottomPlayer.hasCommitted && !isFinished}
            showWaitingBack={
              !bottomCard && bottomPlayer.hasCommitted && !isFinished
            }
            animationKey={`bot-${cardAnimKey}-${bottomCard?.id ?? "none"}`}
            durationScale={durationScale}
            faceDownCount={bottomFaceDown}
            warStakeLabel={last?.wasWar ? "Staked" : undefined}
          />

          {/* Subtle shortage warning during war */}
          <AnimatePresence>
            {isWarPhase && (bottomOutForWar || topOutForWar) && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/85 border border-rose-400/50 text-[11px] text-rose-100"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                {bottomOutForWar
                  ? `${bottomPlayer.name} has no cards left for war — flipping concedes the pot.`
                  : `${topPlayer.name} has no cards left for war!`}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* BOTTOM SEAT: Viewer + Navy Deck + Action Controls */}
        <div className="w-full flex flex-col items-center gap-2.5 pb-0.5">
          <div className="flex items-center justify-center gap-4 sm:gap-7">
            <CardDeck
              count={bottomPlayer.deckCount}
              label={canFlip ? "Click to flip" : ""}
              size="sm"
              backVariant="navy"
              clickable={canFlip}
              onClick={handleFlip}
            />
            <TableSeat
              player={bottomPlayer}
              isActive={
                !isFinished && view.currentPlayerIds.includes(bottomPlayer.id)
              }
              subtitle={`${bottomPlayer.deckCount} ${bottomPlayer.deckCount === 1 ? "card" : "cards"}`}
              badge={bottomSeatBadge}
              compact
            />
          </div>

          {!isSpectator && (
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <Button
                variant={isWarPhase ? "danger" : "primary"}
                size="lg"
                disabled={!canFlip}
                onClick={handleFlip}
                className={cn(
                  "min-w-[176px] sm:min-w-[208px] font-semibold tracking-wide",
                  isWarPhase &&
                    canFlip &&
                    "ring-2 ring-[#f4c761]/80 shadow-[0_0_24px_rgba(220,38,38,0.55)]",
                  !isWarPhase &&
                    canFlip &&
                    "shadow-[0_0_22px_rgba(217,171,78,0.35)]"
                )}
              >
                {isWarPhase ? (
                  <Flame className="w-4 h-4" />
                ) : (
                  <Swords className="w-4 h-4" />
                )}
                {flipButtonLabel}
              </Button>

              {autoPlayAllowed && (
                <Button
                  variant={autoPlay ? "secondary" : "outline"}
                  size="lg"
                  onClick={() => setAutoPlay((prev) => !prev)}
                  className={cn(
                    "min-w-[124px] text-sm",
                    autoPlay &&
                      "border-[#f4c761]/70 bg-[#d9ab4e]/20 text-[#f4c761] hover:bg-[#d9ab4e]/28"
                  )}
                >
                  {autoPlay ? (
                    <>
                      <Pause className="w-4 h-4" />
                      Stop Auto
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Auto-Play
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
