"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Calendar, Delete, Flame, Infinity as InfinityIcon, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { ArcadeAction, ArcadeView } from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import { getDailyWord, getLocalDateKey, getRandomWord, isValidGuess } from "./words";

const WORD_LENGTH = 5;
const MAX_GUESSES = 6;
const STORAGE_KEY = "parlor_word_guess_v1";

type LetterState = "correct" | "present" | "absent";
type LexiconMode = "endless" | "daily";
type GameStatus = "playing" | "won" | "lost";

interface PersistedStats {
  currentStreak: number;
  bestStreak: number;
  wins: number;
  played: number;
  dailyDate?: string;
  dailyGuesses?: string[];
  dailyStatus?: GameStatus;
}

const DEFAULT_STATS: PersistedStats = {
  currentStreak: 0,
  bestStreak: 0,
  wins: 0,
  played: 0,
};

const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["ENTER", "Z", "X", "C", "V", "B", "N", "M", "BACK"],
];

const STATE_RANK: Record<LetterState, number> = {
  absent: 1,
  present: 2,
  correct: 3,
};

function evaluateGuess(guess: string, target: string): LetterState[] {
  const result: LetterState[] = Array<LetterState>(WORD_LENGTH).fill("absent");
  const remaining: Record<string, number> = {};

  for (let i = 0; i < WORD_LENGTH; i++) {
    const t = target[i];
    if (guess[i] === t) {
      result[i] = "correct";
    } else {
      remaining[t] = (remaining[t] ?? 0) + 1;
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === "correct") continue;
    const g = guess[i];
    if ((remaining[g] ?? 0) > 0) {
      result[i] = "present";
      remaining[g] -= 1;
    }
  }

  return result;
}

function loadStats(): PersistedStats {
  if (typeof window === "undefined") return DEFAULT_STATS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<PersistedStats>;
    return {
      currentStreak: typeof parsed.currentStreak === "number" ? parsed.currentStreak : 0,
      bestStreak: typeof parsed.bestStreak === "number" ? parsed.bestStreak : 0,
      wins: typeof parsed.wins === "number" ? parsed.wins : 0,
      played: typeof parsed.played === "number" ? parsed.played : 0,
      dailyDate: typeof parsed.dailyDate === "string" ? parsed.dailyDate : undefined,
      dailyGuesses: Array.isArray(parsed.dailyGuesses) ? parsed.dailyGuesses : undefined,
      dailyStatus:
        parsed.dailyStatus === "playing" ||
        parsed.dailyStatus === "won" ||
        parsed.dailyStatus === "lost"
          ? parsed.dailyStatus
          : undefined,
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveStats(stats: PersistedStats): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

const WIN_PRAISE = ["Genius!", "Magnificent!", "Impressive!", "Splendid!", "Great!", "Phew!"];

export default function WordGuessBoard({
  view,
  onAction,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const [mode, setMode] = useState<LexiconMode>("endless");
  const [dateKey, setDateKey] = useState<string>("2026-01-01");
  const [target, setTarget] = useState<string>("SPARK");
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setCurrentGuess] = useState<string>("");
  const [status, setStatus] = useState<GameStatus>("playing");
  const [stats, setStats] = useState<PersistedStats>(DEFAULT_STATS);
  const [toast, setToast] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState<number>(0);
  const [lastSubmittedRow, setLastSubmittedRow] = useState<number | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishedDispatchedRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string, duration = 1600) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration);
  }, []);

  // SSR-safe initialization
  useEffect(() => {
    const today = getLocalDateKey();
    const loaded = loadStats();
    setDateKey(today);
    setStats(loaded);
    setTarget(getRandomWord());
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, []);

  const switchMode = useCallback(
    (nextMode: LexiconMode) => {
      if (nextMode === mode) return;
      if (finishTimerRef.current) {
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      setMode(nextMode);
      setCurrentGuess("");
      setLastSubmittedRow(null);
      setToast(null);
      if (nextMode === "daily") {
        const today = getLocalDateKey();
        setDateKey(today);
        setTarget(getDailyWord(today));
        const loaded = loadStats();
        setStats(loaded);
        if (loaded.dailyDate === today && loaded.dailyGuesses) {
          setGuesses(loaded.dailyGuesses);
          setStatus(loaded.dailyStatus ?? "playing");
        } else {
          setGuesses([]);
          setStatus("playing");
        }
      } else {
        setTarget((prev) => getRandomWord(prev));
        setGuesses([]);
        setStatus("playing");
      }
      playSound("tick", settings.soundEnabled);
    },
    [mode, settings.soundEnabled]
  );

  const startNewEndless = useCallback(() => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setMode("endless");
    setTarget((prev) => getRandomWord(prev));
    setGuesses([]);
    setCurrentGuess("");
    setStatus("playing");
    setLastSubmittedRow(null);
    setToast(null);
    playSound("tick", settings.soundEnabled);
  }, [settings.soundEnabled]);

  const dispatchFinish = useCallback(
    (won: boolean, guessCount: number, word: string) => {
      if (finishedDispatchedRef.current || view.phase === "finished") return;
      finishedDispatchedRef.current = true;
      const score = won ? (7 - guessCount) * 100 : 0;
      const summary = won
        ? `Solved ${word} in ${guessCount}/${MAX_GUESSES} • Score ${score}`
        : `Missed ${word} after ${MAX_GUESSES} tries`;
      onAction({
        type: "finish",
        score,
        winnerIndex: 0,
        summary,
      });
    },
    [onAction, view.phase]
  );

  const submitGuess = useCallback(() => {
    if (status !== "playing") return;
    if (currentGuess.length < WORD_LENGTH) {
      setShakeCount((c) => c + 1);
      showToast("Not enough letters");
      playSound("tick", settings.soundEnabled);
      return;
    }
    if (!isValidGuess(currentGuess)) {
      setShakeCount((c) => c + 1);
      showToast("Use a valid 5-letter word");
      playSound("tick", settings.soundEnabled);
      return;
    }

    const rowIdx = guesses.length;
    const nextGuesses = [...guesses, currentGuess];
    const won = currentGuess === target;
    const lost = !won && nextGuesses.length >= MAX_GUESSES;
    const nextStatus: GameStatus = won ? "won" : lost ? "lost" : "playing";

    setGuesses(nextGuesses);
    setCurrentGuess("");
    setLastSubmittedRow(rowIdx);
    setStatus(nextStatus);

    if (won) {
      playSound("win", settings.soundEnabled);
      showToast(WIN_PRAISE[rowIdx] ?? "Solved!", 2400);
    } else if (lost) {
      playSound("capture", settings.soundEnabled);
      showToast(`The word was ${target}`, 3000);
    } else {
      playSound("tile", settings.soundEnabled);
    }

    // Update persisted stats
    setStats((prev) => {
      const next: PersistedStats = { ...prev };
      if (nextStatus !== "playing") {
        next.played = prev.played + 1;
        if (won) {
          next.wins = prev.wins + 1;
          next.currentStreak = prev.currentStreak + 1;
          next.bestStreak = Math.max(prev.bestStreak, next.currentStreak);
        } else {
          next.currentStreak = 0;
        }
      }
      if (mode === "daily") {
        next.dailyDate = dateKey;
        next.dailyGuesses = nextGuesses;
        next.dailyStatus = nextStatus;
      }
      saveStats(next);
      return next;
    });

    if (won || lost) {
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
      finishTimerRef.current = setTimeout(() => {
        dispatchFinish(won, nextGuesses.length, target);
      }, 1450);
    }
  }, [
    currentGuess,
    dateKey,
    dispatchFinish,
    guesses,
    mode,
    settings.soundEnabled,
    showToast,
    status,
    target,
  ]);

  const handleKey = useCallback(
    (key: string) => {
      if (status !== "playing") return;
      if (key === "ENTER") {
        submitGuess();
      } else if (key === "BACK") {
        setCurrentGuess((prev) => prev.slice(0, -1));
      } else if (/^[A-Z]$/.test(key) && currentGuess.length < WORD_LENGTH) {
        setCurrentGuess((prev) => prev + key);
      }
    },
    [currentGuess.length, status, submitGuess]
  );

  // Physical keyboard support
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        handleKey("ENTER");
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleKey("BACK");
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        handleKey(e.key.toUpperCase());
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKey]);

  const evaluations = useMemo(
    () => guesses.map((g) => evaluateGuess(g, target)),
    [guesses, target]
  );

  const keyStates = useMemo(() => {
    const map: Record<string, LetterState> = {};
    guesses.forEach((guess, r) => {
      const evalRow = evaluations[r];
      for (let c = 0; c < WORD_LENGTH; c++) {
        const ch = guess[c];
        const st = evalRow[c];
        const prev = map[ch];
        if (!prev || STATE_RANK[st] > STATE_RANK[prev]) {
          map[ch] = st;
        }
      }
    });
    return map;
  }, [evaluations, guesses]);

  const winRate = stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;

  return (
    <div className="flex-1 w-full max-w-xl mx-auto px-3 sm:px-5 py-3 sm:py-5 flex flex-col items-center justify-between gap-3 select-none relative">
      {/* Top Bar: Mode Toggle + Compact Stats */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-black/40 border border-white/10">
          <button
            type="button"
            onClick={() => switchMode("endless")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
              mode === "endless"
                ? "bg-[#d9ab4e] text-[#14110b] shadow-sm"
                : "text-[#c8c1b4] hover:text-white"
            )}
          >
            <InfinityIcon className="w-3.5 h-3.5" />
            Endless
          </button>
          <button
            type="button"
            onClick={() => switchMode("daily")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
              mode === "daily"
                ? "bg-[#d9ab4e] text-[#14110b] shadow-sm"
                : "text-[#c8c1b4] hover:text-white"
            )}
          >
            <Calendar className="w-3.5 h-3.5" />
            Daily
          </button>
        </div>

        <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-black/35 border border-white/10 text-xs">
          <div className="text-center leading-tight">
            <div className="font-mono font-bold text-[#f5f0e6]">{stats.played}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/50">Played</div>
          </div>
          <div className="w-px h-5 bg-white/10" />
          <div className="text-center leading-tight">
            <div className="font-mono font-bold text-emerald-300">{winRate}%</div>
            <div className="text-[9px] uppercase tracking-wider text-white/50">Win</div>
          </div>
          <div className="w-px h-5 bg-white/10" />
          <div className="text-center leading-tight">
            <div className="font-mono font-bold text-amber-300 flex items-center justify-center gap-0.5">
              <Flame className="w-3 h-3" />
              {stats.currentStreak}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-white/50">Streak</div>
          </div>
          <div className="w-px h-5 bg-white/10" />
          <div className="text-center leading-tight">
            <div className="font-mono font-bold text-[#f0c975] flex items-center justify-center gap-0.5">
              <Trophy className="w-3 h-3" />
              {stats.bestStreak}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-white/50">Best</div>
          </div>
        </div>
      </div>

      {/* Floating Toast */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-[#f5f0e6] text-[#111512] text-xs sm:text-sm font-bold shadow-xl border border-[#d9ab4e]/40 whitespace-nowrap"
        >
          {toast}
        </motion.div>
      )}

      {/* 6x5 Word Grid */}
      <div className="flex flex-col gap-1.5 sm:gap-2 my-auto py-1">
        {Array.from({ length: MAX_GUESSES }, (_, rowIdx) => {
          const isSubmitted = rowIdx < guesses.length;
          const isCurrent = rowIdx === guesses.length && status === "playing";
          const rowWord = isSubmitted ? guesses[rowIdx] : isCurrent ? currentGuess : "";
          const rowEval = isSubmitted ? evaluations[rowIdx] : null;
          const shouldFlip = isSubmitted && rowIdx === lastSubmittedRow;

          return (
            <motion.div
              key={isCurrent ? `row-${rowIdx}-shake-${shakeCount}` : `row-${rowIdx}`}
              initial={isCurrent && shakeCount > 0 ? { x: 0 } : false}
              animate={
                isCurrent && shakeCount > 0
                  ? { x: [0, -8, 8, -6, 6, -3, 3, 0] }
                  : { x: 0 }
              }
              transition={{ duration: 0.36 }}
              className="grid grid-cols-5 gap-1.5 sm:gap-2"
            >
              {Array.from({ length: WORD_LENGTH }, (_, colIdx) => {
                const letter = rowWord[colIdx] ?? "";
                const state = rowEval?.[colIdx] ?? null;

                return (
                  <motion.div
                    key={colIdx}
                    initial={shouldFlip ? { rotateX: -90 } : letter && isCurrent ? { scale: 1.08 } : false}
                    animate={{ rotateX: 0, scale: 1 }}
                    transition={
                      shouldFlip
                        ? { delay: colIdx * 0.11, duration: 0.32, ease: "easeOut" }
                        : { duration: 0.1 }
                    }
                    className={cn(
                      "w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center font-mono text-2xl sm:text-3xl font-extrabold uppercase border-2 transition-colors",
                      !state && !letter && "bg-black/25 border-white/14 text-[#f5f0e6]",
                      !state && letter && "bg-black/40 border-[#d9ab4e]/65 text-[#f5f0e6]",
                      state === "correct" &&
                        "bg-emerald-600/90 border-emerald-400 text-white shadow-[0_0_16px_rgba(16,185,129,0.28)]",
                      state === "present" &&
                        "bg-amber-500/85 border-amber-300 text-[#181104] shadow-[0_0_14px_rgba(245,158,11,0.22)]",
                      state === "absent" &&
                        "bg-slate-800/85 border-slate-600/70 text-slate-300"
                    )}
                  >
                    {letter}
                  </motion.div>
                );
              })}
            </motion.div>
          );
        })}
      </div>

      {/* Result Banner */}
      {status !== "playing" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md px-4 py-3 rounded-2xl bg-black/55 border border-[#d9ab4e]/40 backdrop-blur-md flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Sparkles
              className={cn(
                "w-5 h-5 shrink-0",
                status === "won" ? "text-emerald-300" : "text-amber-300"
              )}
            />
            <div className="leading-tight">
              <div className="text-sm font-bold text-[#f5f0e6]">
                {status === "won"
                  ? `Solved in ${guesses.length}/${MAX_GUESSES}!`
                  : `Word: ${target}`}
              </div>
              <div className="text-xs text-[#c8c1b4]">
                {status === "won"
                  ? `Score: ${(7 - guesses.length) * 100}`
                  : mode === "daily"
                    ? "Come back tomorrow or play Endless."
                    : "Better luck on the next word!"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {view.phase === "playing" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => dispatchFinish(status === "won", guesses.length, target)}
              >
                Finish
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={startNewEndless}>
              <RotateCcw className="w-3.5 h-3.5" />
              {mode === "daily" ? "Play Endless" : "Play Again"}
            </Button>
          </div>
        </motion.div>
      )}

      {/* On-Screen QWERTY Keyboard */}
      <div className="w-full flex flex-col gap-1.5 pt-1">
        {KEYBOARD_ROWS.map((row, rIdx) => (
          <div key={rIdx} className="flex items-center justify-center gap-1 sm:gap-1.5">
            {row.map((key) => {
              const isAction = key === "ENTER" || key === "BACK";
              const st = isAction ? undefined : keyStates[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey(key)}
                  disabled={status !== "playing"}
                  aria-label={key === "BACK" ? "Backspace" : key}
                  className={cn(
                    "h-11 sm:h-12 rounded-lg font-mono font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-default border flex items-center justify-center",
                    isAction
                      ? "px-2 sm:px-3.5 text-[10px] sm:text-xs bg-white/14 hover:bg-white/22 border-white/15 text-[#f5f0e6] min-w-[48px] sm:min-w-[64px]"
                      : "flex-1 max-w-[44px] text-xs sm:text-sm",
                    !isAction &&
                      !st &&
                      "bg-white/12 hover:bg-white/20 border-white/12 text-[#f5f0e6]",
                    st === "correct" &&
                      "bg-emerald-600/90 border-emerald-400 text-white",
                    st === "present" &&
                      "bg-amber-500/85 border-amber-300 text-[#181104]",
                    st === "absent" &&
                      "bg-slate-900/90 border-slate-700/70 text-slate-500"
                  )}
                >
                  {key === "BACK" ? <Delete className="w-4 h-4" /> : key}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
