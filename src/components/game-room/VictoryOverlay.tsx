"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/Button";
import type { GameResult, SeatConfig } from "@/lib/game-engine/types";
import { Avatar } from "@/components/ui/Avatar";
import { Trophy, RotateCcw, ArrowLeft, Scale } from "lucide-react";

interface VictoryOverlayProps {
  result: GameResult | null;
  players: SeatConfig[];
  onPlayAgain?: () => void;
  onExit: () => void;
  dismissed?: boolean;
  onDismiss?: () => void;
}

export function VictoryOverlay({
  result,
  players,
  onPlayAgain,
  onExit,
  dismissed = false,
  onDismiss,
}: VictoryOverlayProps) {
  const visible = Boolean(result && !dismissed);
  const winners = result
    ? players.filter((p) => result.winners.includes(p.id))
    : [];

  return (
    <AnimatePresence>
      {visible && result && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.88, y: 24 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.92, y: 12 }}
            transition={{ type: "spring", stiffness: 340, damping: 26 }}
            className="max-w-md w-full rounded-3xl bg-[#15171d] border border-[#d9ab4e]/35 p-7 shadow-2xl text-center relative overflow-hidden"
          >
            <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-[#d9ab4e]/15 blur-3xl pointer-events-none" />

            <motion.div
              initial={{ rotate: -14, scale: 0.7 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 300, delay: 0.1 }}
              className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#f1ca72] to-[#a97823] text-[#14110b] flex items-center justify-center shadow-lg mb-4"
            >
              {result.isDraw ? <Scale className="w-8 h-8" /> : <Trophy className="w-8 h-8" />}
            </motion.div>

            <h2 className="font-display text-3xl font-semibold text-[#f5f0e6]">
              {result.isDraw
                ? "It's a Draw"
                : players.length === 1
                  ? "Run Complete"
                  : winners.length === 1
                  ? `${winners[0].name} Wins`
                  : "Game Over"}
            </h2>
            <p className="text-sm text-[#c2bbb0] mt-2 leading-relaxed">{result.summary}</p>

            {players.length > 0 && Object.keys(result.scores).length > 0 && (
              <div className="mt-5 rounded-2xl bg-black/35 border border-white/10 divide-y divide-white/8 text-left">
                {[...players]
                  .sort((a, b) => (result.scores[b.id] ?? 0) - (result.scores[a.id] ?? 0))
                  .map((p) => {
                    const isWinner = result.winners.includes(p.id);
                    return (
                      <div key={p.id} className="flex items-center justify-between px-4 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={p.name}
                            src={p.avatarUrl}
                            color={p.avatarColor}
                            size="xs"
                            isAI={p.isAI}
                          />
                          <span className="text-sm font-medium text-[#f5f0e6] truncate">
                            {p.name}
                          </span>
                          {isWinner && !result.isDraw && players.length > 1 && (
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#d9ab4e]/20 text-[#f1ca72] font-semibold">
                              Winner
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#e5dfd4]">
                          {result.scores[p.id] ?? 0}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
              {onPlayAgain && (
                <Button className="flex-1" size="lg" onClick={onPlayAgain}>
                  <RotateCcw className="w-4 h-4" />
                  Play Again
                </Button>
              )}
              <Button variant="secondary" className="flex-1" size="lg" onClick={onExit}>
                <ArrowLeft className="w-4 h-4" />
                Leave Table
              </Button>
            </div>
            {onDismiss && (
              <button
                onClick={onDismiss}
                className="mt-3 text-xs text-[#9c9589] hover:text-[#f5f0e6] underline underline-offset-4 cursor-pointer"
              >
                Inspect final board
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
