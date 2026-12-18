"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bomb, Clock, Flag, RotateCcw, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";

type DifficultyKey = "beginner" | "intermediate" | "expert";
type BoardStatus = "ready" | "playing" | "won" | "lost";

interface Preset {
  key: DifficultyKey;
  label: string;
  cols: number;
  rows: number;
  mines: number;
}

const PRESETS: Record<DifficultyKey, Preset> = {
  beginner: { key: "beginner", label: "Beginner", cols: 9, rows: 9, mines: 10 },
  intermediate: { key: "intermediate", label: "Intermediate", cols: 14, rows: 14, mines: 30 },
  expert: { key: "expert", label: "Expert", cols: 18, rows: 14, mines: 50 },
};

const PRESET_LIST: readonly Preset[] = [
  PRESETS.beginner,
  PRESETS.intermediate,
  PRESETS.expert,
];

const BEST_TIME_KEY = "parlor_minesweeper_best_v1";

type BestTimes = Partial<Record<DifficultyKey, number>>;

interface Cell {
  row: number;
  col: number;
  isMine: boolean;
  adjacent: number;
  revealed: boolean;
  flagged: boolean;
  exploded: boolean;
}

const NUMBER_COLORS: Record<number, string> = {
  1: "text-sky-400 drop-shadow-[0_0_6px_rgba(56,189,248,0.55)]",
  2: "text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.55)]",
  3: "text-rose-400 drop-shadow-[0_0_6px_rgba(251,113,133,0.55)]",
  4: "text-violet-400 drop-shadow-[0_0_6px_rgba(167,139,250,0.55)]",
  5: "text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.55)]",
  6: "text-cyan-300 drop-shadow-[0_0_6px_rgba(103,232,249,0.55)]",
  7: "text-fuchsia-300 drop-shadow-[0_0_6px_rgba(240,171,252,0.55)]",
  8: "text-slate-300 drop-shadow-[0_0_6px_rgba(203,213,225,0.45)]",
};

function normalizeSize(raw: unknown): DifficultyKey {
  if (raw === "beginner" || raw === "intermediate" || raw === "expert") {
    return raw;
  }
  return "beginner";
}

function readBestTimes(): BestTimes {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as BestTimes;
  } catch {
    return {};
  }
}

function writeBestTime(key: DifficultyKey, seconds: number): BestTimes {
  const prev = readBestTimes();
  const current = prev[key];
  if (current === undefined || seconds < current) {
    const next: BestTimes = { ...prev, [key]: seconds };
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(BEST_TIME_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
    return next;
  }
  return prev;
}

function createEmptyGrid(rows: number, cols: number): Cell[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => ({
      row,
      col,
      isMine: false,
      adjacent: 0,
      revealed: false,
      flagged: false,
      exploded: false,
    }))
  );
}

function cloneGrid(grid: Cell[][]): Cell[][] {
  return grid.map((row) => row.map((cell) => ({ ...cell })));
}

function getNeighbors(r: number, c: number, rows: number, cols: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        out.push([nr, nc]);
      }
    }
  }
  return out;
}

function populateMines(
  grid: Cell[][],
  mineCount: number,
  safeR: number,
  safeC: number
): Cell[][] {
  const rows = grid.length;
  const cols = grid[0].length;
  const next = cloneGrid(grid);

  const candidates: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
      candidates.push([r, c]);
    }
  }

  // Fisher-Yates shuffle
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const count = Math.min(mineCount, candidates.length);
  for (let i = 0; i < count; i++) {
    const [r, c] = candidates[i];
    next[r][c].isMine = true;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (next[r][c].isMine) continue;
      let adj = 0;
      for (const [nr, nc] of getNeighbors(r, c, rows, cols)) {
        if (next[nr][nc].isMine) adj++;
      }
      next[r][c].adjacent = adj;
    }
  }

  return next;
}

function revealFlood(grid: Cell[][], startR: number, startC: number): number {
  const rows = grid.length;
  const cols = grid[0].length;
  const queue: [number, number][] = [[startR, startC]];
  let revealedNow = 0;

  while (queue.length > 0) {
    const pair = queue.shift();
    if (!pair) break;
    const [r, c] = pair;
    const cell = grid[r][c];
    if (cell.revealed || cell.flagged || cell.isMine) continue;
    cell.revealed = true;
    revealedNow++;
    if (cell.adjacent === 0) {
      for (const [nr, nc] of getNeighbors(r, c, rows, cols)) {
        const nb = grid[nr][nc];
        if (!nb.revealed && !nb.flagged && !nb.isMine) {
          queue.push([nr, nc]);
        }
      }
    }
  }

  return revealedNow;
}

function countRevealedSafe(grid: Cell[][]): number {
  let count = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell.revealed && !cell.isMine) count++;
    }
  }
  return count;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function MinesweeperBoard({
  view,
  onAction,
  events,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const initialDifficulty = normalizeSize(view.config?.size);
  const [difficulty, setDifficulty] = useState<DifficultyKey>(initialDifficulty);
  const preset = PRESETS[difficulty];

  const [grid, setGrid] = useState<Cell[][]>(() =>
    createEmptyGrid(preset.rows, preset.cols)
  );
  const [status, setStatus] = useState<BoardStatus>("ready");
  const [flagMode, setFlagMode] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bestTimes, setBestTimes] = useState<BestTimes>({});
  const [highScore, setHighScore] = useState(0);
  const [lastScore, setLastScore] = useState(0);

  const finishedRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);
  const propsRef = useRef({
    viewPhase: view.phase,
    onAction,
    soundEnabled: settings.soundEnabled,
  });

  useEffect(() => {
    propsRef.current = {
      viewPhase: view.phase,
      onAction,
      soundEnabled: settings.soundEnabled,
    };
  }, [view.phase, onAction, settings.soundEnabled]);

  const clearFinishTimer = useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearFinishTimer(), [clearFinishTimer]);

  // Hydrate best times and high score on mount
  useEffect(() => {
    setBestTimes(readBestTimes());
    setHighScore(getArcadeHighScore("minesweeper"));
  }, []);

  // Reset board helper
  const resetBoard = useCallback(
    (nextDiff: DifficultyKey) => {
      clearFinishTimer();
      const nextPreset = PRESETS[nextDiff];
      setDifficulty(nextDiff);
      setGrid(createEmptyGrid(nextPreset.rows, nextPreset.cols));
      setStatus("ready");
      setElapsedSec(0);
      setLastScore(0);
      finishedRef.current = false;
    },
    [clearFinishTimer]
  );

  // Sync when a fresh game starts from parent
  const startEventId = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i]?.type === "game_start") return events[i].id;
    }
    return null;
  }, [events]);

  const lastStartIdRef = useRef<string | null>(startEventId);
  const prevPhaseRef = useRef<string>(view.phase);

  useEffect(() => {
    const byEvent = startEventId !== null && startEventId !== lastStartIdRef.current;
    const byPhase = prevPhaseRef.current === "finished" && view.phase === "playing";
    prevPhaseRef.current = view.phase;
    if (byEvent) lastStartIdRef.current = startEventId;

    if (byEvent || byPhase) {
      resetBoard(normalizeSize(view.config?.size));
      setHighScore(getArcadeHighScore("minesweeper"));
      setBestTimes(readBestTimes());
    }
  }, [startEventId, view.phase, view.config?.size, resetBoard]);

  // Live timer while playing
  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const flagCount = useMemo(() => {
    let count = 0;
    for (const row of grid) {
      for (const cell of row) {
        if (cell.flagged) count++;
      }
    }
    return count;
  }, [grid]);

  const dispatchFinishOnce = useCallback(
    (score: number, winnerIndex: number | null, summary: string, delayMs = 0) => {
      const fire = () => {
        if (finishedRef.current || propsRef.current.viewPhase !== "playing") return;
        finishedRef.current = true;
        propsRef.current.onAction({
          type: "finish",
          score,
          winnerIndex,
          summary,
        });
      };
      if (delayMs > 0) {
        clearFinishTimer();
        finishTimerRef.current = window.setTimeout(fire, delayMs);
      } else {
        fire();
      }
    },
    [clearFinishTimer]
  );

  const finalizeLoss = useCallback(
    (next: Cell[][], hitR: number, hitC: number) => {
      next[hitR][hitC].exploded = true;
      for (const row of next) {
        for (const cell of row) {
          if (cell.isMine) cell.revealed = true;
        }
      }
      const safeCount = countRevealedSafe(next);
      setGrid(next);
      setStatus("lost");
      setLastScore(safeCount);
      playSound("capture", propsRef.current.soundEnabled);
      dispatchFinishOnce(
        safeCount,
        null,
        `Hit a mine after ${safeCount} safe tile${safeCount === 1 ? "" : "s"}`,
        750
      );
    },
    [dispatchFinishOnce]
  );

  const checkWinOrContinue = useCallback(
    (next: Cell[][], activeElapsed: number) => {
      const totalSafe = preset.rows * preset.cols - preset.mines;
      const revealedSafe = countRevealedSafe(next);
      if (revealedSafe >= totalSafe) {
        for (const row of next) {
          for (const cell of row) {
            if (cell.isMine) cell.flagged = true;
          }
        }
        const score = Math.max(100, preset.rows * preset.cols * 10 - activeElapsed * 5);
        setGrid(next);
        setStatus("won");
        setLastScore(score);
        if (saveArcadeHighScore("minesweeper", score)) {
          setHighScore(score);
        }
        setBestTimes(writeBestTime(difficulty, activeElapsed));
        playSound("win", propsRef.current.soundEnabled);
        dispatchFinishOnce(
          score,
          0,
          `Cleared ${preset.label} (${preset.cols}×${preset.rows}) in ${activeElapsed}s`,
          450
        );
      } else {
        setGrid(next);
        setStatus("playing");
        playSound("tile", propsRef.current.soundEnabled);
      }
    },
    [preset, difficulty, dispatchFinishOnce]
  );

  const toggleFlag = useCallback(
    (r: number, c: number) => {
      if (status === "won" || status === "lost") return;
      const target = grid[r]?.[c];
      if (!target || target.revealed) return;
      const next = cloneGrid(grid);
      next[r][c].flagged = !next[r][c].flagged;
      setGrid(next);
      playSound("tick", propsRef.current.soundEnabled);
    },
    [grid, status]
  );

  const handleCellClick = useCallback(
    (r: number, c: number) => {
      if (status === "won" || status === "lost") return;
      const cell = grid[r]?.[c];
      if (!cell) return;

      if (flagMode && !cell.revealed) {
        toggleFlag(r, c);
        return;
      }

      // Chord on revealed number tile
      if (cell.revealed && cell.adjacent > 0) {
        const neighbors = getNeighbors(r, c, preset.rows, preset.cols);
        const adjFlags = neighbors.filter(([nr, nc]) => grid[nr][nc].flagged).length;
        if (adjFlags !== cell.adjacent) return;

        const next = cloneGrid(grid);
        let hitMine: [number, number] | null = null;
        let changed = false;

        for (const [nr, nc] of neighbors) {
          const nb = next[nr][nc];
          if (nb.revealed || nb.flagged) continue;
          if (nb.isMine) {
            hitMine = [nr, nc];
            break;
          }
          const opened = revealFlood(next, nr, nc);
          if (opened > 0) changed = true;
        }

        if (hitMine) {
          finalizeLoss(next, hitMine[0], hitMine[1]);
        } else if (changed) {
          checkWinOrContinue(next, elapsedSec);
        }
        return;
      }

      if (cell.flagged || cell.revealed) return;

      // Guaranteed safe first click
      const working =
        status === "ready" ? populateMines(grid, preset.mines, r, c) : cloneGrid(grid);
      const activeElapsed = status === "ready" ? 0 : elapsedSec;

      if (working[r][c].isMine) {
        finalizeLoss(working, r, c);
        return;
      }

      revealFlood(working, r, c);
      checkWinOrContinue(working, activeElapsed);
    },
    [
      status,
      grid,
      flagMode,
      toggleFlag,
      preset,
      elapsedSec,
      finalizeLoss,
      checkWinOrContinue,
    ]
  );

  const minesRemaining = preset.mines - flagCount;
  const currentBestTime = bestTimes[difficulty];

  // Responsive tile size classes so 18x14 fits comfortably on desktop without scrolling
  const tileSizeClass =
    difficulty === "beginner"
      ? "w-8 h-8 sm:w-10 sm:h-10 text-base sm:text-lg"
      : difficulty === "intermediate"
        ? "w-6 h-6 sm:w-8 sm:h-8 text-xs sm:text-sm"
        : "w-[19px] h-[19px] sm:w-7 sm:h-7 text-[10px] sm:text-xs";

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-3 sm:px-5 sm:py-4 gap-3 select-none">
      {/* Header & Difficulty Pills */}
      <div className="w-full max-w-[640px] flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-500/30 bg-slate-900/85 backdrop-blur-md px-3.5 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
          {/* Counters */}
          <div className="flex items-center gap-3.5 sm:gap-5">
            <div className="inline-flex items-center gap-1.5">
              <Bomb className="w-4 h-4 text-rose-400" />
              <span className="font-mono text-lg sm:text-xl font-bold text-rose-200 tabular-nums min-w-[2.2ch]">
                {String(minesRemaining).padStart(2, "0")}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-sky-400" />
              <span className="font-mono text-lg sm:text-xl font-bold text-slate-100 tabular-nums">
                {formatTime(elapsedSec)}
              </span>
            </div>
            {currentBestTime !== undefined && (
              <div className="hidden sm:inline-flex items-center gap-1 text-xs text-amber-300/90">
                <Trophy className="w-3.5 h-3.5" />
                <span className="font-mono font-semibold tabular-nums">
                  {formatTime(currentBestTime)}
                </span>
              </div>
            )}
            {highScore > 0 && currentBestTime === undefined && (
              <div className="hidden sm:inline-flex items-center gap-1 text-xs text-amber-300/90">
                <Trophy className="w-3.5 h-3.5" />
                <span className="font-mono font-semibold tabular-nums">{highScore}</span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFlagMode((v) => !v)}
              aria-pressed={flagMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                flagMode
                  ? "bg-amber-500/25 border-amber-400/60 text-amber-200"
                  : "bg-slate-800/80 border-slate-600/40 text-slate-300 hover:bg-slate-700/80"
              }`}
            >
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              Flag {flagMode ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={() => resetBoard(difficulty)}
              aria-label="Restart board"
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600/40 text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preset Difficulty Pills (enabled before/between games) */}
        <div className="flex items-center justify-center gap-1.5">
          {PRESET_LIST.map((p) => {
            const active = p.key === difficulty;
            const disabled = status === "playing" && !active;
            return (
              <button
                key={p.key}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (status !== "playing") resetBoard(p.key);
                }}
                title={disabled ? "Finish or reset the current board to switch size" : `${p.cols}×${p.rows}, ${p.mines} mines`}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? "bg-amber-400/20 border-amber-400/60 text-amber-200"
                    : disabled
                      ? "bg-slate-900/40 border-slate-700/30 text-slate-500 cursor-not-allowed"
                      : "bg-slate-800/70 border-slate-600/35 text-slate-300 hover:bg-slate-700/70 cursor-pointer"
                }`}
              >
                {p.label}
                <span className="ml-1 opacity-70 font-mono text-[10px]">
                  {p.cols}×{p.rows}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Defeat / Victory Banner */}
      {(status === "lost" || status === "won") && (
        <div
          className={`flex items-center gap-3 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold shadow-lg ${
            status === "won"
              ? "bg-emerald-950/85 border-emerald-400/50 text-emerald-200"
              : "bg-rose-950/85 border-rose-400/50 text-rose-200"
          }`}
        >
          <span>
            {status === "won"
              ? `Cleared in ${elapsedSec}s! Score: ${lastScore.toLocaleString()}`
              : `Boom! Hit a mine after ${lastScore} safe tile${lastScore === 1 ? "" : "s"}.`}
          </span>
          <button
            type="button"
            onClick={() => resetBoard(difficulty)}
            className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Play Again
          </button>
        </div>
      )}

      {/* Tactical Slate Grid */}
      <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-auto">
        <div
          className="inline-grid gap-[2px] p-2 sm:p-2.5 rounded-2xl bg-slate-950/90 border border-slate-600/45 shadow-[0_14px_40px_rgba(0,0,0,0.55),inset_0_0_24px_rgba(15,23,42,0.9)]"
          style={{ gridTemplateColumns: `repeat(${preset.cols}, minmax(0, 1fr))` }}
          onContextMenu={(e) => e.preventDefault()}
          role="grid"
          aria-label={`Minesweeper ${preset.cols} by ${preset.rows} grid`}
        >
          {grid.map((row) =>
            row.map((cell) => {
              const wrongFlag = status === "lost" && cell.flagged && !cell.isMine;

              if (cell.revealed) {
                return (
                  <button
                    key={`${cell.row}-${cell.col}`}
                    type="button"
                    onClick={() => handleCellClick(cell.row, cell.col)}
                    className={`${tileSizeClass} rounded-[4px] flex items-center justify-center font-mono font-bold transition-colors ${
                      cell.exploded
                        ? "bg-rose-600 border border-rose-300 text-white shadow-[0_0_16px_rgba(244,63,94,0.85)]"
                        : cell.isMine
                          ? "bg-slate-800/95 border border-rose-500/40 text-rose-300"
                          : "bg-slate-900/90 border border-slate-800/90"
                    } ${cell.adjacent > 0 && !cell.isMine ? "cursor-pointer hover:bg-slate-800/80" : "cursor-default"}`}
                  >
                    {cell.isMine ? (
                      <Bomb className="w-[62%] h-[62%]" />
                    ) : cell.adjacent > 0 ? (
                      <span className={NUMBER_COLORS[cell.adjacent]}>{cell.adjacent}</span>
                    ) : null}
                  </button>
                );
              }

              return (
                <button
                  key={`${cell.row}-${cell.col}`}
                  type="button"
                  onClick={() => handleCellClick(cell.row, cell.col)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    toggleFlag(cell.row, cell.col);
                  }}
                  aria-label={`Row ${cell.row + 1} Column ${cell.col + 1}${cell.flagged ? " flagged" : ""}`}
                  className={`${tileSizeClass} rounded-[4px] flex items-center justify-center font-bold border-t border-l border-slate-400/35 border-b border-r border-slate-950/90 bg-gradient-to-br from-slate-600 to-slate-700 hover:from-slate-500 hover:to-slate-600 active:from-slate-800 active:to-slate-800 transition-colors cursor-pointer ${
                    wrongFlag ? "ring-1 ring-rose-400/80" : ""
                  }`}
                >
                  {cell.flagged && (
                    <Flag
                      className={`w-[58%] h-[58%] ${
                        wrongFlag
                          ? "text-rose-400 line-through"
                          : "text-amber-300 fill-amber-400/80 drop-shadow-[0_0_6px_rgba(251,191,36,0.65)]"
                      }`}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="text-[11px] text-slate-400 text-center">
        Left-click reveal • Right-click or Flag Mode to mark • Click a revealed number to chord
      </div>
    </div>
  );
}
