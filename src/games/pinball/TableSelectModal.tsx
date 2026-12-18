"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Layers, Lock, Sparkles, Trophy, X } from "lucide-react";
import {
  PINBALL_TABLES,
  type PinballProgress,
  type PinballTableDef,
  type PinballTableId,
} from "./tables";

interface TableSelectModalProps {
  open: boolean;
  onClose: () => void;
  progress: PinballProgress;
  activeTableId: PinballTableId;
  onSelectTable: (id: PinballTableId) => void;
}

function MiniTablePreview({ table, locked }: { table: PinballTableDef; locked: boolean }) {
  const { palette } = table;
  return (
    <div
      className="relative w-16 h-24 rounded-xl shrink-0 overflow-hidden border"
      style={{
        background: palette.previewGradient,
        borderColor: locked ? "rgba(255,255,255,0.12)" : palette.archOuter,
        filter: locked ? "grayscale(0.65) brightness(0.7)" : "none",
      }}
    >
      <svg viewBox="0 0 420 700" className="w-full h-full">
        {/* Upper arch */}
        <path
          d={
            table.hasOutlanes
              ? "M 16 618 L 16 208 A 194 194 0 0 1 404 208 L 404 686"
              : "M 16 553 L 16 208 A 194 194 0 0 1 404 208 L 404 686"
          }
          fill="none"
          stroke={palette.archOuter}
          strokeWidth="12"
        />
        {/* Shooter divider */}
        <line
          x1="370"
          y1="210"
          x2="370"
          y2="686"
          stroke={palette.dividerColor}
          strokeWidth="10"
        />
        {/* Open outlane hazard guide rails */}
        {table.hasOutlanes && (
          <>
            <line x1="48" y1="512" x2="48" y2="566" stroke={palette.leftAccent} strokeWidth="9" strokeLinecap="round" />
            <line x1="338" y1="512" x2="338" y2="566" stroke={palette.rightAccent} strokeWidth="9" strokeLinecap="round" />
            <rect x="20" y="520" width="24" height="100" fill="rgba(239,68,68,0.35)" />
            <rect x="342" y="520" width="24" height="100" fill="rgba(239,68,68,0.35)" />
          </>
        )}
        {/* Gravity vortex */}
        {table.vortex && (
          <circle
            cx={table.vortex.x}
            cy={table.vortex.y}
            r={table.vortex.radius * 0.65}
            fill="rgba(0,0,0,0.55)"
            stroke={table.vortex.color}
            strokeWidth="10"
            strokeDasharray="18 14"
          />
        )}
        {/* Angled baffles */}
        {table.baffles.map((bf, i) => (
          <line
            key={i}
            x1={bf.ax}
            y1={bf.ay}
            x2={bf.bx}
            y2={bf.by}
            stroke={bf.color}
            strokeWidth="12"
            strokeLinecap="round"
          />
        ))}
        {/* Orbit tracks */}
        {table.bumpers.map((b, i) =>
          b.orbit ? (
            <ellipse
              key={`o-${i}`}
              cx={b.orbit.cx}
              cy={b.orbit.cy}
              rx={b.orbit.rx}
              ry={Math.max(2, b.orbit.ry)}
              fill="none"
              stroke={b.color}
              strokeOpacity="0.45"
              strokeWidth="6"
              strokeDasharray="12 10"
            />
          ) : null
        )}
        {/* Drop targets */}
        <line x1="30" y1="268" x2="38" y2="368" stroke={palette.targetColor} strokeWidth="14" strokeLinecap="round" />
        {table.hasRightDropBank && (
          <line x1="352" y1="292" x2="352" y2="360" stroke={palette.targetColor} strokeWidth="14" strokeLinecap="round" />
        )}
        {/* Bumpers */}
        {table.bumpers.map((b, i) => (
          <circle
            key={i}
            cx={b.x}
            cy={b.y}
            r={b.r + 4}
            fill={palette.bgTop}
            stroke={b.color}
            strokeWidth="12"
          />
        ))}
        {/* Extra posts */}
        {table.posts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={p.r + 5} fill={p.color} />
        ))}
        {/* Flippers */}
        <line x1="115" y1="616" x2="176" y2="646" stroke={palette.leftAccent} strokeWidth="18" strokeLinecap="round" />
        <line x1="271" y1="616" x2="210" y2="646" stroke={palette.rightAccent} strokeWidth="18" strokeLinecap="round" />
      </svg>
      {locked && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
          <Lock className="w-5 h-5 text-white/80" />
        </div>
      )}
    </div>
  );
}

export function TableSelectModal({
  open,
  onClose,
  progress,
  activeTableId,
  onSelectTable,
}: TableSelectModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const unlockedCount = progress.unlockedIds.length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#111218] border border-white/12 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#d9ab4e]/15 border border-[#d9ab4e]/35 text-[#f0c975] flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d9ab4e]">
                    Pinball Collection &bull; {unlockedCount} / {PINBALL_TABLES.length} Unlocked
                  </div>
                  <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
                    Choose Your Level
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close table selector"
                className="w-8 h-8 rounded-xl bg-white/6 hover:bg-white/12 text-[#c8c1b4] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Lifetime summary bar */}
            <div className="px-5 py-2.5 bg-white/[0.03] border-b border-white/8 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[#b3aca0]">
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                Best Run: <strong className="text-[#f5f0e6] font-mono">{progress.bestScore.toLocaleString()}</strong>
              </span>
              <span>
                Total Pts: <strong className="text-[#f5f0e6] font-mono">{progress.totalScore.toLocaleString()}</strong>
              </span>
              <span>
                Peak Multi: <strong className="text-[#f5f0e6] font-mono">{progress.highestMultiplier}×</strong>
              </span>
            </div>

            {/* Table list */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {PINBALL_TABLES.map((table) => {
                const unlocked = progress.unlockedIds.includes(table.id);
                const selected = table.id === activeTableId;
                const tableBest = progress.bestByTable[table.id] ?? 0;
                const prog = table.getProgress(progress);

                return (
                  <button
                    key={table.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (!unlocked) return;
                      onSelectTable(table.id);
                      onClose();
                    }}
                    className={`w-full text-left flex gap-3.5 p-3.5 rounded-2xl border transition-all ${
                      selected
                        ? "bg-white/[0.08] border-[#d9ab4e] shadow-[0_0_24px_rgba(217,171,78,0.16)]"
                        : unlocked
                          ? "bg-white/[0.03] hover:bg-white/[0.06] border-white/10 hover:border-white/20 cursor-pointer"
                          : "bg-white/[0.015] border-white/8 opacity-80 cursor-not-allowed"
                    }`}
                  >
                    <MiniTablePreview table={table} locked={!unlocked} />

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="font-display text-base font-semibold text-[#f5f0e6] truncate">
                              {table.name}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border"
                              style={{
                                color: unlocked ? table.palette.hudAccent : "#9d968a",
                                borderColor: unlocked ? table.palette.hudBorder : "rgba(255,255,255,0.12)",
                                background: unlocked ? "rgba(255,255,255,0.04)" : "transparent",
                              }}
                            >
                              {table.badge}
                            </span>
                            <span
                              className="text-[11px] tracking-tight text-amber-400/90"
                              aria-label={`Difficulty ${table.difficulty} of 5`}
                            >
                              {"★".repeat(table.difficulty)}
                              <span className="text-white/20">{"★".repeat(5 - table.difficulty)}</span>
                            </span>
                          </div>
                          {selected ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#d9ab4e] text-[#14110b]">
                              <Check className="w-3 h-3" /> Active
                            </span>
                          ) : unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#d9ab4e]">
                              <Sparkles className="w-3 h-3" /> Select
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9d968a]">
                              <Lock className="w-3 h-3" /> Locked
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#a9a295] mt-1 leading-relaxed">
                          {table.description}
                        </p>
                      </div>

                      {/* Trait chips */}
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {table.traits.map((trait) => (
                          <span
                            key={trait}
                            className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-white/6 text-[#d6d0c4]"
                          >
                            {trait}
                          </span>
                        ))}
                      </div>

                      {/* Bottom row: best score OR unlock progress */}
                      {unlocked ? (
                        <div className="text-[11px] text-[#9d968a] pt-0.5 flex items-center gap-1.5">
                          <Trophy className="w-3 h-3 text-amber-300/80" />
                          Table Best:{" "}
                          <span className="font-mono font-semibold text-amber-200">
                            {tableBest.toLocaleString()}
                          </span>
                        </div>
                      ) : (
                        <div className="pt-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-amber-300/90 font-medium">
                              {table.unlockRequirementText}
                            </span>
                            <span className="font-mono text-[#b3aca0] shrink-0">{prog.label}</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.round(prog.ratio * 100)}%`,
                                background: table.palette.archOuter,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
