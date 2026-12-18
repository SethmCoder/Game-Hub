"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Eraser,
  Lightbulb,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  SUDOKU_DIFFICULTIES,
  SUDOKU_DIFFICULTY_LIST,
  boxIndex,
  calculateSudokuScore,
  findConflicts,
  formatDuration,
  generateSudokuPuzzle,
  isPeer,
  isValidSolution,
  type SudokuDifficulty,
  type SudokuPuzzle,
} from "./generator";

const MAX_MISTAKES = 3;
const MAX_HINTS = 3;
const BEST_TIMES_KEY = "parlor_sudoku_best_times_v1";

type BestTimes = Partial<Record<SudokuDifficulty, number>>;

interface HistoryEntry {
  values: number[];
  notes: number[];
  mistakes: number;
}

function loadBestTimes(): BestTimes {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(BEST_TIMES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as BestTimes;
  } catch {
    return {};
  }
}

function saveBestTime(difficulty: SudokuDifficulty, seconds: number): BestTimes {
  const prev = loadBestTimes();
  const current = prev[difficulty];
  if (typeof current === "number" && current <= seconds) return prev;
  const next: BestTimes = { ...prev, [difficulty]: seconds };
  try {
    window.localStorage.setItem(BEST_TIMES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function emptyNotes(): number[] {
  return new Array<number>(81).fill(0);
}

export default function SudokuBoard({
  view,
  onAction,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const [difficulty, setDifficulty] = useState<SudokuDifficulty>("medium");
  const [puzzle, setPuzzle] = useState<SudokuPuzzle>(() => generateSudokuPuzzle("medium"));
  const [values, setValues] = useState<number[]>(() => puzzle.givens.slice());
  /** Bitmask per cell: bit `d` (1..9) set means pencil mark `d` is active */
  const [notes, setNotes] = useState<number[]>(() => emptyNotes());
  const [hintedCells, setHintedCells] = useState<Set<number>>(() => new Set());
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<"playing" | "won" | "lost">("playing");
  const [finalScore, setFinalScore] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const [bestTimes, setBestTimes] = useState<BestTimes>(() => loadBestTimes());
  const [flashCells, setFlashCells] = useState<Set<number>>(() => new Set());
  const [shakeCell, setShakeCell] = useState<number | null>(null);

  const soundEnabledRef = useRef(settings.soundEnabled);
  const onActionRef = useRef(onAction);
  const finishedDispatchedRef = useRef(false);
  const prevViewPhaseRef = useRef(view.phase);

  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  const startNewPuzzle = useCallback((nextDiff: SudokuDifficulty) => {
    const next = generateSudokuPuzzle(nextDiff);
    setDifficulty(nextDiff);
    setPuzzle(next);
    setValues(next.givens.slice());
    setNotes(emptyNotes());
    setHintedCells(new Set());
    setSelected(null);
    setMistakes(0);
    setHintsUsed(0);
    setHistory([]);
    setElapsedSec(0);
    setPaused(false);
    setStatus("playing");
    setFinalScore(0);
    setIsNewBest(false);
    setFlashCells(new Set());
    setShakeCell(null);
    finishedDispatchedRef.current = false;
  }, []);

  const retrySamePuzzle = useCallback(() => {
    setValues(puzzle.givens.slice());
    setNotes(emptyNotes());
    setHintedCells(new Set());
    setSelected(null);
    setMistakes(0);
    setHintsUsed(0);
    setHistory([]);
    setElapsedSec(0);
    setPaused(false);
    setStatus("playing");
    setFinalScore(0);
    setIsNewBest(false);
    setFlashCells(new Set());
    setShakeCell(null);
    finishedDispatchedRef.current = false;
  }, [puzzle]);

  // Reset when the outer GameRoomShell triggers a fresh game
  useEffect(() => {
    const prev = prevViewPhaseRef.current;
    prevViewPhaseRef.current = view.phase;
    if (prev !== "playing" && view.phase === "playing") {
      startNewPuzzle(difficulty);
    }
  }, [view.phase, difficulty, startNewPuzzle]);

  // 1-second active timer
  useEffect(() => {
    if (status !== "playing" || paused) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, paused]);

  const conflicts = useMemo(() => findConflicts(values), [values]);

  /** Count how many times each digit 1..9 is currently placed correctly */
  const remainingCounts = useMemo(() => {
    const counts = new Array<number>(10).fill(9);
    for (let i = 0; i < 81; i++) {
      const v = values[i];
      if (v >= 1 && v <= 9 && v === puzzle.solution[i]) {
        counts[v] = Math.max(0, counts[v] - 1);
      }
    }
    return counts;
  }, [values, puzzle.solution]);

  const triggerFlash = useCallback((indices: number[]) => {
    if (indices.length === 0) return;
    setFlashCells(new Set(indices));
    window.setTimeout(() => {
      setFlashCells(new Set());
    }, 520);
  }, []);

  const checkCompletedUnits = useCallback(
    (nextValues: number[], idx: number, prevValues: number[]) => {
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      const b = boxIndex(r, c);
      const completed: number[] = [];

      const isUnitDone = (arr: number[], cells: number[]) =>
        cells.every((i) => arr[i] === puzzle.solution[i]);

      const rowCells = Array.from({ length: 9 }, (_, k) => r * 9 + k);
      if (!isUnitDone(prevValues, rowCells) && isUnitDone(nextValues, rowCells)) {
        completed.push(...rowCells);
      }

      const colCells = Array.from({ length: 9 }, (_, k) => k * 9 + c);
      if (!isUnitDone(prevValues, colCells) && isUnitDone(nextValues, colCells)) {
        completed.push(...colCells);
      }

      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      const boxCells: number[] = [];
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
          boxCells.push((br + dr) * 9 + (bc + dc));
        }
      }
      if (!isUnitDone(prevValues, boxCells) && isUnitDone(nextValues, boxCells)) {
        completed.push(...boxCells);
      }

      if (completed.length > 0) {
        triggerFlash(completed);
      }
    },
    [puzzle.solution, triggerFlash]
  );

  const handleVictory = useCallback(
    (nextMistakes: number, nextHints: number) => {
      const score = calculateSudokuScore(difficulty, elapsedSec, nextMistakes, nextHints);
      const prevBest = bestTimes[difficulty];
      const beatBest = typeof prevBest !== "number" || elapsedSec < prevBest;
      const updated = saveBestTime(difficulty, elapsedSec);
      saveArcadeHighScore("sudoku", score);
      setBestTimes(updated);
      setFinalScore(score);
      setIsNewBest(beatBest);
      setStatus("won");
      playSound("win", soundEnabledRef.current);

      if (!finishedDispatchedRef.current && view.phase === "playing") {
        finishedDispatchedRef.current = true;
        onActionRef.current({
          type: "finish",
          score,
          summary: `${SUDOKU_DIFFICULTIES[difficulty].label} solved in ${formatDuration(elapsedSec)} • ${score.toLocaleString()} pts`,
        });
      }
    },
    [difficulty, elapsedSec, bestTimes, view.phase]
  );

  const applyDigit = useCallback(
    (digit: number) => {
      if (status !== "playing" || paused || selected === null) return;
      if (puzzle.givens[selected] !== 0) return;

      if (notesMode) {
        if (values[selected] !== 0 && values[selected] === puzzle.solution[selected]) return;
        const nextValues = values[selected] !== 0 ? values.slice() : values;
        if (values[selected] !== 0) nextValues[selected] = 0;
        const nextNotes = notes.slice();
        nextNotes[selected] ^= 1 << digit;
        setHistory((h) => [...h, { values: values.slice(), notes: notes.slice(), mistakes }]);
        setValues(nextValues);
        setNotes(nextNotes);
        playSound("tick", soundEnabledRef.current);
        return;
      }

      // Already locked with the right digit
      if (values[selected] === puzzle.solution[selected]) return;
      // Clicking the same wrong digit again clears it
      if (values[selected] === digit) {
        const nextValues = values.slice();
        nextValues[selected] = 0;
        setHistory((h) => [...h, { values: values.slice(), notes: notes.slice(), mistakes }]);
        setValues(nextValues);
        playSound("tick", soundEnabledRef.current);
        return;
      }

      const nextValues = values.slice();
      const nextNotes = notes.slice();
      nextValues[selected] = digit;
      nextNotes[selected] = 0;

      const isCorrect = digit === puzzle.solution[selected];
      let nextMistakes = mistakes;

      if (isCorrect) {
        // Auto-clear matching pencil mark from all peer cells
        const bit = 1 << digit;
        for (let i = 0; i < 81; i++) {
          if (isPeer(selected, i)) {
            nextNotes[i] &= ~bit;
          }
        }
        checkCompletedUnits(nextValues, selected, values);
        playSound("tile", soundEnabledRef.current);
      } else {
        nextMistakes = mistakes + 1;
        setShakeCell(selected);
        window.setTimeout(() => setShakeCell(null), 320);
        playSound("piece", soundEnabledRef.current);
      }

      setHistory((h) => [...h, { values: values.slice(), notes: notes.slice(), mistakes }]);
      setValues(nextValues);
      setNotes(nextNotes);
      setMistakes(nextMistakes);

      if (nextMistakes >= MAX_MISTAKES) {
        setStatus("lost");
      } else if (isCorrect && isValidSolution(nextValues)) {
        handleVictory(nextMistakes, hintsUsed);
      }
    },
    [
      status,
      paused,
      selected,
      puzzle.givens,
      puzzle.solution,
      notesMode,
      values,
      notes,
      mistakes,
      hintsUsed,
      checkCompletedUnits,
      handleVictory,
    ]
  );

  const handleErase = useCallback(() => {
    if (status !== "playing" || paused || selected === null) return;
    if (puzzle.givens[selected] !== 0) return;
    if (values[selected] === 0 && notes[selected] === 0) return;
    const nextValues = values.slice();
    const nextNotes = notes.slice();
    nextValues[selected] = 0;
    nextNotes[selected] = 0;
    setHistory((h) => [...h, { values: values.slice(), notes: notes.slice(), mistakes }]);
    setValues(nextValues);
    setNotes(nextNotes);
    playSound("tick", soundEnabledRef.current);
  }, [status, paused, selected, puzzle.givens, values, notes, mistakes]);

  const handleUndo = useCallback(() => {
    if (status !== "playing" || paused || history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setValues(last.values);
    setNotes(last.notes);
    playSound("tick", soundEnabledRef.current);
  }, [status, paused, history]);

  const handleHint = useCallback(() => {
    if (status !== "playing" || paused || hintsUsed >= MAX_HINTS) return;

    let target = selected;
    if (target === null || values[target] === puzzle.solution[target]) {
      const empties: number[] = [];
      for (let i = 0; i < 81; i++) {
        if (values[i] !== puzzle.solution[i]) empties.push(i);
      }
      if (empties.length === 0) return;
      target = empties[Math.floor(Math.random() * empties.length)];
    }

    const answer = puzzle.solution[target];
    const nextValues = values.slice();
    const nextNotes = notes.slice();
    nextValues[target] = answer;
    nextNotes[target] = 0;
    const bit = 1 << answer;
    for (let i = 0; i < 81; i++) {
      if (isPeer(target, i)) nextNotes[i] &= ~bit;
    }

    const nextHints = hintsUsed + 1;
    setSelected(target);
    setHistory((h) => [...h, { values: values.slice(), notes: notes.slice(), mistakes }]);
    setValues(nextValues);
    setNotes(nextNotes);
    setHintsUsed(nextHints);
    setHintedCells((prev) => new Set(prev).add(target!));
    checkCompletedUnits(nextValues, target, values);
    playSound("chip", soundEnabledRef.current);

    if (isValidSolution(nextValues)) {
      handleVictory(mistakes, nextHints);
    }
  }, [
    status,
    paused,
    hintsUsed,
    selected,
    values,
    notes,
    mistakes,
    puzzle.solution,
    checkCompletedUnits,
    handleVictory,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "p" || e.key === "P") {
        if (status === "playing") {
          e.preventDefault();
          setPaused((p) => !p);
        }
        return;
      }

      if (status !== "playing" || paused) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        applyDigit(Number(e.key));
        return;
      }

      if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        e.preventDefault();
        handleErase();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "n") {
        e.preventDefault();
        setNotesMode((m) => !m);
        return;
      }
      if (lower === "h") {
        e.preventDefault();
        handleHint();
        return;
      }
      if (lower === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        lower === "w" ||
        lower === "a" ||
        lower === "s" ||
        lower === "d"
      ) {
        e.preventDefault();
        setSelected((cur) => {
          if (cur === null) return 40; // center
          let r = Math.floor(cur / 9);
          let c = cur % 9;
          if (e.key === "ArrowUp" || lower === "w") r = (r + 8) % 9;
          if (e.key === "ArrowDown" || lower === "s") r = (r + 1) % 9;
          if (e.key === "ArrowLeft" || lower === "a") c = (c + 8) % 9;
          if (e.key === "ArrowRight" || lower === "d") c = (c + 1) % 9;
          return r * 9 + c;
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [status, paused, applyDigit, handleErase, handleUndo, handleHint]);

  const selectedVal = selected !== null ? values[selected] : 0;
  const activeBest = bestTimes[difficulty];
  const hintsLeft = MAX_HINTS - hintsUsed;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col lg:flex-row items-center justify-center gap-3 sm:gap-5 lg:gap-7 px-2 sm:px-4 py-2 overflow-y-auto">
      {/* Left: Difficulty bar + 9x9 Sudoku Grid */}
      <div className="flex flex-col items-center gap-2.5 w-full max-w-[492px]">
        {/* Difficulty selector + mobile compact stats */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-black/35 border border-white/10 backdrop-blur-sm">
            {SUDOKU_DIFFICULTY_LIST.map((diff) => {
              const active = diff === difficulty;
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => startNewPuzzle(diff)}
                  className={cn(
                    "px-2.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer",
                    active
                      ? "bg-[#d9ab4e] text-[#14110b] shadow-sm"
                      : "text-[#c8c1b4] hover:text-white hover:bg-white/6"
                  )}
                >
                  {SUDOKU_DIFFICULTIES[diff].label}
                </button>
              );
            })}
          </div>

          {/* Mobile stats row */}
          <div className="flex lg:hidden items-center gap-2 text-xs text-[#d6d0c4]">
            <span
              className={cn(
                "px-2 py-1 rounded-lg bg-black/35 border font-mono",
                mistakes >= 2 ? "border-rose-400/50 text-rose-300" : "border-white/10"
              )}
            >
              {mistakes}/{MAX_MISTAKES}
            </span>
            <span className="px-2 py-1 rounded-lg bg-black/35 border border-white/10 font-mono tabular-nums">
              {formatDuration(elapsedSec)}
            </span>
            <button
              type="button"
              onClick={() => status === "playing" && setPaused((p) => !p)}
              aria-label={paused ? "Resume timer" : "Pause timer"}
              className="w-7 h-7 rounded-lg bg-black/35 border border-white/10 flex items-center justify-center text-[#d6d0c4] hover:text-white cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* The 9x9 Grid */}
        <div className="relative w-full aspect-square max-h-[min(62vh,492px)] lg:max-h-[min(74vh,504px)] rounded-2xl p-1.5 sm:p-2 bg-gradient-to-b from-[#1e2438] to-[#121624] border-2 border-[#d9ab4e]/55 shadow-[0_20px_50px_rgba(0,0,0,0.6),0_0_32px_rgba(99,102,241,0.16)]">
          <div
            role="grid"
            aria-label="Sudoku 9 by 9 board"
            className="w-full h-full grid grid-cols-9 grid-rows-9 rounded-xl overflow-hidden bg-[#0e1220] border border-[#d9ab4e]/45"
          >
            {values.map((val, idx) => {
              const r = Math.floor(idx / 9);
              const c = idx % 9;
              const isGiven = puzzle.givens[idx] !== 0;
              const isSelected = selected === idx;
              const isRelated = selected !== null && isPeer(selected, idx);
              const isSameDigit = selectedVal !== 0 && val === selectedVal && !isSelected;
              const isWrong = val !== 0 && !isGiven && val !== puzzle.solution[idx];
              const isConflict = conflicts.has(idx);
              const isHinted = hintedCells.has(idx);
              const isFlashing = flashCells.has(idx);
              const isShaking = shakeCell === idx;
              const isAltBox = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1;
              const noteMask = notes[idx];

              return (
                <button
                  key={idx}
                  type="button"
                  role="gridcell"
                  aria-label={`Row ${r + 1} column ${c + 1}${val ? `, ${val}` : ", empty"}`}
                  aria-selected={isSelected}
                  onClick={() => {
                    if (status === "playing" && !paused) setSelected(idx);
                  }}
                  className={cn(
                    "relative flex items-center justify-center select-none transition-colors duration-100 cursor-pointer focus:outline-none",
                    // Crisp inner grid lines + bold brass 3x3 dividers
                    c < 8 && (c === 2 || c === 5 ? "border-r-2 border-r-[#d9ab4e]/60" : "border-r border-r-white/12"),
                    r < 8 && (r === 2 || r === 5 ? "border-b-2 border-b-[#d9ab4e]/60" : "border-b border-b-white/12"),
                    // Base box tint
                    isAltBox ? "bg-[#151b2e]" : "bg-[#101524]",
                    // Peer highlight
                    isRelated && !isSelected && "bg-[#232c4a]/85",
                    // Same-digit highlight
                    isSameDigit && "bg-indigo-500/35",
                    // Conflict / wrong tint
                    (isWrong || isConflict) && !isSelected && "bg-rose-500/22",
                    // Selected cell
                    isSelected && "bg-[#d9ab4e]/28 ring-2 ring-inset ring-[#f0c975] z-10",
                    // Unit-complete flash
                    isFlashing && "bg-emerald-400/30",
                    isShaking && "bg-rose-500/45"
                  )}
                >
                  {val !== 0 ? (
                    <span
                      className={cn(
                        "font-mono tabular-nums text-lg sm:text-2xl leading-none transition-transform",
                        isGiven
                          ? "font-extrabold text-[#f5f0e6]"
                          : isWrong
                            ? "font-bold text-rose-400"
                            : isHinted
                              ? "font-bold text-amber-300"
                              : "font-semibold text-sky-300"
                      )}
                    >
                      {val}
                    </span>
                  ) : noteMask !== 0 ? (
                    <span className="grid grid-cols-3 grid-rows-3 w-full h-full p-0.5 place-items-center">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                        const on = (noteMask & (1 << d)) !== 0;
                        return (
                          <span
                            key={d}
                            className={cn(
                              "text-[8px] sm:text-[10px] leading-none font-mono",
                              on
                                ? selectedVal === d
                                  ? "text-amber-300 font-bold"
                                  : "text-[#9aa4c2]"
                                : "opacity-0"
                            )}
                          >
                            {d}
                          </span>
                        );
                      })}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Paused Overlay */}
          {paused && status === "playing" && (
            <div className="absolute inset-0 z-20 rounded-2xl bg-[#0b0e19]/92 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#d9ab4e]/15 border border-[#d9ab4e]/40 text-[#f0c975] flex items-center justify-center">
                <Pause className="w-6 h-6" />
              </div>
              <h3 className="font-display text-2xl font-semibold text-[#f5f0e6]">Paused</h3>
              <p className="text-xs text-[#b3aca0]">Board hidden while timer is stopped.</p>
              <Button variant="primary" size="md" onClick={() => setPaused(false)}>
                <Play className="w-4 h-4" /> Resume
              </Button>
            </div>
          )}

          {/* Victory Overlay */}
          {status === "won" && (
            <div className="absolute inset-0 z-20 rounded-2xl bg-[#0b0e19]/88 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#d9ab4e]/20 border border-[#d9ab4e]/55 text-[#f0c975] flex items-center justify-center shadow-lg">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                {SUDOKU_DIFFICULTIES[difficulty].label} Complete
              </div>
              <h3 className="font-display text-3xl font-semibold text-[#f5f0e6]">
                {finalScore.toLocaleString()} pts
              </h3>
              <div className="flex items-center gap-3 text-xs text-[#c8c1b4]">
                <span className="font-mono">Time: {formatDuration(elapsedSec)}</span>
                <span>&bull;</span>
                <span className="font-mono">Mistakes: {mistakes}/{MAX_MISTAKES}</span>
              </div>
              {isNewBest && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-[11px] font-semibold text-amber-200">
                  <Sparkles className="w-3 h-3" /> New Best Time!
                </span>
              )}
              <Button
                variant="primary"
                size="md"
                onClick={() => startNewPuzzle(difficulty)}
                className="mt-1"
              >
                <RotateCcw className="w-4 h-4" /> New Puzzle
              </Button>
            </div>
          )}

          {/* Out of Mistakes Overlay */}
          {status === "lost" && (
            <div className="absolute inset-0 z-20 rounded-2xl bg-[#0b0e19]/90 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-rose-400">
                {MAX_MISTAKES} / {MAX_MISTAKES} Mistakes
              </div>
              <h3 className="font-display text-2xl font-semibold text-[#f5f0e6]">
                Puzzle Over
              </h3>
              <p className="text-xs text-[#b3aca0] max-w-xs">
                Try the exact same grid again with a clean slate, or deal a fresh puzzle.
              </p>
              <div className="flex items-center gap-2.5 mt-1">
                <Button variant="secondary" size="md" onClick={retrySamePuzzle}>
                  Retry Grid
                </Button>
                <Button variant="primary" size="md" onClick={() => startNewPuzzle(difficulty)}>
                  <RotateCcw className="w-4 h-4" /> New Puzzle
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Desktop Stats, Tool Actions & 1–9 Number Pad */}
      <aside className="w-full max-w-[492px] lg:w-64 shrink-0 flex flex-col gap-3">
        {/* Desktop Stats Card */}
        <div className="hidden lg:flex flex-col gap-3 p-4 rounded-2xl bg-black/35 border border-white/12 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9d968a]">
                Time
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#f5f0e6]">
                {formatDuration(elapsedSec)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => status === "playing" && setPaused((p) => !p)}
              disabled={status !== "playing"}
              aria-label={paused ? "Resume timer" : "Pause timer"}
              className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 flex items-center justify-center text-[#f5f0e6] transition-colors cursor-pointer disabled:opacity-40"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
            <div className="p-2.5 rounded-xl bg-black/30 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-[#9d968a]">Mistakes</div>
              <div
                className={cn(
                  "text-base font-bold font-mono mt-0.5",
                  mistakes >= 2 ? "text-rose-400" : "text-[#f5f0e6]"
                )}
              >
                {mistakes} / {MAX_MISTAKES}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-black/30 border border-white/8">
              <div className="text-[10px] uppercase tracking-wider text-[#9d968a]">Best</div>
              <div className="text-base font-bold font-mono text-amber-300 mt-0.5">
                {typeof activeBest === "number" ? formatDuration(activeBest) : "—"}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={status !== "playing" || paused || history.length === 0}
            className="flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 rounded-xl bg-black/35 hover:bg-white/10 border border-white/12 text-[#e5dfd3] text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-4 h-4" />
            Undo
          </button>
          <button
            type="button"
            onClick={handleErase}
            disabled={status !== "playing" || paused || selected === null}
            className="flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 rounded-xl bg-black/35 hover:bg-white/10 border border-white/12 text-[#e5dfd3] text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Eraser className="w-4 h-4" />
            Erase
          </button>
          <button
            type="button"
            onClick={() => setNotesMode((m) => !m)}
            aria-pressed={notesMode}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 rounded-xl border text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer",
              notesMode
                ? "bg-indigo-500/30 border-indigo-400 text-indigo-100 shadow-[0_0_16px_rgba(99,102,241,0.3)]"
                : "bg-black/35 hover:bg-white/10 border-white/12 text-[#e5dfd3]"
            )}
          >
            <Pencil className="w-4 h-4" />
            Notes
            <span
              className={cn(
                "absolute top-1 right-1 px-1 rounded text-[8px] font-bold uppercase",
                notesMode ? "bg-indigo-400 text-slate-950" : "bg-white/10 text-white/55"
              )}
            >
              {notesMode ? "On" : "Off"}
            </span>
          </button>
          <button
            type="button"
            onClick={handleHint}
            disabled={status !== "playing" || paused || hintsLeft <= 0}
            className="relative flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 rounded-xl bg-black/35 hover:bg-white/10 border border-white/12 text-[#e5dfd3] text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Lightbulb className="w-4 h-4 text-amber-300" />
            Hint
            <span className="absolute top-1 right-1.5 font-mono text-[9px] font-bold text-amber-300">
              {hintsLeft}
            </span>
          </button>
        </div>

        {/* 1–9 Number Pad (9-across on mobile, 3x3 on desktop) */}
        <div className="grid grid-cols-9 lg:grid-cols-3 gap-1.5 sm:gap-2">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
            const left = remainingCounts[digit];
            const done = left === 0;
            const highlighted = selectedVal === digit;
            return (
              <button
                key={digit}
                type="button"
                onClick={() => applyDigit(digit)}
                disabled={status !== "playing" || paused}
                className={cn(
                  "relative flex flex-col items-center justify-center h-11 sm:h-12 lg:h-14 rounded-xl border font-mono transition-all cursor-pointer active:scale-95 disabled:opacity-40",
                  done
                    ? "bg-black/20 border-white/6 text-white/25"
                    : highlighted
                      ? "bg-[#d9ab4e]/25 border-[#d9ab4e] text-[#f5f0e6] shadow-sm"
                      : "bg-[#171c2d]/90 hover:bg-[#222944] border-white/14 text-[#f5f0e6]"
                )}
              >
                <span className="text-base sm:text-xl font-bold leading-none">{digit}</span>
                {!done && (
                  <span className="hidden lg:block text-[9px] text-[#9aa4c2] mt-0.5 leading-none">
                    {left} left
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Desktop New Puzzle + compact shortcut legend */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => startNewPuzzle(difficulty)}
          className="hidden lg:flex w-full h-9 bg-white/8 border-white/14 text-[#f5f0e6] hover:bg-white/14"
        >
          <RotateCcw className="w-3.5 h-3.5" /> New {SUDOKU_DIFFICULTIES[difficulty].label} Puzzle
        </Button>

        <p className="hidden lg:block text-[10px] text-center text-[#9d968a] leading-relaxed">
          Keys: <span className="text-[#d6d0c4]">1–9</span> place &bull;{" "}
          <span className="text-[#d6d0c4]">N</span> notes &bull;{" "}
          <span className="text-[#d6d0c4]">H</span> hint &bull;{" "}
          <span className="text-[#d6d0c4]">Z</span> undo &bull;{" "}
          <span className="text-[#d6d0c4]">P</span> pause
        </p>
      </aside>
    </div>
  );
}
