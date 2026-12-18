"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { GameMeta, RoomSettings } from "@/lib/game-engine/types";
import { X, Volume2, VolumeX, Sparkles, Lightbulb, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface RoomSettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: RoomSettings;
  onChange: (next: RoomSettings) => void;
}

export function RoomSettingsModal({
  open,
  onClose,
  settings,
  onChange,
}: RoomSettingsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full rounded-2xl bg-[#16181f] border border-white/12 p-5 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#f5f0e6]">
                Table Settings
              </h3>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#a9a295] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#a9a295] font-semibold mb-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  Animation Speed
                </label>
                <div className="grid grid-cols-3 gap-1.5 bg-black/35 p-1 rounded-xl border border-white/10">
                  {(["fast", "normal", "relaxed"] as const).map((spd) => (
                    <button
                      key={spd}
                      onClick={() => onChange({ ...settings, animationSpeed: spd })}
                      className={cn(
                        "py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer",
                        settings.animationSpeed === spd
                          ? "bg-[#d9ab4e] text-[#14110b]"
                          : "text-[#b8b1a5] hover:text-white"
                      )}
                    >
                      {spd}
                    </button>
                  ))}
                </div>
              </div>

              <ToggleRow
                icon={settings.soundEnabled ? Volume2 : VolumeX}
                label="Tabletop Sound Effects"
                description="Subtle card, chip, and piece audio"
                checked={settings.soundEnabled}
                onToggle={() => onChange({ ...settings, soundEnabled: !settings.soundEnabled })}
              />
              <ToggleRow
                icon={Lightbulb}
                label="Highlight Legal Moves"
                description="Show playable cards and valid squares"
                checked={settings.showHints}
                onToggle={() => onChange({ ...settings, showHints: !settings.showHints })}
              />
              <ToggleRow
                icon={ArrowUpDown}
                label="Auto-Sort Hand"
                description="Keep cards and tiles neatly ordered"
                checked={settings.autoSortHand}
                onToggle={() => onChange({ ...settings, autoSortHand: !settings.autoSortHand })}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ToggleRow({
  icon: Icon,
  label,
  description,
  checked,
  onToggle,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-between gap-3 text-left p-2.5 rounded-xl bg-white/4 hover:bg-white/8 border border-white/8 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Icon className="w-4 h-4 text-[#d9ab4e] shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-medium text-[#f5f0e6]">{label}</div>
          <div className="text-xs text-[#9c9589] truncate">{description}</div>
        </div>
      </div>
      <div
        className={cn(
          "w-10 h-6 rounded-full p-0.5 transition-colors shrink-0",
          checked ? "bg-[#d9ab4e]" : "bg-white/15"
        )}
      >
        <div
          className={cn(
            "w-5 h-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-4" : "translate-x-0"
          )}
        />
      </div>
    </button>
  );
}

export function RulesModal({
  open,
  onClose,
  meta,
}: {
  open: boolean;
  onClose: () => void;
  meta: GameMeta;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full max-h-[82vh] overflow-y-auto rounded-2xl bg-[#16181f] border border-white/12 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#f5f0e6]">
                {meta.name} Rules
              </h3>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#a9a295] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-[#d2cbc0] leading-relaxed">
              <div>
                <h4 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                  Objective
                </h4>
                <p>{meta.rules.objective}</p>
              </div>
              <div>
                <h4 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                  Setup
                </h4>
                <p>{meta.rules.setup}</p>
              </div>
              <div>
                <h4 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                  How to Play
                </h4>
                <ul className="list-disc pl-5 space-y-1">
                  {meta.rules.gameplay.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs uppercase tracking-wider text-[#d9ab4e] font-semibold mb-1">
                  Winning
                </h4>
                <p>{meta.rules.winning}</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
