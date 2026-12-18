"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { SeatConfig } from "@/lib/game-engine/types";
import { Eye } from "lucide-react";

interface PassDeviceOverlayProps {
  nextPlayer: SeatConfig | null;
  onReveal: () => void;
}

export function PassDeviceOverlay({ nextPlayer, onReveal }: PassDeviceOverlayProps) {
  return (
    <AnimatePresence>
      {nextPlayer && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#0b0c0f]/96 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center"
        >
          <motion.div
            initial={{ scale: 0.92, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: -12 }}
            className="max-w-sm w-full rounded-3xl bg-[#16181f] border border-white/12 p-8 shadow-2xl flex flex-col items-center gap-5"
          >
            <span className="text-xs uppercase tracking-[0.2em] text-[#d9ab4e] font-semibold">
              Pass the Device
            </span>
            <Avatar
              name={nextPlayer.name}
              src={nextPlayer.avatarUrl}
              color={nextPlayer.avatarColor}
              size="xl"
              ring
            />
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#f5f0e6]">
                {nextPlayer.name}&apos;s Turn
              </h2>
              <p className="text-sm text-[#a9a295] mt-1.5">
                Private cards and tiles are hidden while switching seats.
              </p>
            </div>
            <Button size="lg" className="w-full mt-1" onClick={onReveal}>
              <Eye className="w-4 h-4" />
              Reveal {nextPlayer.name}&apos;s Hand
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
