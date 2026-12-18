"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Infinity as InfinityIcon,
  Pause,
  Play,
  Shield,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";

const COLS = 22;
const ROWS = 18;
const TOTAL_CELLS = COLS * ROWS;
const CELL = 30;
const LOGICAL_WIDTH = COLS * CELL; // 660
const LOGICAL_HEIGHT = ROWS * CELL; // 540

const INITIAL_LENGTH = 4;
const BASE_TICK_MS = 135;
const MIN_TICK_MS = 68;
const TICK_STEP_MS = 1.6;
const MAX_DIR_QUEUE = 2;

const APPLE_POINTS = 10;
const GOLDEN_POINTS = 50;
const APPLES_PER_GOLDEN = 5;
const GOLDEN_DURATION_MS = 7000;

const SWIPE_THRESHOLD_PX = 24;

type Direction = "up" | "down" | "left" | "right";
type RunStatus = "ready" | "running" | "paused" | "gameover";
type EndReason = "wall" | "self" | "victory";

interface Point {
  x: number;
  y: number;
}

interface GoldenFruit {
  pos: Point;
  remainingMs: number;
  durationMs: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RingEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface SnakeGameState {
  status: RunStatus;
  snake: Point[];
  prevSnake: Point[];
  dir: Direction;
  dirQueue: Direction[];
  apple: Point | null;
  golden: GoldenFruit | null;
  applesEaten: number;
  score: number;
  accumulator: number;
  particles: Particle[];
  rings: RingEffect[];
  popups: FloatingText[];
  shakeMs: number;
  flashAlpha: number;
  flashColor: string;
  endReason: EndReason | null;
  finishedReported: boolean;
}

interface HudSnapshot {
  score: number;
  best: number;
  length: number;
  status: RunStatus;
  endReason: EndReason | null;
  hasGolden: boolean;
  isNewBest: boolean;
}

const DIR_VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function isOpposite(a: Direction, b: Direction): boolean {
  return (
    (a === "up" && b === "down") ||
    (a === "down" && b === "up") ||
    (a === "left" && b === "right") ||
    (a === "right" && b === "left")
  );
}

function getTickMs(length: number): number {
  const grown = Math.max(0, length - INITIAL_LENGTH);
  return Math.max(MIN_TICK_MS, Math.round(BASE_TICK_MS - grown * TICK_STEP_MS));
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function spawnFreeCell(occupied: Point[]): Point | null {
  if (occupied.length >= TOTAL_CELLS) return null;
  const taken = new Set<number>();
  for (const p of occupied) {
    taken.add(p.y * COLS + p.x);
  }
  const free: Point[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!taken.has(y * COLS + x)) {
        free.push({ x, y });
      }
    }
  }
  if (free.length === 0) return null;
  return free[Math.floor(Math.random() * free.length)];
}

function createInitialSnake(): Point[] {
  const headX = Math.floor(COLS / 2) - 1;
  const headY = Math.floor(ROWS / 2);
  const body: Point[] = [];
  for (let i = 0; i < INITIAL_LENGTH; i++) {
    body.push({ x: headX - i, y: headY });
  }
  return body;
}

function createInitialGame(): SnakeGameState {
  const snake = createInitialSnake();
  const prevSnake = snake.map((p) => ({ ...p }));
  // Place opening apple straight ahead for a crisp sightline; subsequent spawns are random
  const head = snake[0];
  const openingApple: Point = { x: Math.min(COLS - 2, head.x + 5), y: head.y };
  const apple = snake.some((p) => samePoint(p, openingApple))
    ? spawnFreeCell(snake)
    : openingApple;
  return {
    status: "ready",
    snake,
    prevSnake,
    dir: "right",
    dirQueue: [],
    apple,
    golden: null,
    applesEaten: 0,
    score: 0,
    accumulator: 0,
    particles: [],
    rings: [],
    popups: [],
    shakeMs: 0,
    flashAlpha: 0,
    flashColor: "rgba(244, 63, 94, 0.25)",
    endReason: null,
    finishedReported: false,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function keyToDirection(key: string): Direction | null {
  switch (key) {
    case "ArrowUp":
    case "w":
    case "W":
      return "up";
    case "ArrowDown":
    case "s":
    case "S":
      return "down";
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    default:
      return null;
  }
}

export default function Board(
  props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>
) {
  const { view, canAct, onAction, events, settings, isSpectator = false } = props;
  const wrapWalls = view.config?.wrapWalls === "wrap";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<SnakeGameState>(createInitialGame());
  const bestRef = useRef<number>(0);

  const onActionRef = useRef(onAction);
  const canActRef = useRef(canAct);
  const isSpectatorRef = useRef(isSpectator);
  const soundEnabledRef = useRef(settings.soundEnabled);
  const wrapWallsRef = useRef(wrapWalls);
  const viewPhaseRef = useRef(view.phase);

  const swipeOriginRef = useRef<{ x: number; y: number; pointerId: number; moved: boolean } | null>(
    null
  );

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    best: 0,
    length: INITIAL_LENGTH,
    status: "ready",
    endReason: null,
    hasGolden: false,
    isNewBest: false,
  });

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    canActRef.current = canAct;
  }, [canAct]);

  useEffect(() => {
    isSpectatorRef.current = isSpectator;
  }, [isSpectator]);

  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);

  useEffect(() => {
    wrapWallsRef.current = wrapWalls;
  }, [wrapWalls]);

  useEffect(() => {
    viewPhaseRef.current = view.phase;
  }, [view.phase]);

  const syncHud = useCallback((state: SnakeGameState, isNewBestFlag?: boolean) => {
    setHud((prev) => {
      const nextBest = Math.max(bestRef.current, state.score);
      bestRef.current = nextBest;
      const hasGolden = state.golden !== null;
      const nextIsNewBest =
        typeof isNewBestFlag === "boolean"
          ? isNewBestFlag
          : prev.isNewBest || (state.score > 0 && state.score > prev.best && prev.best > 0);
      if (
        prev.score === state.score &&
        prev.best === nextBest &&
        prev.length === state.snake.length &&
        prev.status === state.status &&
        prev.endReason === state.endReason &&
        prev.isNewBest === nextIsNewBest &&
        prev.hasGolden === hasGolden
      ) {
        return prev;
      }
      return {
        score: state.score,
        best: nextBest,
        length: state.snake.length,
        status: state.status,
        endReason: state.endReason,
        hasGolden,
        isNewBest: nextIsNewBest,
      };
    });
  }, []);

  const resetRun = useCallback(() => {
    const fresh = createInitialGame();
    gameRef.current = fresh;
    const storedBest = getArcadeHighScore("snake");
    bestRef.current = storedBest;
    setHud({
      score: 0,
      best: storedBest,
      length: fresh.snake.length,
      status: "ready",
      endReason: null,
      hasGolden: false,
      isNewBest: false,
    });
  }, []);

  // Load saved high score on mount
  useEffect(() => {
    const storedBest = getArcadeHighScore("snake");
    bestRef.current = storedBest;
    setHud((prev) => (prev.best === storedBest ? prev : { ...prev, best: storedBest }));
  }, []);

  // Reset cleanly whenever GameRoomShell restarts/rematches or mode config changes
  const startEventId = events.find((e) => e.type === "game_start")?.id ?? null;
  const lastStartEventRef = useRef<string | null>(startEventId);
  const lastWrapRef = useRef<boolean>(wrapWalls);
  const prevViewPhaseRef = useRef<string>(view.phase);

  useEffect(() => {
    const startChanged = startEventId !== null && startEventId !== lastStartEventRef.current;
    const modeChanged = wrapWalls !== lastWrapRef.current;
    const returnedToPlaying =
      prevViewPhaseRef.current === "finished" && view.phase === "playing";

    lastStartEventRef.current = startEventId;
    lastWrapRef.current = wrapWalls;
    prevViewPhaseRef.current = view.phase;

    if (startChanged || modeChanged || returnedToPlaying) {
      resetRun();
    }
  }, [startEventId, wrapWalls, view.phase, resetRun]);

  const enqueueDirection = useCallback(
    (nextDir: Direction) => {
      if (isSpectatorRef.current || viewPhaseRef.current === "finished") return;
      const g = gameRef.current;
      if (g.status === "gameover") return;

      if (g.status === "ready") {
        g.status = "running";
        g.accumulator = 0;
        if (nextDir !== g.dir && !isOpposite(nextDir, g.dir)) {
          g.dirQueue = [nextDir];
        }
        playSound("tick", soundEnabledRef.current);
        syncHud(g);
        return;
      }

      if (g.status === "paused") {
        return;
      }

      const refDir = g.dirQueue.length > 0 ? g.dirQueue[g.dirQueue.length - 1] : g.dir;
      if (nextDir === refDir || isOpposite(nextDir, refDir)) return;
      if (g.dirQueue.length < MAX_DIR_QUEUE) {
        g.dirQueue.push(nextDir);
      }
    },
    [syncHud]
  );

  const startOrTogglePause = useCallback(() => {
    if (isSpectatorRef.current || viewPhaseRef.current === "finished") return;
    const g = gameRef.current;
    if (g.status === "gameover") return;

    if (g.status === "ready") {
      g.status = "running";
      g.accumulator = 0;
      playSound("tick", soundEnabledRef.current);
      syncHud(g);
    } else if (g.status === "running") {
      g.status = "paused";
      playSound("tick", soundEnabledRef.current);
      syncHud(g);
    } else if (g.status === "paused") {
      g.status = "running";
      playSound("tick", soundEnabledRef.current);
      syncHud(g);
    }
  }, [syncHud]);

  // Keyboard controls + visibility auto-pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const dir = keyToDirection(e.key);
      if (dir) {
        e.preventDefault();
        enqueueDirection(dir);
        return;
      }

      if (e.code === "Space" || e.key === " " || e.key === "p" || e.key === "P") {
        e.preventDefault();
        if (!e.repeat) {
          startOrTogglePause();
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        const g = gameRef.current;
        if (g.status === "running") {
          g.status = "paused";
          syncHud(g);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, { passive: false });
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enqueueDirection, startOrTogglePause, syncHud]);

  // Main 60fps simulation + render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let appliedDpr = 0;

    const ensureCanvasScale = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (dpr !== appliedDpr) {
        appliedDpr = dpr;
        canvas.width = Math.round(LOGICAL_WIDTH * dpr);
        canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnBurst = (
      gridPos: Point,
      colors: string[],
      count: number,
      speedMin: number,
      speedMax: number
    ) => {
      const g = gameRef.current;
      const cx = gridPos.x * CELL + CELL / 2;
      const cy = gridPos.y * CELL + CELL / 2;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const maxLife = 340 + Math.random() * 260;
        g.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 2 + Math.random() * 2.8,
          color: colors[i % colors.length],
          life: maxLife,
          maxLife,
        });
      }
    };

    const spawnPopup = (gridPos: Point, text: string, color: string) => {
      const g = gameRef.current;
      g.popups.push({
        x: gridPos.x * CELL + CELL / 2,
        y: gridPos.y * CELL + CELL * 0.25,
        text,
        color,
        life: 680,
        maxLife: 680,
      });
    };

    const finishRun = (reason: EndReason) => {
      const g = gameRef.current;
      if (g.finishedReported) return;
      g.status = "gameover";
      g.endReason = reason;
      g.finishedReported = true;

      if (reason === "victory") {
        playSound("win", soundEnabledRef.current);
        g.flashAlpha = 0.28;
        g.flashColor = "rgba(52, 211, 153, 0.45)";
        spawnBurst(
          g.snake[0],
          ["#6ee7b7", "#34d399", "#fde047", "#ffffff"],
          28,
          70,
          240
        );
      } else {
        playSound("capture", soundEnabledRef.current);
        g.shakeMs = 200;
        g.flashAlpha = 0.26;
        g.flashColor = "rgba(244, 63, 94, 0.45)";
        spawnBurst(g.snake[0], ["#fb7185", "#f59e0b", "#6ee7b7"], 14, 45, 165);
      }

      const isNewBest = saveArcadeHighScore("snake", g.score);
      if (g.score > bestRef.current) {
        bestRef.current = g.score;
      }
      syncHud(g, isNewBest);

      if (!isSpectatorRef.current && canActRef.current && viewPhaseRef.current !== "finished") {
        const modeLabel = wrapWallsRef.current ? "Wrap" : "Classic";
        const bestSuffix = isNewBest ? " • New Best!" : "";
        let summary: string;
        if (reason === "victory") {
          summary = `Perfect arena clear! ${g.score.toLocaleString()} pts (${g.snake.length}/${TOTAL_CELLS}) — ${modeLabel}${bestSuffix}`;
        } else if (reason === "wall") {
          summary = `Hit the wall • ${g.score.toLocaleString()} pts (Length ${g.snake.length}, ${modeLabel})${bestSuffix}`;
        } else {
          summary = `Bit your own tail • ${g.score.toLocaleString()} pts (Length ${g.snake.length}, ${modeLabel})${bestSuffix}`;
        }
        onActionRef.current({
          type: "finish",
          score: g.score,
          summary,
        });
      }
    };

    const stepTick = () => {
      const g = gameRef.current;
      if (g.status !== "running") return;

      if (g.dirQueue.length > 0) {
        g.dir = g.dirQueue.shift() as Direction;
      }

      const vec = DIR_VECTORS[g.dir];
      const head = g.snake[0];
      let nextX = head.x + vec.x;
      let nextY = head.y + vec.y;

      if (wrapWallsRef.current) {
        nextX = (nextX + COLS) % COLS;
        nextY = (nextY + ROWS) % ROWS;
      } else if (nextX < 0 || nextX >= COLS || nextY < 0 || nextY >= ROWS) {
        finishRun("wall");
        return;
      }

      const nextHead: Point = { x: nextX, y: nextY };
      const willEatApple = g.apple !== null && samePoint(nextHead, g.apple);
      const willEatGolden = g.golden !== null && samePoint(nextHead, g.golden.pos);

      // Tail vacates on non-growing ticks, so allow chasing right behind it
      const checkLimit = willEatApple ? g.snake.length : g.snake.length - 1;
      for (let i = 0; i < checkLimit; i++) {
        if (samePoint(g.snake[i], nextHead)) {
          finishRun("self");
          return;
        }
      }

      // Snapshot previous positions for smooth interpolation
      g.prevSnake = g.snake.map((p) => ({ ...p }));

      const nextSnake = [nextHead, ...g.snake];
      if (!willEatApple) {
        nextSnake.pop();
      }
      g.snake = nextSnake;

      let hudDirty = false;

      if (willEatApple) {
        g.score += APPLE_POINTS;
        g.applesEaten += 1;
        hudDirty = true;
        playSound("chip", soundEnabledRef.current);
        spawnBurst(
          nextHead,
          ["#fb7185", "#ef4444", "#fde68a", "#ffffff"],
          14,
          55,
          175
        );
        spawnPopup(nextHead, `+${APPLE_POINTS}`, "#fda4af");

        if (g.snake.length >= TOTAL_CELLS) {
          g.apple = null;
          g.golden = null;
          finishRun("victory");
          return;
        }

        const occupiedForApple = g.golden
          ? [...g.snake, g.golden.pos]
          : g.snake;
        g.apple = spawnFreeCell(occupiedForApple);

        if (g.applesEaten % APPLES_PER_GOLDEN === 0) {
          const occupiedForGolden = g.apple
            ? [...g.snake, g.apple]
            : g.snake;
          const goldenPos = spawnFreeCell(occupiedForGolden);
          if (goldenPos) {
            g.golden = {
              pos: goldenPos,
              remainingMs: GOLDEN_DURATION_MS,
              durationMs: GOLDEN_DURATION_MS,
            };
          }
        }
      }

      if (willEatGolden) {
        g.score += GOLDEN_POINTS;
        g.golden = null;
        hudDirty = true;
        playSound("win", soundEnabledRef.current);
        spawnBurst(
          nextHead,
          ["#fef08a", "#facc15", "#f59e0b", "#ffffff"],
          22,
          65,
          215
        );
        g.rings.push({
          x: nextHead.x * CELL + CELL / 2,
          y: nextHead.y * CELL + CELL / 2,
          radius: CELL * 0.35,
          maxRadius: CELL * 1.9,
          color: "#facc15",
          life: 420,
          maxLife: 420,
        });
        spawnPopup(nextHead, `+${GOLDEN_POINTS}`, "#fde047");
      }

      if (hudDirty) {
        syncHud(g);
      }
    };

    const drawApple = (pos: Point, now: number) => {
      const cx = pos.x * CELL + CELL / 2;
      const cy = pos.y * CELL + CELL / 2;
      const pulse = Math.sin(now / 260);
      const r = CELL * 0.36 + pulse * 0.9;

      // Ambient pulsing halo
      const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, CELL * 0.78);
      glow.addColorStop(0, `rgba(244, 63, 94, ${0.38 + pulse * 0.08})`);
      glow.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * 0.78, 0, Math.PI * 2);
      ctx.fill();

      // Glossy apple body
      const bodyGrad = ctx.createRadialGradient(
        cx - r * 0.32,
        cy - r * 0.32,
        r * 0.12,
        cx,
        cy + r * 0.1,
        r * 1.1
      );
      bodyGrad.addColorStop(0, "#fda4af");
      bodyGrad.addColorStop(0.28, "#f43f5e");
      bodyGrad.addColorStop(0.75, "#dc2626");
      bodyGrad.addColorStop(1, "#881337");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(cx, cy + 1, r, 0, Math.PI * 2);
      ctx.fill();

      // Specular crescent highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.34, cy - r * 0.24, r * 0.26, r * 0.14, -0.65, 0, Math.PI * 2);
      ctx.fill();

      // Stem
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx, cy - r + 2);
      ctx.quadraticCurveTo(cx + 1.5, cy - r - 3.5, cx + 3.5, cy - r - 4);
      ctx.stroke();

      // Leaf
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.ellipse(cx - 3.5, cy - r - 1.2, 4, 2.1, -0.45, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawGoldenFruit = (golden: GoldenFruit, now: number) => {
      const cx = golden.pos.x * CELL + CELL / 2;
      const cy = golden.pos.y * CELL + CELL / 2;
      const ratio = Math.max(0, Math.min(1, golden.remainingMs / golden.durationMs));
      const urgent = golden.remainingMs < 2000;
      const pulse = Math.sin(now / (urgent ? 110 : 210));
      const r = CELL * 0.34 + pulse * 1.1;

      // Golden radial halo
      const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, CELL * 0.92);
      halo.addColorStop(
        0,
        urgent
          ? `rgba(251, 146, 60, ${0.5 + pulse * 0.15})`
          : `rgba(250, 204, 21, ${0.46 + pulse * 0.1})`
      );
      halo.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * 0.92, 0, Math.PI * 2);
      ctx.fill();

      // Shrinking radial countdown ring
      const ringR = CELL * 0.54;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.48)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = urgent ? "#fb7185" : "#fde047";
      ctx.lineWidth = 2.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      const startAngle = -Math.PI / 2;
      ctx.arc(cx, cy, ringR, startAngle, startAngle + Math.PI * 2 * ratio);
      ctx.stroke();

      // Radiant golden fruit orb
      const grad = ctx.createRadialGradient(
        cx - r * 0.3,
        cy - r * 0.3,
        r * 0.1,
        cx,
        cy + r * 0.1,
        r * 1.15
      );
      grad.addColorStop(0, "#fefce8");
      grad.addColorStop(0.28, "#fde047");
      grad.addColorStop(0.7, "#eab308");
      grad.addColorStop(1, "#b45309");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Specular highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.3, cy - r * 0.28, r * 0.26, r * 0.14, -0.65, 0, Math.PI * 2);
      ctx.fill();

      // Tiny rotating sparkle
      const angle = now / 520;
      const sx = cx + Math.cos(angle) * (r * 0.55);
      const sy = cy + Math.sin(angle) * (r * 0.55);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx - 3, sy);
      ctx.lineTo(sx + 3, sy);
      ctx.moveTo(sx, sy - 3);
      ctx.lineTo(sx, sy + 3);
      ctx.stroke();
    };

    const drawSnake = (g: SnakeGameState, alpha: number, now: number) => {
      const len = g.snake.length;
      if (len === 0) return;

      const interp: Point[] = new Array(len);
      for (let i = 0; i < len; i++) {
        const curr = g.snake[i];
        const prev = i < g.prevSnake.length ? g.prevSnake[i] : g.prevSnake[g.prevSnake.length - 1];
        // Skip interpolation across wrap-around jump segments so snake never streaks
        const wrapped = Math.abs(curr.x - prev.x) > 1 || Math.abs(curr.y - prev.y) > 1;
        interp[i] = wrapped
          ? { x: curr.x, y: curr.y }
          : { x: lerp(prev.x, curr.x, alpha), y: lerp(prev.y, curr.y, alpha) };
      }

      const headColor: [number, number, number] = [110, 231, 183]; // #6ee7b7
      const midColor: [number, number, number] = [16, 185, 129]; // #10b981
      const tailColor: [number, number, number] = [4, 120, 87]; // #047857

      const segColor = (t: number) =>
        t < 0.45
          ? lerpColor(headColor, midColor, t / 0.45)
          : lerpColor(midColor, tailColor, (t - 0.45) / 0.55);

      const segWidth = (t: number) => lerp(CELL * 0.78, CELL * 0.4, Math.pow(t, 0.85));

      // Subtle emerald glow under the serpent
      ctx.save();
      ctx.shadowColor = "rgba(52, 211, 153, 0.42)";
      ctx.shadowBlur = 12;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Draw tapered body segments from tail to head, breaking path on wrap-around jumps
      for (let i = len - 1; i >= 1; i--) {
        const a = interp[i];
        const b = interp[i - 1];
        if (Math.abs(a.x - b.x) > 1.5 || Math.abs(a.y - b.y) > 1.5) {
          continue;
        }
        const t = i / Math.max(1, len - 1);
        const ax = a.x * CELL + CELL / 2;
        const ay = a.y * CELL + CELL / 2;
        const bx = b.x * CELL + CELL / 2;
        const by = b.y * CELL + CELL / 2;

        ctx.strokeStyle = segColor(t);
        ctx.lineWidth = segWidth(t);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
      ctx.restore();

      // Polished dorsal sheen along body
      ctx.save();
      ctx.lineCap = "round";
      for (let i = len - 1; i >= 1; i--) {
        const a = interp[i];
        const b = interp[i - 1];
        if (Math.abs(a.x - b.x) > 1.5 || Math.abs(a.y - b.y) > 1.5) {
          continue;
        }
        const t = i / Math.max(1, len - 1);
        const ax = a.x * CELL + CELL / 2;
        const ay = a.y * CELL + CELL / 2;
        const bx = b.x * CELL + CELL / 2;
        const by = b.y * CELL + CELL / 2;

        ctx.strokeStyle = `rgba(209, 250, 229, ${lerp(0.32, 0.1, t)})`;
        ctx.lineWidth = segWidth(t) * 0.28;
        ctx.beginPath();
        ctx.moveTo(ax - 1.5, ay - 2.2);
        ctx.lineTo(bx - 1.5, by - 2.2);
        ctx.stroke();
      }
      ctx.restore();

      // Head
      const hp = interp[0];
      const hx = hp.x * CELL + CELL / 2;
      const hy = hp.y * CELL + CELL / 2;
      const lookDir = g.dirQueue.length > 0 ? g.dirQueue[0] : g.dir;
      const dirVec = DIR_VECTORS[g.dir];
      const lookVec = DIR_VECTORS[lookDir];
      const headRadius = CELL * 0.43;

      // Subtle playful forked tongue flick when near food
      const nearFood =
        g.status === "running" &&
        ((g.apple &&
          Math.hypot(g.apple.x - hp.x, g.apple.y - hp.y) < 2.6) ||
          (g.golden &&
            Math.hypot(g.golden.pos.x - hp.x, g.golden.pos.y - hp.y) < 2.8));
      if (nearFood && Math.sin(now / 65) > 0.1) {
        const tx = hx + dirVec.x * (headRadius + 1);
        const ty = hy + dirVec.y * (headRadius + 1);
        const tipX = hx + dirVec.x * (headRadius + 8);
        const tipY = hy + dirVec.y * (headRadius + 8);
        const perpX = -dirVec.y;
        const perpY = dirVec.x;
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tipX, tipY);
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + (dirVec.x + perpX * 0.7) * 3, tipY + (dirVec.y + perpY * 0.7) * 3);
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + (dirVec.x - perpX * 0.7) * 3, tipY + (dirVec.y - perpY * 0.7) * 3);
        ctx.stroke();
      }

      ctx.save();
      ctx.shadowColor = "rgba(110, 231, 183, 0.55)";
      ctx.shadowBlur = 14;
      const headGrad = ctx.createRadialGradient(
        hx - 3,
        hy - 3,
        2,
        hx,
        hy,
        headRadius * 1.15
      );
      headGrad.addColorStop(0, "#a7f3d0");
      headGrad.addColorStop(0.5, "#34d399");
      headGrad.addColorStop(1, "#059669");
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(hx, hy, headRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Expressive eyes looking in movement direction
      const perpX = -dirVec.y;
      const perpY = dirVec.x;
      const eyeForward = 4.2;
      const eyeSpread = 5.4;
      const eyeR = 3.2;
      const pupilR = 1.65;
      const pupilShift = 1.15;

      for (const side of [-1, 1]) {
        const ex = hx + dirVec.x * eyeForward + perpX * eyeSpread * side;
        const ey = hy + dirVec.y * eyeForward + perpY * eyeSpread * side;

        ctx.fillStyle = "#f0fdf4";
        ctx.beginPath();
        ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
        ctx.fill();

        const px = ex + lookVec.x * pupilShift;
        const py = ey + lookVec.y * pupilShift;
        ctx.fillStyle = "#052e16";
        ctx.beginPath();
        ctx.arc(px, py, pupilR, 0, Math.PI * 2);
        ctx.fill();

        // Tiny glint
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(px - 0.55, py - 0.55, 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawBorder = (now: number, isWrap: boolean) => {
      const inset = 2;
      const w = LOGICAL_WIDTH - inset * 2;
      const h = LOGICAL_HEIGHT - inset * 2;

      ctx.save();
      if (isWrap) {
        // Dashed glowing teal border for Wrap-Around mode
        ctx.shadowColor = "rgba(45, 212, 191, 0.72)";
        ctx.shadowBlur = 12;
        ctx.strokeStyle = "#2dd4bf";
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.lineDashOffset = gameRef.current.status === "running" ? -(now / 45) : 0;
        ctx.strokeRect(inset, inset, w, h);
      } else {
        // Solid glowing amber border for Classic mode
        ctx.shadowColor = "rgba(245, 158, 11, 0.72)";
        ctx.shadowBlur = 12;
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 3.5;
        ctx.strokeRect(inset, inset, w, h);

        // Crisp subtle inner gold highlight
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(inset + 2.5, inset + 2.5, w - 5, h - 5);
      }
      ctx.restore();
    };

    const render = (now: number) => {
      ensureCanvasScale();
      const g = gameRef.current;

      ctx.save();

      // Subtle collision shake
      if (g.shakeMs > 0) {
        const mag = (g.shakeMs / 200) * 5.5;
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Dark-emerald parlor checkerboard
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? "#081c13" : "#0b2419";
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }

      // Soft ambient parlor vignette
      const vignette = ctx.createRadialGradient(
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_HEIGHT * 0.2,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_WIDTH * 0.72
      );
      vignette.addColorStop(0, "rgba(52, 211, 153, 0.04)");
      vignette.addColorStop(1, "rgba(2, 10, 6, 0.42)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      // Expanding rings
      for (const ring of g.rings) {
        const progress = 1 - ring.life / ring.maxLife;
        const r = lerp(ring.radius, ring.maxRadius, progress);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress) * 0.75;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Fruit
      if (g.apple) {
        drawApple(g.apple, now);
      }
      if (g.golden) {
        drawGoldenFruit(g.golden, now);
      }

      // Snake with smooth interpolation between ticks
      const tickMs = getTickMs(g.snake.length);
      const alpha =
        g.status === "ready" || g.status === "gameover"
          ? 1
          : Math.max(0, Math.min(1, g.accumulator / tickMs));
      drawSnake(g, alpha, now);

      // Particles
      for (const p of g.particles) {
        const ratio = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = ratio;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.45 + ratio * 0.55), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating score popups
      ctx.save();
      ctx.font = "700 14px ui-sans-serif, system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const pop of g.popups) {
        const ratio = Math.max(0, pop.life / pop.maxLife);
        ctx.globalAlpha = Math.min(1, ratio * 1.4);
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillText(pop.text, pop.x, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.restore();

      // Brief impact / victory flash
      if (g.flashAlpha > 0.005) {
        ctx.save();
        ctx.globalAlpha = g.flashAlpha;
        ctx.fillStyle = g.flashColor;
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.restore();
      }

      ctx.restore();

      // Glowing arena border (unshaken for crisp cabinet framing)
      drawBorder(now, wrapWallsRef.current);
    };

    const loop = (now: number) => {
      const rawDt = now - lastTime;
      lastTime = now;
      const dt = Math.min(rawDt, 80); // clamp spike after backgrounding
      const g = gameRef.current;

      if (g.status === "running") {
        // Update timed golden fruit only while actively running
        if (g.golden) {
          g.golden.remainingMs -= dt;
          if (g.golden.remainingMs <= 0) {
            g.golden = null;
            syncHud(g);
          }
        }

        g.accumulator += dt;
        let safety = 0;
        while (g.status === "running" && safety < 4) {
          const tickMs = getTickMs(g.snake.length);
          if (g.accumulator < tickMs) break;
          g.accumulator -= tickMs;
          stepTick();
          safety += 1;
        }
      }

      // Update visual particles & effects
      const dtSec = dt / 1000;
      for (let i = g.particles.length - 1; i >= 0; i--) {
        const p = g.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          g.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }

      for (let i = g.rings.length - 1; i >= 0; i--) {
        g.rings[i].life -= dt;
        if (g.rings[i].life <= 0) {
          g.rings.splice(i, 1);
        }
      }

      for (let i = g.popups.length - 1; i >= 0; i--) {
        const pop = g.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          g.popups.splice(i, 1);
          continue;
        }
        pop.y -= 28 * dtSec;
      }

      if (g.shakeMs > 0) {
        g.shakeMs = Math.max(0, g.shakeMs - dt);
      }
      if (g.flashAlpha > 0) {
        g.flashAlpha = Math.max(0, g.flashAlpha - dt * 0.0012);
      }

      render(now);
      rafId = window.requestAnimationFrame(loop);
    };

    ensureCanvasScale();
    render(performance.now());
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [syncHud]);

  // Touch swipe handlers on canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" || e.pointerType === "pen") {
      swipeOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
        moved: false,
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const origin = swipeOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < SWIPE_THRESHOLD_PX) return;

    const dir: Direction =
      absX > absY ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
    enqueueDirection(dir);
    // Reset origin so continuous swipes can chain turns cleanly
    swipeOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      moved: true,
    };
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const origin = swipeOriginRef.current;
    if (origin && origin.pointerId === e.pointerId) {
      swipeOriginRef.current = null;
      if (!origin.moved) {
        startOrTogglePause();
      }
      return;
    }
    if (e.pointerType === "mouse" && e.button === 0) {
      startOrTogglePause();
    }
  };

  const handleCanvasPointerCancel = () => {
    swipeOriginRef.current = null;
  };

  const dpadPress = (dir: Direction) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    enqueueDirection(dir);
  };

  const isPaused = hud.status === "paused";
  const isReady = hud.status === "ready";
  const isGameOver = hud.status === "gameover";

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-3 px-3 py-3 sm:px-6 sm:py-4 select-none">
      {/* Compact Arcade HUD */}
      <div className="w-full max-w-[660px] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-black/35 border border-emerald-400/20 backdrop-blur-sm min-w-[74px]">
            <div className="text-[10px] font-semibold tracking-widest text-emerald-300/75 uppercase leading-none">
              Score
            </div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-[#f5f0e6] leading-tight mt-0.5">
              {hud.score.toLocaleString()}
            </div>
          </div>

          <div
            className={`px-3 py-1.5 rounded-xl bg-black/35 border backdrop-blur-sm min-w-[74px] transition-colors ${
              hud.isNewBest
                ? "border-amber-400/60 bg-amber-500/10"
                : "border-white/12"
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] font-semibold tracking-widest text-amber-300/80 uppercase leading-none">
              <Trophy className="w-2.5 h-2.5" />
              Best
            </div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-amber-200 leading-tight mt-0.5">
              {hud.best.toLocaleString()}
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-black/35 border border-white/12 backdrop-blur-sm min-w-[66px]">
            <div className="text-[10px] font-semibold tracking-widest text-emerald-200/70 uppercase leading-none">
              Length
            </div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-emerald-300 leading-tight mt-0.5">
              {hud.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hud.hasGolden && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-400/15 border border-amber-300/40 text-amber-200 animate-pulse">
              <Sparkles className="w-3 h-3" />
              +{GOLDEN_POINTS}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${
              wrapWalls
                ? "bg-teal-500/15 border-teal-400/35 text-teal-200"
                : "bg-amber-500/15 border-amber-400/35 text-amber-200"
            }`}
          >
            {wrapWalls ? (
              <InfinityIcon className="w-3.5 h-3.5" />
            ) : (
              <Shield className="w-3.5 h-3.5" />
            )}
            {wrapWalls ? "Wrap" : "Classic"}
          </span>

          <button
            type="button"
            disabled={isGameOver || isSpectator}
            onClick={(e) => {
              e.currentTarget.blur();
              startOrTogglePause();
            }}
            aria-label={isPaused ? "Resume game" : isReady ? "Start game" : "Pause game"}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/18 hover:bg-emerald-500/28 active:bg-emerald-500/35 border border-emerald-400/35 text-emerald-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isPaused || isReady ? (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                {isReady ? "Start" : "Resume"}
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                Pause
              </>
            )}
          </button>
        </div>
      </div>

      {/* Arena Canvas Frame */}
      <div
        className={`relative w-full max-w-[min(660px,calc((100dvh-310px)*1.222))] md:max-w-[min(660px,calc((100dvh-195px)*1.222))] min-w-[260px] rounded-xl overflow-hidden shadow-2xl ${
          wrapWalls
            ? "shadow-teal-950/80 ring-1 ring-teal-400/25"
            : "shadow-emerald-950/90 ring-1 ring-amber-400/25"
        }`}
      >
        <canvas
          ref={canvasRef}
          width={LOGICAL_WIDTH}
          height={LOGICAL_HEIGHT}
          style={{ aspectRatio: `${LOGICAL_WIDTH} / ${LOGICAL_HEIGHT}` }}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerCancel}
          className="block w-full h-auto touch-none cursor-pointer"
        />

        {/* Ready Overlay */}
        {isReady && (
          <div
            onClick={startOrTogglePause}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                startOrTogglePause();
              }
            }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-[#04110b]/55 backdrop-blur-[2px] cursor-pointer p-4 text-center"
          >
            <div className="px-5 py-4 rounded-2xl bg-[#071d13]/90 border border-emerald-400/30 shadow-xl max-w-xs">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-emerald-400/15 border border-emerald-300/35 text-emerald-300 mb-2.5">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
              <p className="text-sm sm:text-base font-semibold text-[#f5f0e6]">
                Press any direction or Space to start
              </p>
              <p className="text-[11px] sm:text-xs text-emerald-200/70 mt-1.5">
                {wrapWalls
                  ? "Wrap-Around edges • Red +10 • Golden +50"
                  : "Solid walls • Red +10 • Golden +50"}
              </p>
            </div>
          </div>
        )}

        {/* Paused Overlay */}
        {isPaused && (
          <div
            onClick={startOrTogglePause}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                startOrTogglePause();
              }
            }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-[#04110b]/60 backdrop-blur-[2px] cursor-pointer p-4 text-center"
          >
            <div className="px-6 py-4 rounded-2xl bg-[#071d13]/92 border border-emerald-400/30 shadow-xl">
              <div className="text-lg font-bold tracking-wide text-[#f5f0e6]">Paused</div>
              <p className="text-xs text-emerald-200/75 mt-1">
                Press Space or click to resume
              </p>
            </div>
          </div>
        )}

        {/* Subtle Game Over Overlay (shown if VictoryOverlay is dismissed) */}
        {isGameOver && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#04110b]/45 p-4 text-center">
            <div className="px-5 py-3 rounded-2xl bg-[#071d13]/88 border border-white/15 shadow-lg">
              <div className="text-sm font-bold text-[#f5f0e6]">
                {hud.endReason === "victory" ? "Arena Cleared!" : "Run Over"}
              </div>
              <div className="text-xs text-emerald-200/75 mt-0.5 tabular-nums">
                Score {hud.score.toLocaleString()} • Length {hud.length}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compact On-Screen D-Pad (shown on small screens & touch devices) */}
      <div
        className="flex md:hidden [@media(hover:none)_and_(pointer:coarse)]:flex flex-col items-center gap-1.5 pt-0.5"
        aria-label="Directional controls"
      >
        <button
          type="button"
          aria-label="Move up"
          onPointerDown={dpadPress("up")}
          className="w-12 h-11 rounded-xl bg-black/40 hover:bg-emerald-500/20 active:bg-emerald-400/35 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow-md touch-none cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Move left"
            onPointerDown={dpadPress("left")}
            className="w-12 h-11 rounded-xl bg-black/40 hover:bg-emerald-500/20 active:bg-emerald-400/35 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label={isPaused || isReady ? "Start or resume" : "Pause"}
            onPointerDown={(e) => {
              e.preventDefault();
              startOrTogglePause();
            }}
            className="w-12 h-11 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 active:bg-emerald-400/35 border border-emerald-400/35 text-emerald-200 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            {isPaused || isReady ? (
              <Play className="w-4 h-4 fill-current" />
            ) : (
              <Pause className="w-4 h-4 fill-current" />
            )}
          </button>
          <button
            type="button"
            aria-label="Move right"
            onPointerDown={dpadPress("right")}
            className="w-12 h-11 rounded-xl bg-black/40 hover:bg-emerald-500/20 active:bg-emerald-400/35 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
        <button
          type="button"
          aria-label="Move down"
          onPointerDown={dpadPress("down")}
          className="w-12 h-11 rounded-xl bg-black/40 hover:bg-emerald-500/20 active:bg-emerald-400/35 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow-md touch-none cursor-pointer"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
