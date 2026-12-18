"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Palette,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound, type SoundEffect } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Constants & Types                                                          */
/* -------------------------------------------------------------------------- */

const COLS = 10;
const VISIBLE_ROWS = 20;
const HIDDEN_ROWS = 2;
const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

const CELL = 30;
const BOARD_W = COLS * CELL; // 300
const BOARD_H = VISIBLE_ROWS * CELL; // 600
const LOGICAL_W = 580;
const LOGICAL_H = 660;
const BOARD_X = (LOGICAL_W - BOARD_W) / 2; // 140
const BOARD_Y = (LOGICAL_H - BOARD_H) / 2; // 30

const LOCK_DELAY = 0.45;
const MAX_LOCK_RESETS = 15;
const CLEAR_FLASH_DURATION = 0.13;
const DAS_DELAY = 0.14;
const ARR_INTERVAL = 0.042;
const SOFT_DROP_INTERVAL = 0.042;

type PieceType = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
type Rotation = 0 | 1 | 2 | 3;

const ALL_PIECES: readonly PieceType[] = ["I", "O", "T", "S", "Z", "J", "L"];

interface BlockColor {
  light: string;
  mid: string;
  dark: string;
  glow: string;
  border: string;
}

interface TetrisTheme {
  id: string;
  name: string;
  swatch: string;
  bgTop: string;
  bgBottom: string;
  ambientGlow: string;
  boardBg: string;
  panelBg: string;
  gridLine: string;
  frameBorder: string;
  frameAccent: string;
  labelColor: string;
  pieces: Record<PieceType, BlockColor>;
}

const THEMES: readonly TetrisTheme[] = [
  {
    id: "prism-neon",
    name: "Prism Neon",
    swatch: "bg-cyan-400",
    bgTop: "#09152a",
    bgBottom: "#040914",
    ambientGlow: "rgba(56, 189, 248, 0.14)",
    boardBg: "rgba(5, 11, 24, 0.92)",
    panelBg: "rgba(8, 18, 38, 0.82)",
    gridLine: "rgba(148, 163, 184, 0.09)",
    frameBorder: "rgba(56, 189, 248, 0.38)",
    frameAccent: "#7dd3fc",
    labelColor: "rgba(186, 230, 253, 0.78)",
    pieces: {
      I: { light: "#a5f3fc", mid: "#22d3ee", dark: "#0e7490", glow: "rgba(34, 211, 238, 0.65)", border: "rgba(207, 250, 254, 0.75)" },
      O: { light: "#fef08a", mid: "#facc15", dark: "#a16207", glow: "rgba(250, 204, 21, 0.62)", border: "rgba(254, 249, 195, 0.78)" },
      T: { light: "#e9d5ff", mid: "#a855f7", dark: "#6b21a8", glow: "rgba(168, 85, 247, 0.65)", border: "rgba(243, 232, 255, 0.75)" },
      S: { light: "#a7f3d0", mid: "#10b981", dark: "#047857", glow: "rgba(16, 185, 129, 0.62)", border: "rgba(209, 250, 229, 0.75)" },
      Z: { light: "#fecdd3", mid: "#f43f5e", dark: "#be123c", glow: "rgba(244, 63, 94, 0.65)", border: "rgba(255, 228, 230, 0.75)" },
      J: { light: "#bfdbfe", mid: "#3b82f6", dark: "#1d4ed8", glow: "rgba(59, 130, 246, 0.65)", border: "rgba(219, 234, 254, 0.75)" },
      L: { light: "#fed7aa", mid: "#f97316", dark: "#c2410c", glow: "rgba(249, 115, 22, 0.62)", border: "rgba(255, 237, 213, 0.75)" },
    },
  },
  {
    id: "parlor-gold",
    name: "Parlor Gold",
    swatch: "bg-amber-400",
    bgTop: "#1b140d",
    bgBottom: "#0c0906",
    ambientGlow: "rgba(217, 171, 78, 0.16)",
    boardBg: "rgba(13, 10, 7, 0.94)",
    panelBg: "rgba(26, 20, 13, 0.84)",
    gridLine: "rgba(217, 171, 78, 0.09)",
    frameBorder: "rgba(217, 171, 78, 0.45)",
    frameAccent: "#f3d28a",
    labelColor: "rgba(243, 210, 138, 0.82)",
    pieces: {
      I: { light: "#fef3c7", mid: "#e2b254", dark: "#8c6118", glow: "rgba(226, 178, 84, 0.65)", border: "rgba(254, 249, 195, 0.82)" },
      O: { light: "#fde68a", mid: "#f59e0b", dark: "#92400e", glow: "rgba(245, 158, 11, 0.62)", border: "rgba(254, 243, 199, 0.8)" },
      T: { light: "#fbcfe8", mid: "#be185d", dark: "#6b0f35", glow: "rgba(219, 39, 119, 0.58)", border: "rgba(252, 231, 243, 0.72)" },
      S: { light: "#a7f3d0", mid: "#0f766e", dark: "#064e3b", glow: "rgba(20, 184, 166, 0.55)", border: "rgba(204, 251, 241, 0.72)" },
      Z: { light: "#fca5a5", mid: "#b91c1c", dark: "#681010", glow: "rgba(239, 68, 68, 0.58)", border: "rgba(254, 226, 226, 0.72)" },
      J: { light: "#cbd5e1", mid: "#475569", dark: "#1e293b", glow: "rgba(148, 163, 184, 0.55)", border: "rgba(241, 245, 249, 0.72)" },
      L: { light: "#fed7aa", mid: "#c26a2d", dark: "#6e3410", glow: "rgba(217, 119, 6, 0.58)", border: "rgba(255, 237, 213, 0.75)" },
    },
  },
  {
    id: "synthwave",
    name: "Synthwave",
    swatch: "bg-fuchsia-400",
    bgTop: "#1f0b2e",
    bgBottom: "#090414",
    ambientGlow: "rgba(232, 121, 249, 0.16)",
    boardBg: "rgba(12, 5, 24, 0.92)",
    panelBg: "rgba(26, 10, 44, 0.82)",
    gridLine: "rgba(232, 121, 249, 0.1)",
    frameBorder: "rgba(232, 121, 249, 0.44)",
    frameAccent: "#f5d0fe",
    labelColor: "rgba(245, 208, 254, 0.82)",
    pieces: {
      I: { light: "#67e8f9", mid: "#06b6d4", dark: "#0e4d64", glow: "rgba(6, 182, 212, 0.7)", border: "rgba(207, 250, 254, 0.82)" },
      O: { light: "#fde047", mid: "#fb923c", dark: "#9a3412", glow: "rgba(251, 146, 60, 0.68)", border: "rgba(254, 249, 195, 0.82)" },
      T: { light: "#f5d0fe", mid: "#e879f9", dark: "#86198f", glow: "rgba(232, 121, 249, 0.7)", border: "rgba(253, 244, 255, 0.8)" },
      S: { light: "#99f6e4", mid: "#2dd4bf", dark: "#115e59", glow: "rgba(45, 212, 191, 0.65)", border: "rgba(204, 251, 241, 0.78)" },
      Z: { light: "#fda4af", mid: "#fb7185", dark: "#9f1239", glow: "rgba(251, 113, 133, 0.7)", border: "rgba(255, 228, 230, 0.8)" },
      J: { light: "#c7d2fe", mid: "#818cf8", dark: "#3730a3", glow: "rgba(129, 140, 248, 0.68)", border: "rgba(224, 231, 255, 0.78)" },
      L: { light: "#fbcfe8", mid: "#ec4899", dark: "#831843", glow: "rgba(236, 72, 153, 0.68)", border: "rgba(252, 231, 243, 0.8)" },
    },
  },
];

// SRS base shapes (rotation 0)
const BASE_SHAPES: Record<PieceType, readonly (readonly number[])[]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

function rotateMatrixCW(mat: readonly (readonly number[])[]): number[][] {
  const n = mat.length;
  const out: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = mat[r][c];
    }
  }
  return out;
}

const ROTATED_SHAPES: Record<PieceType, readonly number[][][]> = (() => {
  const result = {} as Record<PieceType, number[][][]>;
  for (const type of ALL_PIECES) {
    const r0 = BASE_SHAPES[type].map((row) => row.slice());
    const r1 = type === "O" ? r0 : rotateMatrixCW(r0);
    const r2 = type === "O" ? r0 : rotateMatrixCW(r1);
    const r3 = type === "O" ? r0 : rotateMatrixCW(r2);
    result[type] = [r0, r1, r2, r3];
  }
  return result;
})();

// SRS wall kick tables in screen coordinates (positive dy = downward)
const JLSTZ_KICKS: Record<string, readonly [number, number][]> = {
  "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const I_KICKS: Record<string, readonly [number, number][]> = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

interface ActivePiece {
  type: PieceType;
  rot: Rotation;
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface DropTrail {
  x: number;
  yStart: number;
  yEnd: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
}

interface SimState {
  board: (PieceType | null)[][];
  bag: PieceType[];
  queue: PieceType[];
  active: ActivePiece | null;
  hold: PieceType | null;
  canHold: boolean;
  score: number;
  best: number;
  lines: number;
  level: number;
  combo: number;
  backToBack: boolean;
  gravityTimer: number;
  lockTimer: number;
  lockResets: number;
  clearingRows: number[];
  clearTimer: number;
  particles: Particle[];
  trails: DropTrail[];
  popups: FloatingText[];
  shakeTimer: number;
  paused: boolean;
  gameOver: boolean;
  elapsed: number;
  themeIndex: number;
}

interface InputState {
  left: boolean;
  right: boolean;
  down: boolean;
  activeDir: -1 | 0 | 1;
  dasTimer: number;
  arrTimer: number;
}

interface HudSnapshot {
  score: number;
  best: number;
  level: number;
  lines: number;
  paused: boolean;
  gameOver: boolean;
  themeIndex: number;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function createEmptyBoard(): (PieceType | null)[][] {
  return Array.from({ length: TOTAL_ROWS }, () => Array<PieceType | null>(COLS).fill(null));
}

function shuffledBag(): PieceType[] {
  const bag = ALL_PIECES.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

function refillQueue(state: SimState): void {
  while (state.queue.length < 5) {
    if (state.bag.length === 0) {
      state.bag = shuffledBag();
    }
    const next = state.bag.pop();
    if (next) state.queue.push(next);
  }
}

function createSpawnPiece(type: PieceType): ActivePiece {
  const size = ROTATED_SHAPES[type][0].length;
  return {
    type,
    rot: 0,
    x: Math.floor((COLS - size) / 2),
    y: type === "I" ? 0 : 1,
  };
}

function collides(
  board: (PieceType | null)[][],
  type: PieceType,
  rot: Rotation,
  px: number,
  py: number
): boolean {
  const shape = ROTATED_SHAPES[type][rot];
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = px + c;
      const ny = py + r;
      if (nx < 0 || nx >= COLS || ny >= TOTAL_ROWS) return true;
      if (ny >= 0 && board[ny][nx] !== null) return true;
    }
  }
  return false;
}

function getGhostY(board: (PieceType | null)[][], piece: ActivePiece): number {
  let gy = piece.y;
  while (!collides(board, piece.type, piece.rot, piece.x, gy + 1)) {
    gy += 1;
  }
  return gy;
}

function getGravityInterval(level: number): number {
  return Math.max(0.06, Math.pow(0.84 - (level - 1) * 0.008, level - 1) * 0.85);
}

function createInitialSim(best: number, themeIndex: number): SimState {
  const state: SimState = {
    board: createEmptyBoard(),
    bag: [],
    queue: [],
    active: null,
    hold: null,
    canHold: true,
    score: 0,
    best,
    lines: 0,
    level: 1,
    combo: -1,
    backToBack: false,
    gravityTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    clearingRows: [],
    clearTimer: 0,
    particles: [],
    trails: [],
    popups: [],
    shakeTimer: 0,
    paused: false,
    gameOver: false,
    elapsed: 0,
    themeIndex,
  };
  refillQueue(state);
  const first = state.queue.shift() ?? "T";
  refillQueue(state);
  state.active = createSpawnPiece(first);
  return state;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: BlockColor,
  alpha = 1
): void {
  const pad = 1.25;
  const bx = x + pad;
  const by = y + pad;
  const bs = size - pad * 2;
  const radius = Math.max(2.5, size * 0.16);

  ctx.save();
  ctx.globalAlpha = alpha;

  const grad = ctx.createLinearGradient(bx, by, bx + bs, by + bs);
  grad.addColorStop(0, color.light);
  grad.addColorStop(0.42, color.mid);
  grad.addColorStop(1, color.dark);
  drawRoundedRect(ctx, bx, by, bs, bs, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  // Glassy top-left bevel sheen
  const bevelH = bs * 0.36;
  drawRoundedRect(ctx, bx + 2, by + 2, bs - 4, bevelH, Math.max(1.5, radius - 1.5));
  ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
  ctx.fill();

  // Inner facet square
  const inset = bs * 0.22;
  drawRoundedRect(ctx, bx + inset, by + inset, bs - inset * 2, bs - inset * 2, 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  ctx.fill();

  // Crisp glowing rim
  drawRoundedRect(ctx, bx + 0.5, by + 0.5, bs - 1, bs - 1, radius);
  ctx.strokeStyle = color.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

function drawGhostBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: BlockColor
): void {
  const pad = 2;
  const bx = x + pad;
  const by = y + pad;
  const bs = size - pad * 2;
  const radius = Math.max(2.5, size * 0.16);

  ctx.save();
  drawRoundedRect(ctx, bx, by, bs, bs, radius);
  ctx.fillStyle = color.mid;
  ctx.globalAlpha = 0.14;
  ctx.fill();

  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = color.light;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function drawMiniPiece(
  ctx: CanvasRenderingContext2D,
  type: PieceType,
  cx: number,
  cy: number,
  cellSize: number,
  theme: TetrisTheme,
  dimmed = false
): void {
  const shape = ROTATED_SHAPES[type][0];
  let minR = shape.length;
  let maxR = -1;
  let minC = shape[0].length;
  let maxC = -1;
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }
  const w = (maxC - minC + 1) * cellSize;
  const h = (maxR - minR + 1) * cellSize;
  const startX = cx - w / 2;
  const startY = cy - h / 2;
  const color = theme.pieces[type];

  ctx.save();
  if (!dimmed) {
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = 8;
  }
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (!shape[r][c]) continue;
      drawBlock(
        ctx,
        startX + (c - minC) * cellSize,
        startY + (r - minR) * cellSize,
        cellSize,
        color,
        dimmed ? 0.35 : 0.96
      );
    }
  }
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Board Component                                                            */
/* -------------------------------------------------------------------------- */

export default function Board(
  props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>
) {
  const { view, onAction, events, settings, canAct, isSpectator } = props;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scaleRef = useRef<{ x: number; y: number }>({ x: 1, y: 1 });
  const simRef = useRef<SimState>(createInitialSim(0, 0));
  const inputRef = useRef<InputState>({
    left: false,
    right: false,
    down: false,
    activeDir: 0,
    dasTimer: 0,
    arrTimer: 0,
  });

  const finishedDispatchedRef = useRef(false);
  const lastSoundAtRef = useRef<Partial<Record<SoundEffect, number>>>({});
  const lastStartEventIdRef = useRef<string | null>(null);
  const prevViewPhaseRef = useRef(view.phase);

  const onActionRef = useRef(onAction);
  const viewPhaseRef = useRef(view.phase);
  const soundEnabledRef = useRef(settings.soundEnabled);
  const canActRef = useRef(canAct);
  const isSpectatorRef = useRef(Boolean(isSpectator));

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);
  useEffect(() => {
    viewPhaseRef.current = view.phase;
  }, [view.phase]);
  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);
  useEffect(() => {
    canActRef.current = canAct;
  }, [canAct]);
  useEffect(() => {
    isSpectatorRef.current = Boolean(isSpectator);
  }, [isSpectator]);

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    best: 0,
    level: 1,
    lines: 0,
    paused: false,
    gameOver: false,
    themeIndex: 0,
  });

  const syncHud = useCallback((state: SimState) => {
    const next: HudSnapshot = {
      score: state.score,
      best: Math.max(state.best, state.score),
      level: state.level,
      lines: state.lines,
      paused: state.paused,
      gameOver: state.gameOver,
      themeIndex: state.themeIndex,
    };
    setHud((prev) => {
      if (
        prev.score === next.score &&
        prev.best === next.best &&
        prev.level === next.level &&
        prev.lines === next.lines &&
        prev.paused === next.paused &&
        prev.gameOver === next.gameOver &&
        prev.themeIndex === next.themeIndex
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const triggerSound = useCallback((effect: SoundEffect, minGapMs = 28) => {
    if (!soundEnabledRef.current) return;
    const now = performance.now();
    const prev = lastSoundAtRef.current[effect] ?? 0;
    if (now - prev < minGapMs) return;
    lastSoundAtRef.current[effect] = now;
    playSound(effect, true);
  }, []);

  const clearHeldInputs = useCallback(() => {
    inputRef.current.left = false;
    inputRef.current.right = false;
    inputRef.current.down = false;
    inputRef.current.activeDir = 0;
    inputRef.current.dasTimer = 0;
    inputRef.current.arrTimer = 0;
  }, []);

  const triggerGameOver = useCallback(
    (state: SimState) => {
      if (state.gameOver) return;
      state.gameOver = true;
      state.paused = false;
      state.active = null;
      clearHeldInputs();

      const finalScore = Math.round(state.score);
      saveArcadeHighScore("tetris", finalScore);
      if (finalScore > state.best) state.best = finalScore;
      triggerSound("capture", 60);
      syncHud(state);

      if (
        !finishedDispatchedRef.current &&
        viewPhaseRef.current === "playing" &&
        canActRef.current &&
        !isSpectatorRef.current
      ) {
        finishedDispatchedRef.current = true;
        onActionRef.current({
          type: "finish",
          score: finalScore,
          summary: `Cleared ${state.lines} ${state.lines === 1 ? "line" : "lines"} • Level ${state.level} • ${finalScore.toLocaleString()} pts`,
        });
      }
    },
    [clearHeldInputs, syncHud, triggerSound]
  );

  const spawnNextPiece = useCallback(
    (state: SimState) => {
      refillQueue(state);
      const nextType = state.queue.shift() ?? "T";
      refillQueue(state);
      const piece = createSpawnPiece(nextType);
      state.gravityTimer = 0;
      state.lockTimer = 0;
      state.lockResets = 0;

      if (collides(state.board, piece.type, piece.rot, piece.x, piece.y)) {
        triggerGameOver(state);
      } else {
        state.active = piece;
      }
    },
    [triggerGameOver]
  );

  const resetLockIfGrounded = (state: SimState) => {
    if (!state.active) return;
    const grounded = collides(
      state.board,
      state.active.type,
      state.active.rot,
      state.active.x,
      state.active.y + 1
    );
    if (grounded && state.lockResets < MAX_LOCK_RESETS) {
      state.lockTimer = 0;
      state.lockResets += 1;
    }
  };

  const tryMoveHorizontal = useCallback(
    (dx: -1 | 1): boolean => {
      const state = simRef.current;
      if (state.paused || state.gameOver || !state.active || state.clearingRows.length > 0) {
        return false;
      }
      if (!collides(state.board, state.active.type, state.active.rot, state.active.x + dx, state.active.y)) {
        state.active.x += dx;
        resetLockIfGrounded(state);
        triggerSound("tick", 24);
        return true;
      }
      return false;
    },
    [triggerSound]
  );

  const tryRotate = useCallback(
    (dir: 1 | -1) => {
      const state = simRef.current;
      if (state.paused || state.gameOver || !state.active || state.clearingRows.length > 0) return;
      const p = state.active;
      const nextRot = (((p.rot + dir) % 4) + 4) % 4 as Rotation;
      const key = `${p.rot}>${nextRot}`;
      const kicks =
        p.type === "O"
          ? ([[0, 0]] as readonly [number, number][])
          : p.type === "I"
            ? (I_KICKS[key] ?? [[0, 0]])
            : (JLSTZ_KICKS[key] ?? [[0, 0]]);

      for (const [kx, ky] of kicks) {
        if (!collides(state.board, p.type, nextRot, p.x + kx, p.y + ky)) {
          p.x += kx;
          p.y += ky;
          p.rot = nextRot;
          resetLockIfGrounded(state);
          triggerSound("card", 22);
          return;
        }
      }
    },
    [triggerSound]
  );

  const lockActivePiece = useCallback(
    (state: SimState) => {
      const p = state.active;
      if (!p) return;
      const shape = ROTATED_SHAPES[p.type][p.rot];
      let toppedOut = true;
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          const by = p.y + r;
          const bx = p.x + c;
          if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < COLS) {
            state.board[by][bx] = p.type;
          }
          if (by >= HIDDEN_ROWS) toppedOut = false;
        }
      }

      state.active = null;
      state.canHold = true;
      state.lockTimer = 0;
      state.lockResets = 0;
      state.gravityTimer = 0;

      if (toppedOut) {
        triggerGameOver(state);
        return;
      }

      // Detect completed rows
      const fullRows: number[] = [];
      for (let r = 0; r < TOTAL_ROWS; r++) {
        if (state.board[r].every((cell) => cell !== null)) {
          fullRows.push(r);
        }
      }

      if (fullRows.length > 0) {
        state.clearingRows = fullRows;
        state.clearTimer = CLEAR_FLASH_DURATION;
        const theme = THEMES[state.themeIndex] ?? THEMES[0];

        // Spawn burst particles along cleared rows
        for (const row of fullRows) {
          if (row < HIDDEN_ROWS) continue;
          const py = BOARD_Y + (row - HIDDEN_ROWS + 0.5) * CELL;
          for (let c = 0; c < COLS; c++) {
            const cellType = state.board[row][c];
            const color = cellType ? theme.pieces[cellType].light : "#ffffff";
            const px = BOARD_X + (c + 0.5) * CELL;
            const count = fullRows.length === 4 ? 5 : 3;
            for (let i = 0; i < count; i++) {
              const angle = Math.random() * Math.PI * 2;
              const speed = 70 + Math.random() * (fullRows.length === 4 ? 260 : 180);
              const maxLife = 0.3 + Math.random() * 0.32;
              state.particles.push({
                x: px,
                y: py,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 40,
                size: 2.5 + Math.random() * 3.5,
                color,
                life: maxLife,
                maxLife,
              });
            }
          }
        }

        const count = fullRows.length;
        const basePoints = [0, 100, 300, 500, 800][count] ?? 800;
        const isTetris = count === 4;
        const isB2B = isTetris && state.backToBack;
        state.backToBack = isTetris;
        state.combo += 1;

        const clearScore = Math.round(basePoints * state.level * (isB2B ? 1.5 : 1));
        const comboBonus = state.combo >= 1 ? 50 * state.combo * state.level : 0;
        const gained = clearScore + comboBonus;

        state.score += gained;
        state.lines += count;
        const newLevel = Math.floor(state.lines / 10) + 1;
        const leveledUp = newLevel > state.level;
        state.level = newLevel;
        if (state.score > state.best) state.best = state.score;

        const avgRow = fullRows.reduce((a, b) => a + b, 0) / fullRows.length;
        const label = ["", "SINGLE", "DOUBLE", "TRIPLE", isB2B ? "B2B TETRIS!" : "TETRIS!"][count] ?? "CLEAR!";
        const parts: string[] = [`+${gained.toLocaleString()}`];
        if (state.combo >= 1) parts.push(`COMBO ×${state.combo + 1}`);
        if (leveledUp) parts.push(`LV ${newLevel}`);

        state.popups.push({
          x: BOARD_X + BOARD_W / 2,
          y: Math.max(BOARD_Y + 42, BOARD_Y + (avgRow - HIDDEN_ROWS + 0.5) * CELL),
          text: label,
          subtext: parts.join(" • "),
          color: isTetris ? "#fde047" : theme.frameAccent,
          life: isTetris ? 1.15 : 0.85,
          maxLife: isTetris ? 1.15 : 0.85,
        });

        if (isTetris) {
          state.shakeTimer = 0.2;
          triggerSound("win", 60);
        } else if (leveledUp) {
          triggerSound("dice", 40);
        } else {
          triggerSound("tile", 30);
        }
        syncHud(state);
      } else {
        state.combo = -1;
        triggerSound("piece", 24);
        spawnNextPiece(state);
        syncHud(state);
      }
    },
    [spawnNextPiece, syncHud, triggerGameOver, triggerSound]
  );

  const hardDrop = useCallback(() => {
    const state = simRef.current;
    if (state.paused || state.gameOver || !state.active || state.clearingRows.length > 0) return;
    const p = state.active;
    const gy = getGhostY(state.board, p);
    const dist = gy - p.y;
    const theme = THEMES[state.themeIndex] ?? THEMES[0];

    if (dist > 0) {
      const shape = ROTATED_SHAPES[p.type][p.rot];
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          const startRow = Math.max(HIDDEN_ROWS, p.y + r);
          const endRow = gy + r;
          if (endRow < HIDDEN_ROWS) continue;
          state.trails.push({
            x: BOARD_X + (p.x + c) * CELL,
            yStart: BOARD_Y + (startRow - HIDDEN_ROWS) * CELL,
            yEnd: BOARD_Y + (endRow - HIDDEN_ROWS + 1) * CELL,
            color: theme.pieces[p.type].mid,
            life: 0.16,
            maxLife: 0.16,
          });
        }
      }
      state.score += dist * 2;
      if (state.score > state.best) state.best = state.score;
      p.y = gy;
    }

    state.shakeTimer = Math.max(state.shakeTimer, 0.08);
    lockActivePiece(state);
  }, [lockActivePiece]);

  const holdPiece = useCallback(() => {
    const state = simRef.current;
    if (
      state.paused ||
      state.gameOver ||
      !state.active ||
      !state.canHold ||
      state.clearingRows.length > 0
    ) {
      return;
    }
    const currentType = state.active.type;
    state.canHold = false;
    state.gravityTimer = 0;
    state.lockTimer = 0;
    state.lockResets = 0;

    if (state.hold === null) {
      state.hold = currentType;
      spawnNextPiece(state);
    } else {
      const swapType = state.hold;
      state.hold = currentType;
      const spawned = createSpawnPiece(swapType);
      if (collides(state.board, spawned.type, spawned.rot, spawned.x, spawned.y)) {
        triggerGameOver(state);
        return;
      }
      state.active = spawned;
    }
    triggerSound("chip", 30);
  }, [spawnNextPiece, triggerGameOver, triggerSound]);

  const setHorizontalInput = useCallback(
    (dir: -1 | 1, pressed: boolean) => {
      const inp = inputRef.current;
      if (dir === -1) inp.left = pressed;
      else inp.right = pressed;

      if (pressed) {
        if (inp.activeDir !== dir) {
          inp.activeDir = dir;
          inp.dasTimer = DAS_DELAY;
          inp.arrTimer = 0;
          tryMoveHorizontal(dir);
        }
      } else {
        if (inp.left && !inp.right) {
          inp.activeDir = -1;
          inp.dasTimer = DAS_DELAY;
          inp.arrTimer = 0;
        } else if (inp.right && !inp.left) {
          inp.activeDir = 1;
          inp.dasTimer = DAS_DELAY;
          inp.arrTimer = 0;
        } else {
          inp.activeDir = 0;
          inp.dasTimer = 0;
          inp.arrTimer = 0;
        }
      }
    },
    [tryMoveHorizontal]
  );

  const togglePause = useCallback(() => {
    const state = simRef.current;
    if (state.gameOver) return;
    state.paused = !state.paused;
    if (state.paused) clearHeldInputs();
    syncHud(state);
  }, [clearHeldInputs, syncHud]);

  const handleRestart = useCallback(() => {
    const saved = Math.max(getArcadeHighScore("tetris"), simRef.current.best);
    const themeIndex = simRef.current.themeIndex;
    clearHeldInputs();
    if (viewPhaseRef.current === "playing") {
      finishedDispatchedRef.current = false;
    }
    simRef.current = createInitialSim(saved, themeIndex);
    syncHud(simRef.current);
  }, [clearHeldInputs, syncHud]);

  const cycleTheme = useCallback(() => {
    const state = simRef.current;
    state.themeIndex = (state.themeIndex + 1) % THEMES.length;
    triggerSound("tick", 20);
    syncHud(state);
  }, [syncHud, triggerSound]);

  // Hydrate persisted best score on mount
  useEffect(() => {
    const saved = getArcadeHighScore("tetris");
    if (saved > simRef.current.best) {
      simRef.current.best = saved;
      syncHud(simRef.current);
    }
  }, [syncHud]);

  // Reset when GameRoomShell starts a fresh match
  useEffect(() => {
    const startEvent = events.find((ev) => ev.type === "game_start");
    const startId = startEvent?.id ?? null;
    const phaseRestarted = prevViewPhaseRef.current === "finished" && view.phase === "playing";
    prevViewPhaseRef.current = view.phase;

    if (lastStartEventIdRef.current === null && startId !== null) {
      lastStartEventIdRef.current = startId;
      return;
    }

    if ((startId && startId !== lastStartEventIdRef.current) || phaseRestarted) {
      lastStartEventIdRef.current = startId;
      const saved = getArcadeHighScore("tetris");
      const themeIndex = simRef.current.themeIndex;
      clearHeldInputs();
      finishedDispatchedRef.current = false;
      simRef.current = createInitialSim(saved, themeIndex);
      syncHud(simRef.current);
    }
  }, [events, view.phase, clearHeldInputs, syncHud]);

  // Keyboard bindings & blur cleanup
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === " "
      ) {
        e.preventDefault();
      }

      const key = e.key.toLowerCase();
      if (key === "p") {
        if (!e.repeat) togglePause();
        return;
      }

      if (e.key === "ArrowLeft" || key === "a") {
        if (!e.repeat) setHorizontalInput(-1, true);
      } else if (e.key === "ArrowRight" || key === "d") {
        if (!e.repeat) setHorizontalInput(1, true);
      } else if (e.key === "ArrowDown" || key === "s") {
        inputRef.current.down = true;
      } else if (e.key === "ArrowUp" || key === "x") {
        if (!e.repeat) tryRotate(1);
      } else if (key === "z") {
        if (!e.repeat) tryRotate(-1);
      } else if (e.key === " ") {
        if (!e.repeat) hardDrop();
      } else if (key === "c" || e.key === "Shift") {
        if (!e.repeat) holdPiece();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === "ArrowLeft" || key === "a") {
        setHorizontalInput(-1, false);
      } else if (e.key === "ArrowRight" || key === "d") {
        setHorizontalInput(1, false);
      } else if (e.key === "ArrowDown" || key === "s") {
        inputRef.current.down = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearHeldInputs);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearHeldInputs);
    };
  }, [clearHeldInputs, hardDrop, holdPiece, setHorizontalInput, togglePause, tryRotate]);

  // Responsive HiDPI canvas sizing via ResizeObserver
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scale = Math.min(rect.width / LOGICAL_W, rect.height / LOGICAL_H);
      const cssW = Math.max(1, Math.floor(LOGICAL_W * scale));
      const cssH = Math.max(1, Math.floor(LOGICAL_H * scale));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      const pixelW = Math.max(1, Math.round(cssW * dpr));
      const pixelH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      scaleRef.current = { x: pixelW / LOGICAL_W, y: pixelH / LOGICAL_H };
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    window.addEventListener("resize", updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  // Main 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const step = (state: SimState, dt: number) => {
      if (state.paused) return;
      state.elapsed += dt;
      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);

      // Visual effects update
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const pt = state.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        pt.vy += 420 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }

      for (let i = state.trails.length - 1; i >= 0; i--) {
        state.trails[i].life -= dt;
        if (state.trails[i].life <= 0) state.trails.splice(i, 1);
      }

      for (let i = state.popups.length - 1; i >= 0; i--) {
        const pop = state.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          state.popups.splice(i, 1);
          continue;
        }
        pop.y -= 34 * dt;
      }

      if (state.gameOver) return;

      // Finish line-clear flash delay
      if (state.clearingRows.length > 0) {
        state.clearTimer -= dt;
        if (state.clearTimer <= 0) {
          const toRemove = new Set(state.clearingRows);
          const remaining = state.board.filter((_, idx) => !toRemove.has(idx));
          while (remaining.length < TOTAL_ROWS) {
            remaining.unshift(Array<PieceType | null>(COLS).fill(null));
          }
          state.board = remaining;
          state.clearingRows = [];
          spawnNextPiece(state);
        }
        return;
      }

      // DAS/ARR horizontal auto-repeat
      const inp = inputRef.current;
      if (inp.activeDir !== 0 && state.active) {
        if (inp.dasTimer > 0) {
          inp.dasTimer -= dt;
        } else {
          inp.arrTimer -= dt;
          while (inp.arrTimer <= 0) {
            inp.arrTimer += ARR_INTERVAL;
            if (!tryMoveHorizontal(inp.activeDir)) break;
          }
        }
      }

      // Gravity & lock delay
      const p = state.active;
      if (!p) return;

      const grounded = collides(state.board, p.type, p.rot, p.x, p.y + 1);
      if (grounded) {
        state.gravityTimer = 0;
        state.lockTimer += dt;
        if (state.lockTimer >= LOCK_DELAY) {
          lockActivePiece(state);
        }
      } else {
        state.lockTimer = 0;
        const baseInterval = getGravityInterval(state.level);
        const interval = inp.down ? Math.min(baseInterval, SOFT_DROP_INTERVAL) : baseInterval;
        state.gravityTimer += dt;
        let dropped = false;
        while (state.gravityTimer >= interval) {
          state.gravityTimer -= interval;
          if (!collides(state.board, p.type, p.rot, p.x, p.y + 1)) {
            p.y += 1;
            if (inp.down) {
              state.score += 1;
              if (state.score > state.best) state.best = state.score;
              dropped = true;
            }
          } else {
            state.gravityTimer = 0;
            break;
          }
        }
        if (dropped) syncHud(state);
      }
    };

    const render = (state: SimState) => {
      const theme = THEMES[state.themeIndex] ?? THEMES[0];
      ctx.setTransform(scaleRef.current.x, 0, 0, scaleRef.current.y, 0, 0);

      // Cabinet backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bg.addColorStop(0, theme.bgTop);
      bg.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      const glow = ctx.createRadialGradient(
        LOGICAL_W / 2,
        LOGICAL_H * 0.4,
        30,
        LOGICAL_W / 2,
        LOGICAL_H * 0.45,
        340
      );
      glow.addColorStop(0, theme.ambientGlow);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      ctx.save();
      if (state.shakeTimer > 0) {
        const mag = Math.min(5, state.shakeTimer * 28);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Left panel: HOLD
      const holdX = 16;
      const holdY = BOARD_Y;
      const sideW = 108;
      const holdH = 114;
      drawRoundedRect(ctx, holdX, holdY, sideW, holdH, 12);
      ctx.fillStyle = theme.panelBg;
      ctx.fill();
      ctx.strokeStyle = theme.frameBorder;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = theme.labelColor;
      ctx.fillText("HOLD", holdX + sideW / 2, holdY + 18);

      if (state.hold) {
        drawMiniPiece(ctx, state.hold, holdX + sideW / 2, holdY + 62, 19, theme, !state.canHold);
      } else {
        ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
        ctx.fillText("EMPTY", holdX + sideW / 2, holdY + 62);
      }

      ctx.font = "500 9.5px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = "rgba(148, 163, 184, 0.52)";
      ctx.fillText("C / SHIFT", holdX + sideW / 2, holdY + holdH - 13);

      // Left status pills (B2B / Combo / Controls card)
      if (state.backToBack) {
        drawRoundedRect(ctx, holdX, holdY + holdH + 14, sideW, 28, 8);
        ctx.fillStyle = "rgba(250, 204, 21, 0.16)";
        ctx.fill();
        ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "#fde047";
        ctx.fillText("B2B READY", holdX + sideW / 2, holdY + holdH + 28.5);
      }

      if (state.combo >= 1) {
        const cy = holdY + holdH + (state.backToBack ? 50 : 14);
        drawRoundedRect(ctx, holdX, cy, sideW, 28, 8);
        ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
        ctx.fill();
        ctx.strokeStyle = theme.frameBorder;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = theme.frameAccent;
        ctx.fillText(`COMBO ×${state.combo + 1}`, holdX + sideW / 2, cy + 14.5);
      }

      // Subtle compact controls legend at bottom-left
      const legendY = BOARD_Y + BOARD_H - 118;
      drawRoundedRect(ctx, holdX, legendY, sideW, 118, 12);
      ctx.fillStyle = "rgba(2, 6, 23, 0.35)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();
      const hints = [
        ["← →", "Move"],
        ["↑ / X", "Rotate"],
        ["Z", "Rot CCW"],
        ["↓", "Soft"],
        ["SPACE", "Drop"],
      ];
      ctx.font = "600 9.5px ui-sans-serif, system-ui, sans-serif";
      hints.forEach(([k, label], idx) => {
        const y = legendY + 20 + idx * 20;
        ctx.textAlign = "left";
        ctx.fillStyle = theme.labelColor;
        ctx.fillText(k, holdX + 12, y);
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
        ctx.fillText(label, holdX + sideW - 12, y);
      });

      // Right panel: NEXT 3
      const nextX = BOARD_X + BOARD_W + 16;
      const nextY = BOARD_Y;
      const nextH = 264;
      drawRoundedRect(ctx, nextX, nextY, sideW, nextH, 12);
      ctx.fillStyle = theme.panelBg;
      ctx.fill();
      ctx.strokeStyle = theme.frameBorder;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = theme.labelColor;
      ctx.fillText("NEXT", nextX + sideW / 2, nextY + 18);

      for (let i = 0; i < 3; i++) {
        const type = state.queue[i];
        if (!type) continue;
        const slotY = nextY + 68 + i * 76;
        if (i === 0) {
          drawRoundedRect(ctx, nextX + 10, slotY - 30, sideW - 20, 60, 8);
          ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
          ctx.fill();
        }
        drawMiniPiece(ctx, type, nextX + sideW / 2, slotY, i === 0 ? 19 : 16, theme);
      }

      // Main playfield background
      drawRoundedRect(ctx, BOARD_X - 3, BOARD_Y - 3, BOARD_W + 6, BOARD_H + 6, 10);
      ctx.fillStyle = theme.boardBg;
      ctx.fill();

      // Clip interior of playfield
      ctx.save();
      drawRoundedRect(ctx, BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 7);
      ctx.clip();

      // Grid lines
      ctx.strokeStyle = theme.gridLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < COLS; c++) {
        const x = BOARD_X + c * CELL + 0.5;
        ctx.moveTo(x, BOARD_Y);
        ctx.lineTo(x, BOARD_Y + BOARD_H);
      }
      for (let r = 1; r < VISIBLE_ROWS; r++) {
        const y = BOARD_Y + r * CELL + 0.5;
        ctx.moveTo(BOARD_X, y);
        ctx.lineTo(BOARD_X + BOARD_W, y);
      }
      ctx.stroke();

      // Hard-drop trails
      for (const tr of state.trails) {
        const ratio = tr.life / tr.maxLife;
        const grad = ctx.createLinearGradient(0, tr.yStart, 0, tr.yEnd);
        grad.addColorStop(0, "rgba(255, 255, 255, 0)");
        grad.addColorStop(1, tr.color);
        ctx.save();
        ctx.globalAlpha = ratio * 0.28;
        ctx.fillStyle = grad;
        ctx.fillRect(tr.x + 3, tr.yStart, CELL - 6, tr.yEnd - tr.yStart);
        ctx.restore();
      }

      // Locked blocks
      const clearingSet = new Set(state.clearingRows);
      for (let r = HIDDEN_ROWS; r < TOTAL_ROWS; r++) {
        const py = BOARD_Y + (r - HIDDEN_ROWS) * CELL;
        for (let c = 0; c < COLS; c++) {
          const type = state.board[r][c];
          if (!type) continue;
          const px = BOARD_X + c * CELL;
          drawBlock(ctx, px, py, CELL, theme.pieces[type]);
        }
        if (clearingSet.has(r)) {
          const flash = Math.max(0, state.clearTimer / CLEAR_FLASH_DURATION);
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.45 + flash * 0.55).toFixed(3)})`;
          ctx.fillRect(BOARD_X, py, BOARD_W, CELL);
        }
      }

      // Ghost & active piece
      if (state.active && state.clearingRows.length === 0) {
        const p = state.active;
        const shape = ROTATED_SHAPES[p.type][p.rot];
        const color = theme.pieces[p.type];
        const gy = getGhostY(state.board, p);

        if (gy > p.y) {
          for (let r = 0; r < shape.length; r++) {
            for (let c = 0; c < shape[r].length; c++) {
              if (!shape[r][c]) continue;
              const row = gy + r;
              if (row < HIDDEN_ROWS) continue;
              drawGhostBlock(ctx, BOARD_X + (p.x + c) * CELL, BOARD_Y + (row - HIDDEN_ROWS) * CELL, CELL, color);
            }
          }
        }

        // Subtle pulse while lock delay is ticking
        const lockRatio = state.lockTimer > 0 ? Math.min(1, state.lockTimer / LOCK_DELAY) : 0;
        const pulseAlpha = lockRatio > 0 ? 0.78 + Math.sin(state.elapsed * 26) * 0.18 : 1;

        ctx.save();
        ctx.shadowColor = color.glow;
        ctx.shadowBlur = 12;
        for (let r = 0; r < shape.length; r++) {
          for (let c = 0; c < shape[r].length; c++) {
            if (!shape[r][c]) continue;
            const row = p.y + r;
            if (row < HIDDEN_ROWS) continue;
            drawBlock(
              ctx,
              BOARD_X + (p.x + c) * CELL,
              BOARD_Y + (row - HIDDEN_ROWS) * CELL,
              CELL,
              color,
              pulseAlpha
            );
          }
        }
        ctx.restore();
      }

      ctx.restore(); // end board clip

      // Playfield outer neon frame
      ctx.save();
      ctx.shadowColor = theme.frameBorder;
      ctx.shadowBlur = 14;
      drawRoundedRect(ctx, BOARD_X - 2, BOARD_Y - 2, BOARD_W + 4, BOARD_H + 4, 9);
      ctx.strokeStyle = theme.frameBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Particles
      for (const pt of state.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        ctx.restore();
      }

      // Floating callout popups
      for (const pop of state.popups) {
        const alpha = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.4));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 20px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        if (pop.subtext) {
          ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
          ctx.fillStyle = "#f8fafc";
          ctx.fillText(pop.subtext, pop.x, pop.y + 19);
        }
        ctx.restore();
      }

      ctx.restore();
    };

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const state = simRef.current;
      step(state, dt);
      render(state);
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [lockActivePiece, spawnNextPiece, syncHud, tryMoveHorizontal]);

  const activeTheme = THEMES[hud.themeIndex] ?? THEMES[0];

  const makeHoldTouchHandlers = (dir: -1 | 1) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setHorizontalInput(dir, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setHorizontalInput(dir, false);
    },
    onPointerCancel: () => setHorizontalInput(dir, false),
  });

  const touchBtnClass =
    "h-12 rounded-xl border border-white/15 bg-slate-900/85 text-slate-100 active:bg-cyan-500/30 active:border-cyan-300/60 flex items-center justify-center gap-1.5 font-semibold text-xs shadow-md touch-none select-none cursor-pointer";

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col gap-2 p-2 sm:p-3 select-none">
      {/* HUD */}
      <div className="shrink-0 mx-auto w-full max-w-[680px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/12 bg-slate-950/80 px-3 py-2 backdrop-blur-md shadow-lg">
        <div className="flex items-center gap-3 sm:gap-5">
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold tracking-wider text-cyan-300/75 uppercase">
              Score
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-white">
              {hud.score.toLocaleString()}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="flex items-center gap-1 text-[10px] font-semibold tracking-wider text-amber-300/75 uppercase">
              <Trophy className="w-2.5 h-2.5" />
              Best
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-amber-200">
              {hud.best.toLocaleString()}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Level
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-slate-100">
              {hud.level}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Lines
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-slate-100">
              {hud.lines}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={cycleTheme}
            title={`Palette: ${activeTheme.name}`}
            className="gap-1.5 px-2.5"
          >
            <span className={cn("w-2 h-2 rounded-full", activeTheme.swatch)} />
            <Palette className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{activeTheme.name}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={togglePause}
            disabled={hud.gameOver}
            title={hud.paused ? "Resume (P)" : "Pause (P)"}
            className="px-2.5"
          >
            {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{hud.paused ? "Resume" : "Pause"}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRestart}
            title="Restart"
            className="px-2.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </Button>
        </div>
      </div>

      {/* Responsive HiDPI Canvas Stage */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          className="block rounded-2xl border border-white/10 shadow-[0_18px_50px_rgba(2,6,23,0.75)] select-none touch-none"
          aria-label="Prism Tetris game board"
        />

        {hud.paused && !hud.gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/60 backdrop-blur-sm">
            <h2 className="text-2xl font-extrabold tracking-widest text-white uppercase">
              Paused
            </h2>
            <Button type="button" variant="primary" size="md" onClick={togglePause}>
              <Play className="w-4 h-4 fill-current" />
              Resume (P)
            </Button>
          </div>
        )}

        {hud.gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/65 backdrop-blur-sm p-4 text-center">
            <h2 className="text-2xl font-extrabold tracking-widest text-white uppercase">
              Game Over
            </h2>
            <p className="text-sm text-slate-300 tabular-nums">
              {hud.score.toLocaleString()} pts • Level {hud.level} • {hud.lines} lines
            </p>
            <Button type="button" variant="primary" size="md" onClick={handleRestart}>
              <RotateCcw className="w-4 h-4" />
              Play Again
            </Button>
          </div>
        )}
      </div>

      {/* On-screen Touch Controls (Mobile & Tablet) */}
      <div
        className="shrink-0 mx-auto w-full max-w-[440px] grid lg:hidden [@media(pointer:coarse)]:grid grid-cols-6 gap-1.5 pt-0.5"
        aria-label="Touch controls"
      >
        <button
          type="button"
          aria-label="Hold piece"
          onPointerDown={(e) => {
            e.preventDefault();
            holdPiece();
          }}
          className={cn(touchBtnClass, "border-amber-300/25 text-amber-200")}
        >
          <Repeat2 className="w-4 h-4" />
          <span className="sr-only">Hold</span>
        </button>
        <button
          type="button"
          aria-label="Move left"
          {...makeHoldTouchHandlers(-1)}
          className={touchBtnClass}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label="Soft drop"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            inputRef.current.down = true;
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            inputRef.current.down = false;
          }}
          onPointerCancel={() => {
            inputRef.current.down = false;
          }}
          className={touchBtnClass}
        >
          <ArrowDown className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label="Move right"
          {...makeHoldTouchHandlers(1)}
          className={touchBtnClass}
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label="Rotate clockwise"
          onPointerDown={(e) => {
            e.preventDefault();
            tryRotate(1);
          }}
          className={cn(touchBtnClass, "border-cyan-300/30 text-cyan-200")}
        >
          <RotateCw className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Hard drop"
          onPointerDown={(e) => {
            e.preventDefault();
            hardDrop();
          }}
          className={cn(touchBtnClass, "border-fuchsia-300/35 bg-fuchsia-500/20 text-fuchsia-100")}
        >
          <ArrowDownToLine className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
