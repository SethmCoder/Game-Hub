"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { GameMeta } from "@/lib/game-engine/types";
import { getGameTutorial, type TutorialVisual } from "@/games/tutorials";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  X,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  CheckCircle2,
  XCircle,
} from "lucide-react";

const SEEN_KEY = "parlor_seen_tutorials_v1";

export function markTutorialSeen(slug: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const set = new Set<string>(raw ? JSON.parse(raw) : []);
    set.add(slug);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

export function hasSeenTutorial(slug: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    if (!raw) return false;
    return (JSON.parse(raw) as string[]).includes(slug);
  } catch {
    return false;
  }
}

function MiniCard({
  label,
  red = false,
  highlight = false,
  dim = false,
  tag,
}: {
  label: string;
  red?: boolean;
  highlight?: boolean;
  dim?: boolean;
  tag?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={cn(
          "w-12 h-16 sm:w-14 sm:h-20 rounded-xl bg-gradient-to-br from-[#fffdf8] to-[#efe7d8] border shadow-lg flex items-center justify-center font-bold text-base sm:text-lg select-none",
          red ? "text-[#b91c1c]" : "text-[#17191e]",
          highlight
            ? "border-[#f4c761] ring-2 ring-[#f4c761]/70 -translate-y-1.5"
            : "border-stone-300",
          dim && "opacity-45"
        )}
      >
        {label}
      </div>
      {tag && (
        <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/45 text-amber-200 border border-amber-300/30">
          {tag}
        </span>
      )}
    </div>
  );
}

function MiniTile({
  top,
  sub,
  color = "text-slate-900",
  highlight = false,
}: {
  top: string;
  sub: string;
  color?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "w-11 h-15 rounded-lg bg-[#fbf7ec] border-b-4 border-emerald-700 shadow-lg flex flex-col items-center justify-center select-none",
        highlight && "ring-2 ring-amber-400 -translate-y-1"
      )}
    >
      <span className={cn("text-lg font-bold leading-none", color)}>{top}</span>
      <span className="text-[9px] font-mono text-slate-500 mt-1">{sub}</span>
    </div>
  );
}

function VisualStage({ visual, feltClass }: { visual: TutorialVisual; feltClass: string }) {
  return (
    <div
      className={cn(
        "relative rounded-2xl border border-white/12 p-5 min-h-[144px] flex flex-col items-center justify-center gap-3 overflow-hidden",
        feltClass
      )}
    >
      <div className="absolute inset-0 felt-grain pointer-events-none" />
      <div className="relative z-10 w-full flex flex-col items-center justify-center gap-3">
        {visual.kind === "cards" && (
          <div className="flex flex-wrap items-end justify-center gap-2 sm:gap-2.5">
            {visual.items.map((c, i) => (
              <MiniCard
                key={i}
                label={c.label}
                red={c.red}
                highlight={c.highlight}
                dim={c.dim}
                tag={c.tag}
              />
            ))}
          </div>
        )}

        {visual.kind === "tiles" && (
          <div className="flex flex-wrap items-center justify-center gap-4">
            {visual.groups.map((grp, gi) => (
              <div key={gi} className="flex flex-col items-center gap-1.5">
                <div className="flex gap-1">
                  {grp.tiles.map((t, ti) => (
                    <MiniTile key={ti} {...t} />
                  ))}
                </div>
                <span className="text-[10px] uppercase tracking-wider text-amber-200/90 font-semibold">
                  {grp.label}
                </span>
              </div>
            ))}
          </div>
        )}

        {visual.kind === "keys" && (
          <div className="flex flex-wrap items-center justify-center gap-4">
            {visual.bindings.map((b, i) => (
              <div
                key={i}
                className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl bg-black/45 border border-white/15"
              >
                <div className="flex gap-1">
                  {b.keys.map((k) => (
                    <kbd
                      key={k}
                      className="min-w-8 h-8 px-2 rounded-lg bg-[#1d2029] border border-white/25 border-b-2 text-xs font-mono font-bold text-[#f5f0e6] flex items-center justify-center shadow"
                    >
                      {k}
                    </kbd>
                  ))}
                </div>
                <span className="text-[11px] text-[#d2cbc0] font-medium">{b.action}</span>
              </div>
            ))}
          </div>
        )}

        {visual.kind === "scores" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full max-w-md">
            {visual.rows.map((r, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-xl px-3 py-2 bg-black/45 border text-center",
                  r.highlight ? "border-amber-300/60" : "border-white/12"
                )}
              >
                <div className="text-[10px] uppercase tracking-wider text-[#b8b1a5]">
                  {r.label}
                </div>
                <div className="font-mono text-sm font-bold text-amber-200 mt-0.5">{r.value}</div>
              </div>
            ))}
          </div>
        )}

        {visual.kind === "flow" && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {visual.nodes.map((n, i) => (
              <React.Fragment key={i}>
                <div className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-center">
                  <div className="text-xs font-semibold text-[#f5f0e6]">{n.title}</div>
                  {n.sub && <div className="text-[10px] text-amber-200/85 mt-0.5">{n.sub}</div>}
                </div>
                {i < visual.nodes.length - 1 && (
                  <ChevronRight className="w-4 h-4 text-amber-300/75 shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {visual.kind === "grid" && (
          <div
            className="grid gap-1 p-2 rounded-xl bg-black/45 border border-white/15"
            style={{ gridTemplateColumns: `repeat(${visual.cols}, minmax(0, 1fr))` }}
          >
            {visual.cells.map((cell, i) => (
              <div
                key={i}
                className={cn(
                  "w-8 h-8 sm:w-9 sm:h-9 rounded-md flex items-center justify-center text-sm font-bold",
                  cell.bg,
                  cell.ring && "ring-2 ring-amber-300"
                )}
              >
                {cell.text ?? ""}
              </div>
            ))}
          </div>
        )}

        {visual.caption && (
          <p className="text-[11px] font-medium text-white/80 bg-black/35 px-3 py-1 rounded-full border border-white/10 text-center">
            {visual.caption}
          </p>
        )}
      </div>
    </div>
  );
}

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  meta: GameMeta;
}

export function TutorialModal({ open, onClose, meta }: TutorialModalProps) {
  const steps = getGameTutorial(meta.slug);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setSelectedOption(null);
    }
  }, [open, meta.slug]);

  useEffect(() => {
    setSelectedOption(null);
  }, [index]);

  const isLast = index === steps.length - 1;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && !isLast) setIndex((i) => Math.min(steps.length - 1, i + 1));
      else if (e.key === "ArrowLeft" && index > 0) setIndex((i) => Math.max(0, i - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isLast, index, steps.length, onClose]);

  const step = steps[index];

  function handleFinish() {
    markTutorialSeen(meta.slug);
    onClose();
  }

  return (
    <AnimatePresence>
      {open && step && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-xl w-full rounded-3xl bg-[#15171e] border border-white/14 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#d9ab4e]/15 border border-[#d9ab4e]/35 text-[#d9ab4e] flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10px] uppercase tracking-[0.16em] text-[#d9ab4e] font-semibold">
                    {meta.shortName} Tutorial &bull; Step {index + 1} of {steps.length}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#f5f0e6] truncate">
                    {step.title}
                  </h3>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#a9a295] hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close tutorial"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto flex-1">
              <AnimatePresence mode="wait">
                <motion.div
                  key={index}
                  initial={{ opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -18 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  {step.visual && (
                    <VisualStage visual={step.visual} feltClass={meta.theme.feltClass} />
                  )}

                  <p className="text-sm sm:text-base text-[#e2dcd1] leading-relaxed">
                    {step.body}
                  </p>

                  {step.tip && (
                    <div className="rounded-xl bg-[#d9ab4e]/10 border border-[#d9ab4e]/25 px-4 py-3 flex gap-2.5 text-xs sm:text-sm text-[#f2d694]">
                      <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-[#d9ab4e]" />
                      <span>{step.tip}</span>
                    </div>
                  )}

                  {step.quiz && (
                    <div className="rounded-2xl bg-black/30 border border-white/10 p-4 space-y-2.5">
                      <div className="text-xs uppercase tracking-wider text-amber-300 font-semibold">
                        Quick Check
                      </div>
                      <p className="text-sm font-medium text-[#f5f0e6]">{step.quiz.question}</p>
                      <div className="space-y-2 pt-1">
                        {step.quiz.options.map((opt, oi) => {
                          const picked = selectedOption === oi;
                          const isCorrect = oi === step.quiz!.correctIndex;
                          const answered = selectedOption !== null;
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setSelectedOption(oi)}
                              className={cn(
                                "w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer",
                                !answered &&
                                  "bg-white/5 border-white/10 hover:bg-white/10 text-[#e5dfd4]",
                                answered &&
                                  isCorrect &&
                                  "bg-emerald-500/18 border-emerald-400/50 text-emerald-100",
                                answered &&
                                  picked &&
                                  !isCorrect &&
                                  "bg-rose-500/18 border-rose-400/50 text-rose-100",
                                answered &&
                                  !picked &&
                                  !isCorrect &&
                                  "bg-white/3 border-white/8 text-[#7d776d]"
                              )}
                            >
                              <span>{opt}</span>
                              {answered && isCorrect && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              )}
                              {answered && picked && !isCorrect && (
                                <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {selectedOption !== null && (
                        <p className="text-xs text-[#cfc8bc] pt-1 leading-relaxed">
                          {step.quiz.explanation}
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-white/10 bg-black/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {steps.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`Go to step ${i + 1}`}
                    className={cn(
                      "h-2 rounded-full transition-all cursor-pointer",
                      i === index ? "w-6 bg-[#d9ab4e]" : "w-2 bg-white/20 hover:bg-white/40"
                    )}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                {index > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setIndex((i) => i - 1)}>
                    <ChevronLeft className="w-4 h-4" />
                    Back
                  </Button>
                )}
                {isLast ? (
                  <Button size="sm" onClick={handleFinish}>
                    Got it — Let&apos;s Play
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setIndex((i) => i + 1)}>
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
