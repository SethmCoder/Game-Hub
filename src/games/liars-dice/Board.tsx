"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Minus,
  Plus,
  ShieldCheck,
  Skull,
  Sparkles,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { GameBoardProps } from "@/lib/game-engine/types";
import { playSound } from "@/lib/game-engine/sound";
import { cn } from "@/lib/utils";
import { isBidHigher, isMatchingDie } from "./engine";
import {
  STARTING_DICE,
  type LiarsAction,
  type LiarsBid,
  type LiarsView,
} from "./types";

const PIP_POSITIONS: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function DieFaceSvg({
  value,
  className,
  accentAce = true,
  lightPips = false,
}: {
  value: number;
  className?: string;
  accentAce?: boolean;
  lightPips?: boolean;
}) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  return (
    <svg viewBox="0 0 100 100" className={className}>
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={value === 1 ? 12.5 : 9.4}
          fill={
            value === 1 && accentAce
              ? lightPips
                ? "#fde68a"
                : "#991b1b"
              : lightPips
                ? "#f5f0e6"
                : "#1f150e"
          }
        />
      ))}
    </svg>
  );
}

function TavernCupIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 32" fill="none" className={className}>
      <path
        d="M8 6L28 6L31 27C31.2 28.6 29.9 30 28.3 30H7.7C6.1 30 4.8 28.6 5 27L8 6Z"
        fill="url(#cupGrad)"
        stroke="#d9ab4e"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />
      <ellipse cx="18" cy="6" rx="10" ry="3" fill="#2a160b" stroke="#d9ab4e" strokeOpacity="0.7" strokeWidth="1.5" />
      <defs>
        <linearGradient id="cupGrad" x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6b3a1e" />
          <stop offset="1" stopColor="#2e160a" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function getMinimumLegalBid(
  currentBid: LiarsBid | null,
  totalDice: number
): { quantity: number; face: number } | null {
  if (!currentBid) return { quantity: 1, face: 2 };
  if (currentBid.face < 6) {
    return { quantity: currentBid.quantity, face: currentBid.face + 1 };
  }
  if (currentBid.quantity < totalDice) {
    return { quantity: currentBid.quantity + 1, face: 1 };
  }
  return null;
}

export default function LiarsDiceBoard({
  view,
  viewerId,
  canAct,
  onAction,
  settings,
}: GameBoardProps<LiarsView, LiarsAction>) {
  const [bidQty, setBidQty] = useState<number>(1);
  const [bidFace, setBidFace] = useState<number>(2);
  const [hideMyDice, setHideMyDice] = useState<boolean>(false);

  const activePlayer = view.players[view.currentPlayerIndex];
  const me = view.players.find((p) => p.id === viewerId) ?? view.players[0];
  const opponents = view.players.filter((p) => p.id !== me?.id);
  const minBid = getMinimumLegalBid(view.currentBid, view.totalDiceInPlay);
  const minQty = minBid?.quantity ?? null;
  const minFace = minBid?.face ?? null;

  // Sync stepper defaults to the lowest legal bid whenever the table bid updates
  useEffect(() => {
    if (minQty !== null && minFace !== null) {
      setBidQty(minQty);
      setBidFace(minFace);
    }
  }, [minQty, minFace, view.round]);

  // Reset peek toggle on round start or viewer change
  useEffect(() => {
    setHideMyDice(false);
  }, [view.round, viewerId]);

  const isMyBiddingTurn = canAct && view.phase === "bidding";
  const canRaise =
    isMyBiddingTurn &&
    minBid !== null &&
    bidQty >= 1 &&
    bidQty <= view.totalDiceInPlay &&
    isBidHigher(bidQty, bidFace, view.currentBid);
  const canCallLiar = isMyBiddingTurn && view.currentBid !== null;
  const canAdvanceRound = canAct && view.phase === "round_end";

  function handleQtyChange(delta: number) {
    const minQ = minBid?.quantity ?? 1;
    const nextQty = Math.max(minQ, Math.min(view.totalDiceInPlay, bidQty + delta));
    setBidQty(nextQty);
    if (!isBidHigher(nextQty, bidFace, view.currentBid) && view.currentBid) {
      setBidFace(Math.min(6, view.currentBid.face + 1));
    }
    playSound("tick", settings.soundEnabled);
  }

  function handleFaceSelect(face: number) {
    if (!isBidHigher(bidQty, face, view.currentBid)) {
      const bumped = (view.currentBid?.quantity ?? 0) + 1;
      if (bumped <= view.totalDiceInPlay) {
        setBidQty(bumped);
        setBidFace(face);
        playSound("tick", settings.soundEnabled);
      }
      return;
    }
    setBidFace(face);
    playSound("tick", settings.soundEnabled);
  }

  const reveal = view.lastReveal;
  const currentBidder = view.currentBid
    ? view.players.find((p) => p.id === view.currentBid?.playerId)
    : null;
  const recentHistory = view.bidHistory.slice(-4);
  const acesAreWild = view.currentBid ? view.currentBid.face !== 1 : bidFace !== 1;
  const myAlive = me ? (view.diceCounts[me.id] ?? 0) > 0 : false;

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-5 flex flex-col justify-between gap-4">
      {/* Opponent Seats */}
      <div className="flex flex-wrap items-stretch justify-center gap-2.5 sm:gap-3">
        {opponents.map((opp) => {
          const count = view.diceCounts[opp.id] ?? 0;
          const eliminated = count === 0;
          const isTurn = view.phase === "bidding" && activePlayer?.id === opp.id;
          const isBidder = view.currentBid?.playerId === opp.id;
          const isWinner = view.result?.winners.includes(opp.id);

          return (
            <div
              key={opp.id}
              className={cn(
                "flex-1 min-w-[138px] max-w-[200px] rounded-2xl px-3 py-2.5 border backdrop-blur-sm transition-all flex flex-col gap-2",
                eliminated
                  ? "bg-black/25 border-white/5 opacity-50"
                  : isTurn
                    ? "bg-[#3d210f]/90 border-[#f0c975] shadow-[0_0_24px_rgba(217,171,78,0.22)]"
                    : "bg-black/35 border-[#d9ab4e]/20"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    name={opp.name}
                    src={opp.avatarUrl}
                    color={opp.avatarColor}
                    isAI={opp.isAI}
                    size="sm"
                    ring={isTurn}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold text-[#f5f0e6] truncate flex items-center gap-1">
                      {opp.name}
                      {isWinner && <Crown className="w-3.5 h-3.5 text-[#f0c975] shrink-0" />}
                    </div>
                    <div className="text-[10px] text-[#e3cba1]/70">
                      {eliminated ? "Eliminated" : isTurn ? "Thinking..." : isBidder ? "Last bidder" : "Waiting"}
                    </div>
                  </div>
                </div>
                {eliminated ? (
                  <Skull className="w-4 h-4 text-rose-400/70 shrink-0" />
                ) : (
                  <TavernCupIcon className="w-6 h-6 shrink-0" />
                )}
              </div>

              {/* Die Count Dots */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {Array.from({ length: STARTING_DICE }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "w-2.5 h-2.5 rounded-[3px] border",
                        i < count
                          ? "bg-[#f5eedc] border-[#d9ab4e]"
                          : "bg-black/40 border-white/10"
                      )}
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] font-bold text-[#f0c975]">
                  {count} {count === 1 ? "die" : "dice"}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Center Table: Round Reveal OR Current Bid Medallion */}
      <div className="flex-1 flex flex-col items-center justify-center gap-4 my-1">
        {(view.phase === "round_end" || view.phase === "finished") && reveal ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-3xl rounded-3xl p-4 sm:p-6 bg-gradient-to-b from-[#2e180b]/96 via-[#211007]/96 to-[#160a04]/96 border-2 border-[#d9ab4e]/55 table-rail flex flex-col items-center gap-4"
          >
            {/* Verdict Badge */}
            <div
              className={cn(
                "inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold uppercase tracking-wider border",
                reveal.bidderLied
                  ? "bg-rose-600/25 border-rose-400/50 text-rose-200"
                  : "bg-emerald-600/25 border-emerald-400/50 text-emerald-200"
              )}
            >
              {reveal.bidderLied ? (
                <>
                  <AlertTriangle className="w-4 h-4" />
                  Caught Bluffing!
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Bid Holds!
                </>
              )}
            </div>

            <div className="text-center space-y-1">
              <div className="font-display text-lg sm:text-2xl font-bold text-[#fff0c2] flex flex-wrap items-center justify-center gap-2">
                <span>Found {reveal.actualCount}</span>
                <span className="text-[#d9ab4e]/70 text-base">vs bid of</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl bg-black/45 border border-[#d9ab4e]/40 font-mono">
                  {reveal.bid.quantity} ×
                  <DieFaceSvg value={reveal.bid.face} className="w-5 h-5" lightPips />
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#e6d5b8]/85">
                {view.players.find((p) => p.id === reveal.loserId)?.name} loses a die
                {reveal.eliminatedId ? " and is eliminated!" : "."}{" "}
                <span className="text-[#d9ab4e]/75">
                  ({reveal.bid.face === 1 ? "Only 1s counted" : "1s counted as wilds"})
                </span>
              </p>
            </div>

            {/* Revealed Cups Grid */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {view.players.map((p) => {
                const cup = reveal.revealedCups[p.id] ?? [];
                if (cup.length === 0) return null;
                const matchCount = reveal.matchingByPlayer[p.id] ?? 0;
                const isLoser = p.id === reveal.loserId;
                return (
                  <div
                    key={p.id}
                    className={cn(
                      "rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-3",
                      isLoser
                        ? "bg-rose-950/45 border-rose-400/45"
                        : "bg-black/35 border-white/10"
                    )}
                  >
                    <div className="min-w-0 leading-tight">
                      <div className="text-xs font-semibold text-[#f5f0e6] truncate">
                        {p.name}
                      </div>
                      <div className="text-[10px] text-[#d9ab4e]/85 font-mono">
                        {matchCount} matching
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {cup.map((d, idx) => {
                        const matched = isMatchingDie(d, reveal.bid.face);
                        return (
                          <div
                            key={idx}
                            className={cn(
                              "w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-transform",
                              matched
                                ? "bg-gradient-to-br from-[#fff5cc] to-[#f0c042] border-[#fff7d6] ring-2 ring-[#f0c975]/80 scale-105 shadow-[0_0_12px_rgba(240,192,66,0.55)]"
                                : "bg-[#e7dcc7]/30 border-white/15 opacity-55"
                            )}
                          >
                            <DieFaceSvg value={d} className="w-7 h-7" />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {view.phase === "round_end" && (
              <Button
                size="lg"
                variant="primary"
                disabled={!canAdvanceRound}
                onClick={() => onAction({ type: "next_round" })}
                className="mt-1 px-7 rounded-2xl font-bold shadow-xl border border-[#fff0c2]/40"
              >
                {canAdvanceRound ? "Next Round" : "Waiting for next round..."}
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </motion.div>
        ) : (
          <div className="flex flex-col items-center gap-3 w-full">
            {/* Table Meta Badges */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
              <span className="px-3 py-1 rounded-full bg-black/40 border border-[#d9ab4e]/30 text-[#f0c975]">
                Round {view.round} • {view.totalDiceInPlay} dice in play
              </span>
              <span
                className={cn(
                  "px-3 py-1 rounded-full border inline-flex items-center gap-1",
                  acesAreWild
                    ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
                    : "bg-rose-500/15 border-rose-400/35 text-rose-200"
                )}
              >
                <Sparkles className="w-3 h-3" />
                {acesAreWild ? "1s are Wild" : "Aces Bid — No Wilds"}
              </span>
            </div>

            {/* Raised Brass Medallion */}
            <motion.div
              key={view.currentBid ? `${view.currentBid.quantity}-${view.currentBid.face}` : "open"}
              initial={{ scale: 0.9, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 24 }}
              className="w-56 h-56 sm:w-64 sm:h-64 rounded-full p-5 bg-gradient-to-b from-[#4f2c14] via-[#2c1609] to-[#1a0c04] border-4 border-[#d9ab4e]/65 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_4px_18px_rgba(255,219,138,0.22)] flex flex-col items-center justify-center text-center gap-2"
            >
              {view.currentBid ? (
                <>
                  <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#e3cba1]/75">
                    Current Bid
                  </span>
                  <div className="flex items-center justify-center gap-3">
                    <span className="font-mono text-5xl sm:text-6xl font-extrabold text-[#fff0c2] leading-none">
                      {view.currentBid.quantity}
                    </span>
                    <span className="text-2xl font-bold text-[#d9ab4e]">×</span>
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-[#fffdf7] to-[#e4d2ae] border-2 border-[#f0c975] shadow-lg flex items-center justify-center">
                      <DieFaceSvg value={view.currentBid.face} className="w-12 h-12 sm:w-14 sm:h-14" />
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#f0c975] mt-1">
                    by {currentBidder?.name ?? "Player"}
                  </span>
                </>
              ) : (
                <>
                  <Dices className="w-10 h-10 text-[#d9ab4e]/80 mb-1" />
                  <span className="font-display text-lg font-bold text-[#f5f0e6]">
                    Opening Bid
                  </span>
                  <span className="text-xs text-[#e3cba1]/75 max-w-[160px]">
                    {activePlayer?.name ?? "Player"} sets the first claim
                  </span>
                </>
              )}
            </motion.div>

            {/* Recent Bid Trail */}
            {recentHistory.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#e3cba1]/70">
                {recentHistory.map((b, idx) => {
                  const name = view.players.find((p) => p.id === b.playerId)?.name.split(" ")[0] ?? "?";
                  const isLatest = idx === recentHistory.length - 1;
                  return (
                    <span
                      key={`${b.playerId}-${b.quantity}-${b.face}-${idx}`}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border",
                        isLatest
                          ? "bg-[#d9ab4e]/20 border-[#d9ab4e]/45 text-[#fff0c2] font-semibold"
                          : "bg-black/30 border-white/10"
                      )}
                    >
                      {name}: {b.quantity}×{b.face}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Player's Cup & Bidding Controls */}
      <div className="w-full rounded-3xl p-4 sm:p-5 bg-gradient-to-b from-[#2c170b]/92 to-[#190c05]/95 border border-[#d9ab4e]/35 shadow-2xl flex flex-col lg:flex-row items-center justify-between gap-5">
        {/* My Dice */}
        <div className="flex flex-col items-center lg:items-start gap-2.5">
          <div className="flex items-center gap-2.5">
            {me && (
              <Avatar
                name={me.name}
                src={me.avatarUrl}
                color={me.avatarColor}
                size="sm"
                ring={isMyBiddingTurn}
              />
            )}
            <div className="leading-tight">
              <div className="text-xs sm:text-sm font-semibold text-[#f5f0e6]">
                {me?.name ?? "Your"}&apos;s Cup
              </div>
              <div className="text-[10px] text-[#d9ab4e]/85">
                {myAlive
                  ? `${view.diceCounts[me?.id ?? ""] ?? view.myDice.length} dice remaining`
                  : "Eliminated — spectating"}
              </div>
            </div>
            {myAlive && view.myDice.length > 0 && (
              <button
                type="button"
                onClick={() => setHideMyDice((v) => !v)}
                className="ml-1 p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[#e3cba1]/80 cursor-pointer"
                title={hideMyDice ? "Show my dice" : "Hide my dice"}
              >
                {hideMyDice ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {view.myDice.length === 0 ? (
              <span className="text-xs text-white/40 italic py-3">No dice left in your cup.</span>
            ) : (
              view.myDice.map((die, idx) => {
                const highlightFace = view.currentBid?.face ?? null;
                const matchesCurrent =
                  !hideMyDice && highlightFace !== null && isMatchingDie(die, highlightFace);
                return (
                  <motion.div
                    key={`${view.round}-${idx}`}
                    initial={{ rotate: -14, scale: 0.8 }}
                    animate={{ rotate: 0, scale: 1 }}
                    transition={{ delay: idx * 0.04, type: "spring", stiffness: 400, damping: 22 }}
                    className={cn(
                      "w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 flex items-center justify-center transition-all",
                      hideMyDice
                        ? "bg-[#3a1f0f] border-[#d9ab4e]/30"
                        : matchesCurrent
                          ? "bg-gradient-to-br from-[#fff6d6] to-[#f0c85a] border-[#fff7d6] ring-2 ring-[#d9ab4e] shadow-[0_0_16px_rgba(240,200,90,0.45)]"
                          : "bg-gradient-to-br from-[#fffdf7] to-[#e4d3b2] border-[#cbb286] shadow-md"
                    )}
                  >
                    {hideMyDice ? (
                      <TavernCupIcon className="w-7 h-7 opacity-60" />
                    ) : (
                      <DieFaceSvg value={die} className="w-10 h-10 sm:w-12 sm:h-12" />
                    )}
                  </motion.div>
                );
              })
            )}
          </div>
        </div>

        {/* Bidding Controls */}
        <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-3 w-full lg:w-auto justify-center">
          {/* Quantity Stepper */}
          <div className="flex items-center gap-2 bg-black/40 px-2.5 py-1.5 rounded-2xl border border-white/10">
            <button
              type="button"
              disabled={!isMyBiddingTurn || !minBid || bidQty <= minBid.quantity}
              onClick={() => handleQtyChange(-1)}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center text-[#f5f0e6] cursor-pointer disabled:cursor-default"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <div className="w-12 text-center leading-tight">
              <div className="font-mono text-2xl font-extrabold text-[#fff0c2]">{bidQty}</div>
              <div className="text-[9px] uppercase tracking-widest text-[#e3cba1]/60">Qty</div>
            </div>
            <button
              type="button"
              disabled={!isMyBiddingTurn || !minBid || bidQty >= view.totalDiceInPlay}
              onClick={() => handleQtyChange(1)}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center text-[#f5f0e6] cursor-pointer disabled:cursor-default"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* 6 Die Face Picker */}
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((face) => {
              const selected = bidFace === face;
              const legalAtCurrentQty = isBidHigher(bidQty, face, view.currentBid);
              const canBump = (view.currentBid?.quantity ?? 0) + 1 <= view.totalDiceInPlay;
              const disabled = !isMyBiddingTurn || (!legalAtCurrentQty && !canBump);
              return (
                <button
                  key={face}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleFaceSelect(face)}
                  aria-label={`Face ${face}`}
                  className={cn(
                    "w-10 h-10 sm:w-11 sm:h-11 rounded-xl border-2 flex items-center justify-center transition-all cursor-pointer disabled:opacity-30 disabled:cursor-default",
                    selected
                      ? "bg-gradient-to-br from-[#fff5cc] to-[#f0c042] border-[#fff7d6] ring-2 ring-[#d9ab4e] scale-105"
                      : legalAtCurrentQty
                        ? "bg-[#f5eedc]/85 hover:bg-[#fffdf7] border-[#cbb286]"
                        : "bg-[#f5eedc]/45 hover:bg-[#f5eedc]/70 border-white/15"
                  )}
                >
                  <DieFaceSvg value={face} className="w-8 h-8" />
                </button>
              );
            })}
          </div>

          {/* Submit Buttons */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-center">
            <Button
              size="md"
              variant="primary"
              disabled={!canRaise}
              onClick={() => onAction({ type: "bid", quantity: bidQty, face: bidFace })}
              className="flex-1 sm:flex-none h-11 px-5 rounded-xl font-bold border border-[#fff0c2]/35 whitespace-nowrap"
            >
              Place Bid
            </Button>
            <Button
              size="md"
              variant="danger"
              disabled={!canCallLiar}
              onClick={() => onAction({ type: "call_liar" })}
              className="flex-1 sm:flex-none h-11 px-5 rounded-xl font-bold whitespace-nowrap"
            >
              <AlertTriangle className="w-4 h-4" />
              Call Liar!
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
