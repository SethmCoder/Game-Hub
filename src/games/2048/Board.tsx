"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";

const SIZE = 4;
const WIN_TILE = 2048;

type Direction = "left" | "right" | "up" | "down";

interface Tile {
  id: number;
  value: number;
  row: number;
  col: number;
  isNew?: boolean;
  isMerged?: boolean;
}

type Grid = (Tile | null)[][];

interface Snapshot {
  values: number[][];
  score: number;
  reached2048: boolean;
  keepPlaying: boolean;
}

function createEmptyGrid(): Grid {
  return Array.from({ length: SIZE }, () => Array<Tile | null>(SIZE).fill(null));
}

function getEmptyCells(grid: Grid): [number, number][] {
  const cells: [number, number][] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!grid[r][c]) cells.push([r, c]);
    }
  }
  return cells;
}

function spawnTile(grid: Grid, allocId: () => number): Grid {
  const empty = getEmptyCells(grid);
  if (empty.length === 0) return grid;
  const [row, col] = empty[Math.floor(Math.random() * empty.length)];
  const value = Math.random() < 0.9 ? 2 : 4;
  const next = grid.map((r) => [...r]);
  next[row][col] = { id: allocId(), value, row, col, isNew: true };
  return next;
}

function createInitialGrid(allocId: () => number): Grid {
  let grid = createEmptyGrid();
  grid = spawnTile(grid, allocId);
  grid = spawnTile(grid, allocId);
  return grid;
}

function gridFromValues(values: number[][], allocId: () => number): Grid {
  return values.map((rowVals, r) =>
    rowVals.map((val, c) => (val > 0 ? { id: allocId(), value: val, row: r, col: c } : null))
  );
}

function gridToValues(grid: Grid): number[][] {
  return grid.map((row) => row.map((tile) => (tile ? tile.value : 0)));
}

function getMaxTile(grid: Grid): number {
  let max = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = grid[r][c]?.value ?? 0;
      if (val > max) max = val;
    }
  }
  return max;
}

function hasMovesAvailable(grid: Grid): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const tile = grid[r][c];
      if (!tile) return true;
      if (r + 1 < SIZE && grid[r + 1][c]?.value === tile.value) return true;
      if (c + 1 < SIZE && grid[r][c + 1]?.value === tile.value) return true;
    }
  }
  return false;
}

function slideGrid(
  grid: Grid,
  direction: Direction,
  allocId: () => number
): { grid: Grid; moved: boolean; gained: number; mergedAny: boolean } {
  const next = createEmptyGrid();
  let moved = false;
  let gained = 0;
  let mergedAny = false;

  for (let line = 0; line < SIZE; line++) {
    const coords: [number, number][] = [];
    for (let step = 0; step < SIZE; step++) {
      if (direction === "left") coords.push([line, step]);
      else if (direction === "right") coords.push([line, SIZE - 1 - step]);
      else if (direction === "up") coords.push([step, line]);
      else coords.push([SIZE - 1 - step, line]);
    }

    const active: Tile[] = [];
    for (const [r, c] of coords) {
      const t = grid[r][c];
      if (t) active.push({ ...t, isNew: false, isMerged: false });
    }

    const compacted: Tile[] = [];
    let lastMerged = false;

    for (const tile of active) {
      const prev = compacted[compacted.length - 1];
      if (prev && !lastMerged && prev.value === tile.value) {
        const mergedVal = tile.value * 2;
        compacted[compacted.length - 1] = {
          id: allocId(),
          value: mergedVal,
          row: prev.row,
          col: prev.col,
          isMerged: true,
        };
        gained += mergedVal;
        mergedAny = true;
        moved = true;
        lastMerged = true;
      } else {
        compacted.push(tile);
        lastMerged = false;
      }
    }

    for (let i = 0; i < compacted.length; i++) {
      const [tr, tc] = coords[i];
      const tile = compacted[i];
      if (tile.row !== tr || tile.col !== tc) {
        moved = true;
      }
      next[tr][tc] = { ...tile, row: tr, col: tc };
    }
  }

  return { grid: next, moved, gained, mergedAny };
}

function getTileStyle(value: number): { bg: string; text: string; shadow?: string; fontSize: string } {
  switch (value) {
    case 2:
      return {
        bg: "linear-gradient(145deg, #f6efe0, #e9dcc2)",
        text: "#3a2b1c",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 4:
      return {
        bg: "linear-gradient(145deg, #efe0be, #dfc794)",
        text: "#352414",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 8:
      return {
        bg: "linear-gradient(145deg, #e5a96c, #cf8342)",
        text: "#fffaf0",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 16:
      return {
        bg: "linear-gradient(145deg, #dc834d, #bf5e2c)",
        text: "#fffaf0",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 32:
      return {
        bg: "linear-gradient(145deg, #cc5b3e, #a53c24)",
        text: "#fffaf0",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 64:
      return {
        bg: "linear-gradient(145deg, #b23232, #851d22)",
        text: "#fffaf0",
        shadow: "0 6px 18px rgba(178, 50, 50, 0.35)",
        fontSize: "text-2xl sm:text-4xl",
      };
    case 128:
      return {
        bg: "linear-gradient(145deg, #e6c167, #c99834)",
        text: "#1d1305",
        shadow: "0 6px 20px rgba(217, 171, 78, 0.35)",
        fontSize: "text-xl sm:text-3xl",
      };
    case 256:
      return {
        bg: "linear-gradient(145deg, #ecc968, #cfa02e)",
        text: "#1a1003",
        shadow: "0 8px 22px rgba(217, 171, 78, 0.45)",
        fontSize: "text-xl sm:text-3xl",
      };
    case 512:
      return {
        bg: "linear-gradient(145deg, #f3d26a, #d8a528)",
        text: "#170e02",
        shadow: "0 8px 24px rgba(235, 188, 66, 0.5)",
        fontSize: "text-xl sm:text-3xl",
      };
    case 1024:
      return {
        bg: "linear-gradient(145deg, #f8db76, #dfa620)",
        text: "#150c02",
        shadow: "0 10px 28px rgba(245, 200, 76, 0.58)",
        fontSize: "text-lg sm:text-2xl",
      };
    case 2048:
      return {
        bg: "linear-gradient(145deg, #fff0a6, #f0c042 45%, #c78b18)",
        text: "#1b1002",
        shadow: "0 0 28px rgba(255, 218, 102, 0.78), 0 8px 24px rgba(0,0,0,0.45)",
        fontSize: "text-lg sm:text-2xl",
      };
    default:
      return {
        bg: "linear-gradient(145deg, #9d6bff, #6d28d9 50%, #43148a)",
        text: "#faf5ff",
        shadow: "0 0 30px rgba(157, 107, 255, 0.72), 0 8px 24px rgba(0,0,0,0.5)",
        fontSize: value >= 10000 ? "text-sm sm:text-xl" : "text-lg sm:text-2xl",
      };
  }
}

export default function Board2048({
  view,
  onAction,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const nextIdRef = useRef(1);
  const allocId = useCallback(() => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    return id;
  }, []);

  const [grid, setGrid] = useState<Grid>(() => createInitialGrid(() => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    return id;
  }));
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [lastGain, setLastGain] = useState<{ amount: number; key: number } | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<Snapshot | null>(null);
  const [reached2048, setReached2048] = useState(false);
  const [keepPlaying, setKeepPlaying] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);

  const finishedDispatchedRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // SSR-safe best score hydration
  useEffect(() => {
    setBestScore(getArcadeHighScore("2048"));
  }, []);

  const finishGame = useCallback(
    (finalScore: number, maxTile: number) => {
      if (finishedDispatchedRef.current || view.phase === "finished") return;
      finishedDispatchedRef.current = true;
      saveArcadeHighScore("2048", finalScore);
      setBestScore((prev) => Math.max(prev, finalScore));
      onAction({
        type: "finish",
        score: finalScore,
        winnerIndex: 0,
        summary: `Reached ${maxTile} tile • Score ${finalScore.toLocaleString()}`,
      });
    },
    [onAction, view.phase]
  );

  const showWinOverlay = reached2048 && !keepPlaying && !isGameOver;

  const move = useCallback(
    (direction: Direction) => {
      if (isGameOver || showWinOverlay || view.phase === "finished") return;

      const { grid: slid, moved, gained, mergedAny } = slideGrid(grid, direction, allocId);
      if (!moved) return;

      setUndoSnapshot({
        values: gridToValues(grid),
        score,
        reached2048,
        keepPlaying,
      });

      const withSpawn = spawnTile(slid, allocId);
      const nextScore = score + gained;
      const maxTile = getMaxTile(withSpawn);

      setGrid(withSpawn);
      setScore(nextScore);

      if (gained > 0) {
        setLastGain((prev) => ({ amount: gained, key: (prev?.key ?? 0) + 1 }));
      }

      if (nextScore > bestScore) {
        setBestScore(nextScore);
        saveArcadeHighScore("2048", nextScore);
      }

      if (!reached2048 && maxTile >= WIN_TILE) {
        setReached2048(true);
        playSound("win", settings.soundEnabled);
      } else {
        playSound(mergedAny ? "tile" : "piece", settings.soundEnabled);
      }

      if (!hasMovesAvailable(withSpawn)) {
        setIsGameOver(true);
        finishGame(nextScore, maxTile);
      }
    },
    [
      allocId,
      bestScore,
      finishGame,
      grid,
      isGameOver,
      keepPlaying,
      reached2048,
      score,
      settings.soundEnabled,
      showWinOverlay,
      view.phase,
    ]
  );

  const handleUndo = useCallback(() => {
    if (!undoSnapshot || isGameOver || view.phase === "finished") return;
    setGrid(gridFromValues(undoSnapshot.values, allocId));
    setScore(undoSnapshot.score);
    setReached2048(undoSnapshot.reached2048);
    setKeepPlaying(undoSnapshot.keepPlaying);
    setUndoSnapshot(null);
    playSound("tick", settings.soundEnabled);
  }, [allocId, isGameOver, settings.soundEnabled, undoSnapshot, view.phase]);

  const handleRestart = useCallback(() => {
    if (view.phase === "finished") return;
    setGrid(createInitialGrid(allocId));
    setScore(0);
    setLastGain(null);
    setUndoSnapshot(null);
    setReached2048(false);
    setKeepPlaying(false);
    setIsGameOver(false);
    finishedDispatchedRef.current = false;
    playSound("tick", settings.soundEnabled);
  }, [allocId, settings.soundEnabled, view.phase]);

  // Keyboard navigation
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") {
        e.preventDefault();
        move("left");
      } else if (key === "arrowright" || key === "d") {
        e.preventDefault();
        move("right");
      } else if (key === "arrowup" || key === "w") {
        e.preventDefault();
        move("up");
      } else if (key === "arrowdown" || key === "s") {
        e.preventDefault();
        move("down");
      } else if ((key === "z" && (e.metaKey || e.ctrlKey)) || key === "u") {
        e.preventDefault();
        handleUndo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, move]);

  const flatTiles: Tile[] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const t = grid[r][c];
      if (t) flatTiles.push(t);
    }
  }
  const currentMaxTile = getMaxTile(grid);

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (!touchStartRef.current || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    const threshold = 26;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      move(dx > 0 ? "right" : "left");
    } else {
      move(dy > 0 ? "down" : "up");
    }
  }

  return (
    <div className="flex-1 w-full max-w-lg mx-auto px-4 py-4 sm:py-6 flex flex-col items-center justify-center gap-4 select-none">
      {/* Header: Scores & Controls */}
      <div className="w-full flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#f7d88b]">
            2048
          </h2>
          <p className="text-xs text-[#d6c6a8]/75">
            Join tiles to reach <span className="font-semibold text-[#f5f0e6]">2048</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-[82px] px-3 py-1.5 rounded-xl bg-black/45 border border-[#d9ab4e]/30 text-center">
            <div className="text-[10px] uppercase tracking-widest text-[#d6c6a8]/70 font-semibold">
              Score
            </div>
            <div className="font-mono text-lg font-bold text-[#f5f0e6] leading-tight">
              {score.toLocaleString()}
            </div>
            {lastGain && (
              <motion.span
                key={lastGain.key}
                initial={{ opacity: 1, y: 0 }}
                animate={{ opacity: 0, y: -18 }}
                transition={{ duration: 0.55 }}
                className="pointer-events-none absolute -top-2 right-2 font-mono text-xs font-extrabold text-[#f7d88b]"
              >
                +{lastGain.amount}
              </motion.span>
            )}
          </div>

          <div className="min-w-[82px] px-3 py-1.5 rounded-xl bg-black/45 border border-[#d9ab4e]/30 text-center">
            <div className="text-[10px] uppercase tracking-widest text-[#f0c975]/80 font-semibold flex items-center justify-center gap-1">
              <Trophy className="w-2.5 h-2.5" />
              Best
            </div>
            <div className="font-mono text-lg font-bold text-[#f7d88b] leading-tight">
              {bestScore.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="w-full flex items-center justify-between gap-2">
        <span className="text-xs text-[#d6c6a8]/70">
          Highest: <span className="font-mono font-semibold text-[#f5f0e6]">{currentMaxTile}</span>
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!undoSnapshot || isGameOver || view.phase === "finished"}
            onClick={handleUndo}
            title="Undo last move (U)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={view.phase === "finished"}
            onClick={handleRestart}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Board
          </Button>
        </div>
      </div>

      {/* 4x4 Parlor Board */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full aspect-square max-w-[420px] p-2.5 sm:p-3 rounded-3xl bg-gradient-to-br from-[#2c2116] via-[#21180f] to-[#17100a] border-2 border-[#d9ab4e]/45 table-rail touch-none"
      >
        {/* Background Slots */}
        <div className="grid grid-cols-4 grid-rows-4 gap-2 sm:gap-3 w-full h-full">
          {Array.from({ length: SIZE * SIZE }, (_, idx) => (
            <div
              key={idx}
              className="rounded-xl sm:rounded-2xl bg-black/35 border border-[#d9ab4e]/10 shadow-inner"
            />
          ))}
        </div>

        {/* Sliding Tile Layer */}
        <div className="pointer-events-none absolute inset-[6px]">
          {flatTiles.map((tile) => {
            const style = getTileStyle(tile.value);
            return (
              <div
                key={tile.id}
                className="absolute p-1 sm:p-1.5 transition-transform duration-120 ease-out"
                style={{
                  width: "25%",
                  height: "25%",
                  transform: `translate(${tile.col * 100}%, ${tile.row * 100}%)`,
                }}
              >
                <motion.div
                  initial={
                    tile.isNew
                      ? { scale: 0.4, opacity: 0 }
                      : tile.isMerged
                        ? { scale: 1.16 }
                        : false
                  }
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 520, damping: 28 }}
                  className={cn(
                    "w-full h-full rounded-xl sm:rounded-2xl flex items-center justify-center font-mono font-extrabold tracking-tight border border-white/20",
                    style.fontSize
                  )}
                  style={{
                    background: style.bg,
                    color: style.text,
                    boxShadow:
                      style.shadow ??
                      "0 4px 12px rgba(0,0,0,0.32), inset 0 1px 1px rgba(255,255,255,0.45)",
                  }}
                >
                  {tile.value}
                </motion.div>
              </div>
            );
          })}
        </div>

        {/* 2048 Victory Overlay */}
        {showWinOverlay && (
          <div className="absolute inset-0 z-20 rounded-3xl bg-[#1a1106]/82 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#d9ab4e]/25 border border-[#f0c975]/50 text-[#f7d88b] text-xs font-bold uppercase tracking-widest">
              <Sparkles className="w-4 h-4" />
              Tile Unlocked
            </div>
            <h3 className="font-display text-3xl sm:text-4xl font-bold text-[#fff0c2]">
              You made 2048!
            </h3>
            <p className="text-sm text-[#e3d4b8]/85 max-w-xs">
              Score: <span className="font-mono font-bold text-[#f7d88b]">{score.toLocaleString()}</span>.
              Keep pushing for 4096 or lock in your run now.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="primary"
                onClick={() => {
                  setKeepPlaying(true);
                  playSound("tick", settings.soundEnabled);
                }}
              >
                Keep Playing
              </Button>
              <Button
                variant="secondary"
                onClick={() => finishGame(score, currentMaxTile)}
              >
                Finish & Save
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile / Touch D-Pad */}
      <div className="flex flex-col items-center gap-1.5 sm:hidden">
        <Button
          size="sm"
          variant="secondary"
          className="w-14 h-11 rounded-xl"
          onClick={() => move("up")}
          aria-label="Slide up"
        >
          <ArrowUp className="w-5 h-5" />
        </Button>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            className="w-14 h-11 rounded-xl"
            onClick={() => move("left")}
            aria-label="Slide left"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="w-14 h-11 rounded-xl"
            onClick={() => move("down")}
            aria-label="Slide down"
          >
            <ArrowDown className="w-5 h-5" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="w-14 h-11 rounded-xl"
            onClick={() => move("right")}
            aria-label="Slide right"
          >
            <ArrowRight className="w-5 h-5" />
          </Button>
        </div>
      </div>

      <p className="text-[11px] text-[#d6c6a8]/60 text-center hidden sm:block">
        Use Arrow keys or WASD to slide • Press <span className="font-mono text-[#f0c975]">U</span> to undo
      </p>
    </div>
  );
}
