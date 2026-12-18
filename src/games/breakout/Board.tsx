"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Heart, Pause, Play, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound, type SoundEffect } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";

/* -------------------------------------------------------------------------- */
/* Constants & Types                                                          */
/* -------------------------------------------------------------------------- */

const CANVAS_W = 720;
const CANVAS_H = 520;

const COLS = 11;
const BRICK_W = 54;
const BRICK_H = 22;
const GAP_X = 6;
const GAP_Y = 6;
const GRID_W = COLS * BRICK_W + (COLS - 1) * GAP_X; // 654
const GRID_OFFSET_X = (CANVAS_W - GRID_W) / 2; // 33
const GRID_OFFSET_Y = 56;

const PADDLE_Y = 474;
const PADDLE_H = 14;
const PADDLE_BASE_W = 104;
const PADDLE_WIDE_W = 152;
const PADDLE_KEY_SPEED = 640;

const BALL_R = 7.5;
const BALL_TRAIL_LEN = 12;
const MAX_BALLS = 6;
const MAX_SUBSTEP_DIST = 4;
const MIN_ABS_VY = 90;
const NUDGE_VY = 96;
const MAX_BOUNCE_ANGLE = (62 * Math.PI) / 180;

const START_LIVES = 3;
const MAX_LIVES = 5;

const POWERUP_DROP_CHANCE = 0.18;
const MAX_ACTIVE_POWERUPS = 4;
const POWERUP_W = 40;
const POWERUP_H = 18;
const POWERUP_FALL_SPEED = 155;
const WIDE_DURATION = 12;
const SLOW_DURATION = 10;
const SLOW_FACTOR = 0.75;

const LEVEL_SPEEDS = [390, 418, 445, 472, 500] as const;
const LEVEL_BANNER_DURATION = 2.1;

type BrickKind = "prism" | "armor" | "gold";
type PowerUpType = "W" | "M" | "S" | "+";

interface BrickPalette {
  top: string;
  bottom: string;
  glow: string;
  border: string;
  spark: string;
}

interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  palette: BrickPalette;
  points: number;
  hitPoints: number;
  hitFlash: number;
  crackSeed: number;
}

interface TrailPoint {
  x: number;
  y: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  docked: boolean;
  dockOffset: number;
  trail: TrailPoint[];
}

interface PowerUp {
  x: number;
  y: number;
  type: PowerUpType;
  pulse: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  vRot: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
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
  size: number;
}

interface SimState {
  levelIndex: number;
  score: number;
  best: number;
  lives: number;
  combo: number;
  paddleX: number;
  paddleW: number;
  paddleVx: number;
  paddleFlash: number;
  bricks: Brick[];
  balls: Ball[];
  powerUps: PowerUp[];
  particles: Particle[];
  rings: ShockRing[];
  popups: FloatingText[];
  wideTimer: number;
  slowTimer: number;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerTimer: number;
  launchLockTimer: number;
  shakeTimer: number;
  shakeIntensity: number;
  paused: boolean;
  finished: boolean;
  hasLaunchedOnce: boolean;
  elapsed: number;
  nextBrickId: number;
}

interface HudSnapshot {
  score: number;
  best: number;
  level: number;
  lives: number;
  combo: number;
  wideSec: number;
  slowSec: number;
  paused: boolean;
  finished: boolean;
}

/* -------------------------------------------------------------------------- */
/* Palettes & Handcrafted Levels                                              */
/* -------------------------------------------------------------------------- */

const PRISM_PALETTES: Record<string, { palette: BrickPalette; points: number }> = {
  R: {
    points: 100,
    palette: {
      top: "#fda4af",
      bottom: "#e11d48",
      glow: "rgba(251, 113, 133, 0.5)",
      border: "rgba(255, 228, 230, 0.45)",
      spark: "#fb7185",
    },
  },
  O: {
    points: 90,
    palette: {
      top: "#fdba74",
      bottom: "#ea580c",
      glow: "rgba(251, 146, 60, 0.48)",
      border: "rgba(255, 237, 213, 0.45)",
      spark: "#fb923c",
    },
  },
  Y: {
    points: 80,
    palette: {
      top: "#fef08a",
      bottom: "#ca8a04",
      glow: "rgba(250, 204, 21, 0.45)",
      border: "rgba(254, 249, 195, 0.5)",
      spark: "#facc15",
    },
  },
  G: {
    points: 70,
    palette: {
      top: "#6ee7b7",
      bottom: "#059669",
      glow: "rgba(52, 211, 153, 0.48)",
      border: "rgba(209, 250, 229, 0.45)",
      spark: "#34d399",
    },
  },
  C: {
    points: 60,
    palette: {
      top: "#7dd3fc",
      bottom: "#0284c7",
      glow: "rgba(56, 189, 248, 0.5)",
      border: "rgba(224, 242, 254, 0.48)",
      spark: "#38bdf8",
    },
  },
  V: {
    points: 50,
    palette: {
      top: "#c4b5fd",
      bottom: "#7c3aed",
      glow: "rgba(167, 139, 250, 0.5)",
      border: "rgba(237, 233, 254, 0.45)",
      spark: "#a78bfa",
    },
  },
  M: {
    points: 50,
    palette: {
      top: "#f0abfc",
      bottom: "#c026d3",
      glow: "rgba(232, 121, 249, 0.48)",
      border: "rgba(250, 232, 255, 0.45)",
      spark: "#e879f9",
    },
  },
};

const ARMOR_PALETTE: BrickPalette = {
  top: "#e2e8f0",
  bottom: "#475569",
  glow: "rgba(148, 163, 184, 0.45)",
  border: "rgba(248, 250, 252, 0.6)",
  spark: "#cbd5e1",
};

const GOLD_PALETTE: BrickPalette = {
  top: "#fef3c7",
  bottom: "#b45309",
  glow: "rgba(251, 191, 36, 0.55)",
  border: "rgba(254, 243, 199, 0.72)",
  spark: "#fbbf24",
};

const POWERUP_STYLES: Record<
  PowerUpType,
  { bgTop: string; bgBottom: string; glow: string; label: string; color: string; weight: number }
> = {
  W: {
    bgTop: "#67e8f9",
    bgBottom: "#0891b2",
    glow: "rgba(34, 211, 238, 0.75)",
    label: "WIDE PADDLE!",
    color: "#67e8f9",
    weight: 32,
  },
  M: {
    bgTop: "#d8b4fe",
    bgBottom: "#9333ea",
    glow: "rgba(192, 132, 252, 0.75)",
    label: "MULTI-BALL!",
    color: "#d8b4fe",
    weight: 30,
  },
  S: {
    bgTop: "#fde68a",
    bgBottom: "#d97706",
    glow: "rgba(251, 191, 36, 0.75)",
    label: "SLOW-MO!",
    color: "#fde68a",
    weight: 26,
  },
  "+": {
    bgTop: "#fda4af",
    bgBottom: "#e11d48",
    glow: "rgba(251, 113, 133, 0.78)",
    label: "+1 LIFE!",
    color: "#fda4af",
    weight: 12,
  },
};

interface LevelDef {
  name: string;
  rows: readonly string[];
}

const LEVELS: readonly LevelDef[] = [
  {
    name: "Rainbow Prism",
    rows: [
      "RRRRRRRRRRR",
      "OOOOOOOOOOO",
      "YYYYYYYYYYY",
      "GGGGGGGGGGG",
      "CCCCCCCCCCC",
      "VVVVVVVVVVV",
    ],
  },
  {
    name: "Fortified Rows",
    rows: [
      "22222222222",
      "RR.OOOOO.RR",
      "YYYY222YYYY",
      ".GGGGGGGGG.",
      "CCC.VVV.CCC",
      ".MMMMMMMMM.",
    ],
  },
  {
    name: "Diamond Fortress",
    rows: [
      "3....R....3",
      "...O.2.O...",
      "..Y2.3.2Y..",
      ".G23.3.32G.",
      "..C2.3.2C..",
      "...V.2.V...",
      "3....M....3",
    ],
  },
  {
    name: "Twin Columns & Arch",
    rows: [
      "..2223222..",
      ".2RR.O.RR2.",
      "2Y..232..Y2",
      "2G.C333C.G2",
      "2C..232..C2",
      "2V.M...M.V2",
      ".2..CCC..2.",
    ],
  },
  {
    name: "Grand Citadel",
    rows: [
      "3.2.333.2.3",
      "22222322222",
      "RRO2YYY2ORR",
      "G.2C333C2.G",
      "C.2V232V2.C",
      "MM2.GGG.2MM",
      ".222CCC222.",
      "..VVV3VVV..",
    ],
  },
];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function buildBricks(levelIndex: number, startId: number): { bricks: Brick[]; nextId: number } {
  const def = LEVELS[levelIndex] ?? LEVELS[0];
  const bricks: Brick[] = [];
  let id = startId;

  def.rows.forEach((row, r) => {
    for (let c = 0; c < COLS && c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;

      const x = GRID_OFFSET_X + c * (BRICK_W + GAP_X);
      const y = GRID_OFFSET_Y + r * (BRICK_H + GAP_Y);
      const crackSeed = ((r * 31 + c * 17 + levelIndex * 13) % 97) / 97;

      if (ch === "2") {
        bricks.push({
          id: id++,
          x,
          y,
          w: BRICK_W,
          h: BRICK_H,
          hp: 2,
          maxHp: 2,
          kind: "armor",
          palette: ARMOR_PALETTE,
          points: 180,
          hitPoints: 40,
          hitFlash: 0,
          crackSeed,
        });
      } else if (ch === "3") {
        bricks.push({
          id: id++,
          x,
          y,
          w: BRICK_W,
          h: BRICK_H,
          hp: 3,
          maxHp: 3,
          kind: "gold",
          palette: GOLD_PALETTE,
          points: 300,
          hitPoints: 50,
          hitFlash: 0,
          crackSeed,
        });
      } else {
        const entry = PRISM_PALETTES[ch];
        if (!entry) continue;
        bricks.push({
          id: id++,
          x,
          y,
          w: BRICK_W,
          h: BRICK_H,
          hp: 1,
          maxHp: 1,
          kind: "prism",
          palette: entry.palette,
          points: entry.points,
          hitPoints: 0,
          hitFlash: 0,
          crackSeed,
        });
      }
    }
  });

  return { bricks, nextId: id };
}

function createDockedBall(paddleX: number): Ball {
  return {
    x: paddleX,
    y: PADDLE_Y - BALL_R - 1,
    vx: 0,
    vy: 0,
    docked: true,
    dockOffset: 0,
    trail: [],
  };
}

function createInitialSim(best: number): SimState {
  const { bricks, nextId } = buildBricks(0, 1);
  return {
    levelIndex: 0,
    score: 0,
    best,
    lives: START_LIVES,
    combo: 0,
    paddleX: CANVAS_W / 2,
    paddleW: PADDLE_BASE_W,
    paddleVx: 0,
    paddleFlash: 0,
    bricks,
    balls: [createDockedBall(CANVAS_W / 2)],
    powerUps: [],
    particles: [],
    rings: [],
    popups: [],
    wideTimer: 0,
    slowTimer: 0,
    bannerTitle: "LEVEL 1",
    bannerSubtitle: LEVELS[0].name,
    bannerTimer: 1.6,
    launchLockTimer: 0.15,
    shakeTimer: 0,
    shakeIntensity: 0,
    paused: false,
    finished: false,
    hasLaunchedOnce: false,
    elapsed: 0,
    nextBrickId: nextId,
  };
}

function pickPowerUpType(): PowerUpType {
  const types: PowerUpType[] = ["W", "M", "S", "+"];
  const total = types.reduce((acc, t) => acc + POWERUP_STYLES[t].weight, 0);
  let roll = Math.random() * total;
  for (const t of types) {
    roll -= POWERUP_STYLES[t].weight;
    if (roll <= 0) return t;
  }
  return "W";
}

function getTargetBallSpeed(state: SimState): number {
  const base = LEVEL_SPEEDS[clamp(state.levelIndex, 0, LEVEL_SPEEDS.length - 1)];
  return state.slowTimer > 0 ? base * SLOW_FACTOR : base;
}

function applyAntiTrapAndNormalize(ball: Ball, targetSpeed: number): void {
  if (Math.abs(ball.vy) < MIN_ABS_VY) {
    const sign = ball.vy < 0 ? -1 : 1;
    ball.vy = sign * NUDGE_VY;
  }
  const len = Math.hypot(ball.vx, ball.vy);
  if (len > 0.0001) {
    ball.vx = (ball.vx / len) * targetSpeed;
    ball.vy = (ball.vy / len) * targetSpeed;
  }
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

function drawCracks(ctx: CanvasRenderingContext2D, brick: Brick): void {
  const damage = brick.maxHp - brick.hp;
  if (damage <= 0) return;

  const cx = brick.x + brick.w * (0.28 + brick.crackSeed * 0.44);
  const cy = brick.y + brick.h * 0.5;
  const heavy = damage >= 2;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawPaths = (offsetX: number, offsetY: number, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    // Primary jagged fracture
    ctx.moveTo(cx + offsetX, cy + offsetY);
    ctx.lineTo(cx - 9 + offsetX, cy - 5 + offsetY);
    ctx.lineTo(cx - 14 + offsetX, brick.y + 1 + offsetY);

    ctx.moveTo(cx + offsetX, cy + offsetY);
    ctx.lineTo(cx + 8 + offsetX, cy + 4 + offsetY);
    ctx.lineTo(cx + 15 + offsetX, brick.y + brick.h - 1 + offsetY);

    ctx.moveTo(cx - 9 + offsetX, cy - 5 + offsetY);
    ctx.lineTo(cx - 4 + offsetX, brick.y + brick.h - 3 + offsetY);

    if (heavy) {
      // Secondary branching fractures for heavily damaged 3-HP bricks
      ctx.moveTo(cx + offsetX, cy + offsetY);
      ctx.lineTo(cx + 11 + offsetX, cy - 4 + offsetY);
      ctx.lineTo(cx + 21 + offsetX, brick.y + 2 + offsetY);

      ctx.moveTo(cx + 8 + offsetX, cy + 4 + offsetY);
      ctx.lineTo(cx - 1 + offsetX, brick.y + 2 + offsetY);

      ctx.moveTo(cx - 9 + offsetX, cy - 5 + offsetY);
      ctx.lineTo(cx - 20 + offsetX, cy + 3 + offsetY);
    }
    ctx.stroke();
  };

  drawPaths(0.8, 0.8, "rgba(255, 255, 255, 0.42)", 1.3);
  drawPaths(0, 0, "rgba(15, 23, 42, 0.85)", 1.5);
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Board Component                                                            */
/* -------------------------------------------------------------------------- */

export default function Board(
  props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>
) {
  const { view, onAction, events, settings } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim(0));
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
  const pointerDragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
  });
  const lastSoundAtRef = useRef<Partial<Record<SoundEffect, number>>>({});
  const lastStartEventIdRef = useRef<string | null>(null);

  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const soundEnabledRef = useRef(settings.soundEnabled);
  soundEnabledRef.current = settings.soundEnabled;

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    best: 0,
    level: 1,
    lives: START_LIVES,
    combo: 0,
    wideSec: 0,
    slowSec: 0,
    paused: false,
    finished: false,
  });

  const syncHud = useCallback((state: SimState) => {
    const next: HudSnapshot = {
      score: state.score,
      best: Math.max(state.best, state.score),
      level: state.levelIndex + 1,
      lives: state.lives,
      combo: state.combo,
      wideSec: state.wideTimer > 0 ? Math.ceil(state.wideTimer) : 0,
      slowSec: state.slowTimer > 0 ? Math.ceil(state.slowTimer) : 0,
      paused: state.paused,
      finished: state.finished,
    };
    setHud((prev) => {
      if (
        prev.score === next.score &&
        prev.best === next.best &&
        prev.level === next.level &&
        prev.lives === next.lives &&
        prev.combo === next.combo &&
        prev.wideSec === next.wideSec &&
        prev.slowSec === next.slowSec &&
        prev.paused === next.paused &&
        prev.finished === next.finished
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const triggerSound = useCallback((effect: SoundEffect, minGapMs = 35) => {
    if (!soundEnabledRef.current) return;
    const now = performance.now();
    const prev = lastSoundAtRef.current[effect] ?? 0;
    if (now - prev < minGapMs) return;
    lastSoundAtRef.current[effect] = now;
    playSound(effect, true);
  }, []);

  const launchDockedBalls = useCallback(() => {
    const state = simRef.current;
    if (state.paused || state.finished || state.launchLockTimer > 0) return;

    const speed = getTargetBallSpeed(state);
    let launched = false;

    for (const ball of state.balls) {
      if (!ball.docked) continue;
      ball.docked = false;
      const moveBias = clamp(state.paddleVx / 600, -0.35, 0.35);
      const jitter = (Math.random() - 0.5) * 0.22;
      const angle = -Math.PI / 2 + clamp(moveBias + jitter, -0.45, 0.45);
      ball.vx = Math.cos(angle) * speed;
      ball.vy = Math.sin(angle) * speed;
      applyAntiTrapAndNormalize(ball, speed);
      launched = true;
    }

    if (launched) {
      state.hasLaunchedOnce = true;
      state.paddleFlash = 0.65;
      triggerSound("piece", 20);
    }
  }, [triggerSound]);

  const togglePause = useCallback(() => {
    const state = simRef.current;
    if (state.finished) return;
    state.paused = !state.paused;
    syncHud(state);
  }, [syncHud]);

  // Load persisted high score on client mount
  useEffect(() => {
    const saved = getArcadeHighScore("breakout");
    simRef.current.best = saved;
    syncHud(simRef.current);
  }, [syncHud]);

  // Detect fresh game restarts triggered by GameRoomShell (Play Again / Restart)
  useEffect(() => {
    const startEvent = events.find((ev) => ev.type === "game_start");
    const startId = startEvent?.id ?? null;

    if (lastStartEventIdRef.current === null) {
      lastStartEventIdRef.current = startId;
      return;
    }

    if (startId && startId !== lastStartEventIdRef.current) {
      lastStartEventIdRef.current = startId;
      const saved = getArcadeHighScore("breakout");
      simRef.current = createInitialSim(saved);
      keysRef.current.left = false;
      keysRef.current.right = false;
      syncHud(simRef.current);
    }
  }, [events, syncHud]);

  // Keep finished state synced if engine ends externally
  useEffect(() => {
    if (view.phase === "finished" && !simRef.current.finished) {
      simRef.current.finished = true;
      syncHud(simRef.current);
    }
  }, [view.phase, syncHud]);

  // Keyboard controls & blur teardown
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

      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        keysRef.current.left = true;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        keysRef.current.right = true;
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        launchDockedBalls();
      } else if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        if (!e.repeat) {
          e.preventDefault();
          togglePause();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        keysRef.current.left = false;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        keysRef.current.right = false;
      }
    };

    const onBlur = () => {
      keysRef.current.left = false;
      keysRef.current.right = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [launchDockedBalls, togglePause]);

  // Main 60fps requestAnimationFrame loop + DPR canvas sizing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const configureCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    configureCanvasSize();
    window.addEventListener("resize", configureCanvasSize);

    const spawnParticles = (
      state: SimState,
      x: number,
      y: number,
      color: string,
      count: number,
      speedMin: number,
      speedMax: number,
      sizeMax = 5
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const maxLife = 0.28 + Math.random() * 0.36;
        state.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 25,
          size: 2 + Math.random() * (sizeMax - 2),
          color,
          alpha: 1,
          life: maxLife,
          maxLife,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 12,
        });
      }
    };

    const spawnPopup = (
      state: SimState,
      x: number,
      y: number,
      text: string,
      color: string,
      size = 13
    ) => {
      state.popups.push({
        x: clamp(x, 42, CANVAS_W - 42),
        y: clamp(y, 24, CANVAS_H - 36),
        text,
        color,
        life: 0.78,
        maxLife: 0.78,
        size,
      });
    };

    const finishGame = (state: SimState, clearedAll: boolean) => {
      if (state.finished) return;
      state.finished = true;
      state.paused = false;

      const finalScore = Math.round(state.score);
      saveArcadeHighScore("breakout", finalScore);
      if (finalScore > state.best) {
        state.best = finalScore;
      }

      const summary = clearedAll
        ? `Cleared all ${LEVELS.length} levels with ${finalScore.toLocaleString()} points!`
        : `Reached Level ${state.levelIndex + 1} with ${finalScore.toLocaleString()} points.`;

      syncHud(state);

      onActionRef.current({
        type: "finish",
        score: finalScore,
        winnerIndex: clearedAll ? 0 : null,
        summary,
      });
    };

    const applyPowerUp = (state: SimState, type: PowerUpType, x: number, y: number) => {
      const style = POWERUP_STYLES[type];
      triggerSound("dice", 40);
      spawnParticles(state, x, y, style.color, 16, 70, 220, 4.5);
      state.rings.push({
        x,
        y,
        r: 8,
        maxR: 48,
        color: style.color,
        life: 0.34,
        maxLife: 0.34,
      });

      if (type === "W") {
        state.wideTimer = WIDE_DURATION;
        spawnPopup(state, x, y - 10, style.label, style.color, 14);
      } else if (type === "S") {
        state.slowTimer = SLOW_DURATION;
        const speed = getTargetBallSpeed(state);
        for (const ball of state.balls) {
          if (!ball.docked) applyAntiTrapAndNormalize(ball, speed);
        }
        spawnPopup(state, x, y - 10, style.label, style.color, 14);
      } else if (type === "M") {
        const active = state.balls.filter((b) => !b.docked);
        const source = active[0] ?? state.balls[0];
        if (source) {
          const speed = getTargetBallSpeed(state);
          const baseAngle = source.docked
            ? -Math.PI / 2
            : Math.atan2(source.vy, source.vx);
          const offsets = [-0.38, 0.38];
          for (const delta of offsets) {
            if (state.balls.length >= MAX_BALLS) break;
            const angle = baseAngle + delta;
            const spawned: Ball = {
              x: source.x,
              y: source.y,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              docked: false,
              dockOffset: 0,
              trail: [],
            };
            applyAntiTrapAndNormalize(spawned, speed);
            state.balls.push(spawned);
          }
        }
        spawnPopup(state, x, y - 10, style.label, style.color, 14);
      } else if (type === "+") {
        if (state.lives < MAX_LIVES) {
          state.lives += 1;
          spawnPopup(state, x, y - 10, style.label, style.color, 14);
        } else {
          state.score += 250;
          spawnPopup(state, x, y - 10, "+250 MAX LIFE", style.color, 13);
        }
      }
    };

    const advanceLevel = (state: SimState) => {
      const clearBonus = 250 * (state.levelIndex + 1);
      state.score += clearBonus;
      spawnPopup(
        state,
        CANVAS_W / 2,
        CANVAS_H * 0.44,
        `STAGE CLEAR +${clearBonus}`,
        "#fde68a",
        18
      );
      triggerSound("win", 100);

      if (state.levelIndex >= LEVELS.length - 1) {
        finishGame(state, true);
        return;
      }

      state.levelIndex += 1;
      const built = buildBricks(state.levelIndex, state.nextBrickId);
      state.bricks = built.bricks;
      state.nextBrickId = built.nextId;
      state.powerUps = [];
      state.combo = 0;
      state.balls = [createDockedBall(state.paddleX)];
      state.bannerTitle = `LEVEL ${state.levelIndex + 1}`;
      state.bannerSubtitle = LEVELS[state.levelIndex].name;
      state.bannerTimer = LEVEL_BANNER_DURATION;
      state.launchLockTimer = 0.45;
      syncHud(state);
    };

    const stepSimulation = (state: SimState, dt: number) => {
      state.elapsed += dt;

      // Decay visual timers even while paused? Only when active so pause truly freezes motion.
      if (state.paused || state.finished) return;

      if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.launchLockTimer > 0) {
        state.launchLockTimer = Math.max(0, state.launchLockTimer - dt);
      }
      if (state.paddleFlash > 0) state.paddleFlash = Math.max(0, state.paddleFlash - dt * 3.8);
      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);

      if (state.wideTimer > 0) state.wideTimer = Math.max(0, state.wideTimer - dt);
      if (state.slowTimer > 0) state.slowTimer = Math.max(0, state.slowTimer - dt);

      // Smooth paddle width transition
      const targetPaddleW = state.wideTimer > 0 ? PADDLE_WIDE_W : PADDLE_BASE_W;
      state.paddleW += (targetPaddleW - state.paddleW) * Math.min(1, dt * 12);

      // Keyboard paddle movement
      const prevPaddleX = state.paddleX;
      const moveDir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
      if (moveDir !== 0) {
        state.paddleX += moveDir * PADDLE_KEY_SPEED * dt;
      }
      const halfW = state.paddleW / 2;
      state.paddleX = clamp(state.paddleX, halfW + 8, CANVAS_W - halfW - 8);
      state.paddleVx = dt > 0 ? (state.paddleX - prevPaddleX) / dt : 0;

      // Brick hit flash decay
      for (const brick of state.bricks) {
        if (brick.hitFlash > 0) {
          brick.hitFlash = Math.max(0, brick.hitFlash - dt * 6);
        }
      }

      // Update balls with substepping to prevent tunneling
      const targetSpeed = getTargetBallSpeed(state);
      const survivingBalls: Ball[] = [];

      for (const ball of state.balls) {
        if (ball.docked) {
          ball.x = state.paddleX + ball.dockOffset;
          ball.y = PADDLE_Y - BALL_R - 1;
          ball.trail.length = 0;
          survivingBalls.push(ball);
          continue;
        }

        // Smoothly normalize toward target speed (e.g. entering/leaving slow-mo)
        const curSpeed = Math.hypot(ball.vx, ball.vy);
        if (curSpeed > 0.001 && Math.abs(curSpeed - targetSpeed) > 1) {
          const blended = curSpeed + (targetSpeed - curSpeed) * Math.min(1, dt * 10);
          ball.vx = (ball.vx / curSpeed) * blended;
          ball.vy = (ball.vy / curSpeed) * blended;
        }

        const totalDist = Math.hypot(ball.vx, ball.vy) * dt;
        const steps = Math.max(1, Math.ceil(totalDist / MAX_SUBSTEP_DIST));
        const subDt = dt / steps;

        for (let s = 0; s < steps; s++) {
          ball.x += ball.vx * subDt;
          ball.y += ball.vy * subDt;

          // Wall collisions
          if (ball.x - BALL_R < 0) {
            ball.x = BALL_R;
            ball.vx = Math.abs(ball.vx);
            applyAntiTrapAndNormalize(ball, targetSpeed);
            triggerSound("tick", 40);
          } else if (ball.x + BALL_R > CANVAS_W) {
            ball.x = CANVAS_W - BALL_R;
            ball.vx = -Math.abs(ball.vx);
            applyAntiTrapAndNormalize(ball, targetSpeed);
            triggerSound("tick", 40);
          }

          if (ball.y - BALL_R < 0) {
            ball.y = BALL_R;
            ball.vy = Math.abs(ball.vy);
            applyAntiTrapAndNormalize(ball, targetSpeed);
            triggerSound("tick", 40);
          }

          // Paddle collision (only when moving downward)
          if (
            ball.vy > 0 &&
            ball.y + BALL_R >= PADDLE_Y &&
            ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
            ball.x + BALL_R * 0.6 >= state.paddleX - halfW &&
            ball.x - BALL_R * 0.6 <= state.paddleX + halfW
          ) {
            const offset = clamp((ball.x - state.paddleX) / halfW, -1, 1);
            const bounceAngle = -Math.PI / 2 + offset * MAX_BOUNCE_ANGLE;
            ball.vx = Math.cos(bounceAngle) * targetSpeed;
            ball.vy = Math.sin(bounceAngle) * targetSpeed;
            ball.y = PADDLE_Y - BALL_R - 0.5;
            applyAntiTrapAndNormalize(ball, targetSpeed);

            state.combo = 0;
            state.paddleFlash = 1;
            spawnParticles(state, ball.x, PADDLE_Y, "#7dd3fc", 6, 40, 140, 3);
            triggerSound("piece", 30);
          }

          // Brick collision (at most one brick per substep per ball)
          let hitIndex = -1;
          for (let i = 0; i < state.bricks.length; i++) {
            const b = state.bricks[i];
            const closestX = clamp(ball.x, b.x, b.x + b.w);
            const closestY = clamp(ball.y, b.y, b.y + b.h);
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;
            if (dx * dx + dy * dy <= BALL_R * BALL_R) {
              hitIndex = i;
              // Resolve collision axis via penetration depth
              const overlapLeft = ball.x + BALL_R - b.x;
              const overlapRight = b.x + b.w - (ball.x - BALL_R);
              const overlapTop = ball.y + BALL_R - b.y;
              const overlapBottom = b.y + b.h - (ball.y - BALL_R);
              const minOverlapX = Math.min(overlapLeft, overlapRight);
              const minOverlapY = Math.min(overlapTop, overlapBottom);

              if (minOverlapX < minOverlapY) {
                ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
                ball.x += overlapLeft < overlapRight ? -minOverlapX : minOverlapX;
              } else {
                ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
                ball.y += overlapTop < overlapBottom ? -minOverlapY : minOverlapY;
              }
              applyAntiTrapAndNormalize(ball, targetSpeed);
              break;
            }
          }

          if (hitIndex !== -1) {
            const brick = state.bricks[hitIndex];
            const bx = brick.x + brick.w / 2;
            const by = brick.y + brick.h / 2;
            brick.hp -= 1;
            brick.hitFlash = 1;

            state.combo += 1;
            const mult = Math.min(1 + (state.combo - 1) * 0.25, 4);

            if (brick.hp <= 0) {
              const gained = Math.round(brick.points * mult);
              state.score += gained;
              state.bricks.splice(hitIndex, 1);

              spawnParticles(state, bx, by, brick.palette.spark, 14, 65, 240, 5.2);
              state.rings.push({
                x: bx,
                y: by,
                r: 6,
                maxR: 32,
                color: brick.palette.spark,
                life: 0.24,
                maxLife: 0.24,
              });

              const label =
                state.combo >= 3 ? `+${gained} ×${mult.toFixed(mult % 1 === 0 ? 0 : 1)}` : `+${gained}`;
              spawnPopup(state, bx, by, label, brick.palette.top, state.combo >= 4 ? 14 : 12);

              triggerSound(brick.maxHp > 1 ? "capture" : "tile", 30);

              if (
                state.powerUps.length < MAX_ACTIVE_POWERUPS &&
                Math.random() < POWERUP_DROP_CHANCE
              ) {
                state.powerUps.push({
                  x: bx,
                  y: by,
                  type: pickPowerUpType(),
                  pulse: 0,
                });
              }
            } else {
              const gained = Math.round(brick.hitPoints * mult);
              state.score += gained;
              spawnParticles(state, ball.x, ball.y, brick.palette.spark, 6, 45, 160, 3.2);
              spawnPopup(state, bx, by - 4, `+${gained}`, brick.palette.top, 11);
              triggerSound("chip", 30);
            }
          }
        }

        // Record trail point
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > BALL_TRAIL_LEN) {
          ball.trail.shift();
        }

        if (ball.y - BALL_R <= CANVAS_H + 10) {
          survivingBalls.push(ball);
        }
      }

      state.balls = survivingBalls;

      // Update falling power-ups
      const survivingPowerUps: PowerUp[] = [];
      for (const pu of state.powerUps) {
        pu.y += POWERUP_FALL_SPEED * dt;
        pu.pulse += dt * 5;

        const caught =
          pu.y + POWERUP_H / 2 >= PADDLE_Y &&
          pu.y - POWERUP_H / 2 <= PADDLE_Y + PADDLE_H &&
          pu.x + POWERUP_W / 2 >= state.paddleX - halfW &&
          pu.x - POWERUP_W / 2 <= state.paddleX + halfW;

        if (caught) {
          applyPowerUp(state, pu.type, pu.x, PADDLE_Y);
        } else if (pu.y - POWERUP_H / 2 <= CANVAS_H + 16) {
          survivingPowerUps.push(pu);
        }
      }
      state.powerUps = survivingPowerUps;

      // Update particles
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        p.vy += 320 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.alpha = p.life / p.maxLife;
      }

      // Update shock rings
      for (let i = state.rings.length - 1; i >= 0; i--) {
        const r = state.rings[i];
        r.life -= dt;
        if (r.life <= 0) {
          state.rings.splice(i, 1);
          continue;
        }
        const t = 1 - r.life / r.maxLife;
        r.r = 6 + (r.maxR - 6) * t;
      }

      // Update floating popups
      for (let i = state.popups.length - 1; i >= 0; i--) {
        const pop = state.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          state.popups.splice(i, 1);
          continue;
        }
        pop.y -= 36 * dt;
      }

      // Check stage clear
      if (state.bricks.length === 0) {
        advanceLevel(state);
        return;
      }

      // Check lost last active ball
      if (state.balls.length === 0) {
        state.lives -= 1;
        state.combo = 0;
        state.wideTimer = 0;
        state.slowTimer = 0;
        state.powerUps = [];
        state.shakeTimer = 0.24;
        state.shakeIntensity = 6;
        triggerSound("capture", 50);

        if (state.lives <= 0) {
          finishGame(state, false);
        } else {
          state.balls.push(createDockedBall(state.paddleX));
          state.launchLockTimer = 0.25;
        }
      }
    };

    const render = (state: SimState) => {
      ctx.save();

      // Subtle camera shake on life loss
      if (state.shakeTimer > 0) {
        const mag = state.shakeIntensity * (state.shakeTimer / 0.24);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Background gradient
      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, "#0b1a33");
      bg.addColorStop(0.55, "#081326");
      bg.addColorStop(1, "#050b16");
      ctx.fillStyle = bg;
      ctx.fillRect(-10, -10, CANVAS_W + 20, CANVAS_H + 20);

      // Soft ambient prism glow
      const glow = ctx.createRadialGradient(
        CANVAS_W / 2,
        140,
        20,
        CANVAS_W / 2,
        200,
        360
      );
      glow.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      glow.addColorStop(0.6, "rgba(139, 92, 246, 0.05)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle architectural grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 40; x < CANVAS_W; x += 40) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, CANVAS_H);
      }
      for (let y = 40; y < CANVAS_H; y += 40) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(CANVAS_W, y + 0.5);
      }
      ctx.stroke();

      // Subtle danger line below paddle
      const dangerGrad = ctx.createLinearGradient(0, CANVAS_H - 18, 0, CANVAS_H);
      dangerGrad.addColorStop(0, "rgba(244, 63, 94, 0)");
      dangerGrad.addColorStop(1, "rgba(244, 63, 94, 0.14)");
      ctx.fillStyle = dangerGrad;
      ctx.fillRect(0, CANVAS_H - 18, CANVAS_W, 18);

      // Slow-mo subtle screen tint
      if (state.slowTimer > 0) {
        const pulse = 0.05 + Math.sin(state.elapsed * 4) * 0.02;
        ctx.fillStyle = `rgba(251, 191, 36, ${pulse.toFixed(3)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Draw bricks
      for (const brick of state.bricks) {
        const grad = ctx.createLinearGradient(brick.x, brick.y, brick.x, brick.y + brick.h);
        grad.addColorStop(0, brick.palette.top);
        grad.addColorStop(1, brick.palette.bottom);

        drawRoundedRect(ctx, brick.x, brick.y, brick.w, brick.h, 5);
        ctx.fillStyle = grad;
        ctx.fill();

        // Top glossy bevel highlight
        drawRoundedRect(ctx, brick.x + 2, brick.y + 2, brick.w - 4, brick.h * 0.4, 3);
        ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
        ctx.fill();

        // Armored/Gold accents
        if (brick.kind === "armor") {
          ctx.fillStyle = "rgba(248, 250, 252, 0.45)";
          ctx.beginPath();
          ctx.arc(brick.x + 6, brick.y + brick.h / 2, 1.5, 0, Math.PI * 2);
          ctx.arc(brick.x + brick.w - 6, brick.y + brick.h / 2, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (brick.kind === "gold") {
          // Subtle diagonal glint & center diamond
          const cx = brick.x + brick.w / 2;
          const cy = brick.y + brick.h / 2;
          ctx.fillStyle = "rgba(255, 251, 235, 0.52)";
          ctx.beginPath();
          ctx.moveTo(cx, cy - 4);
          ctx.lineTo(cx + 4, cy);
          ctx.lineTo(cx, cy + 4);
          ctx.lineTo(cx - 4, cy);
          ctx.closePath();
          ctx.fill();
        }

        // Crisp rim
        drawRoundedRect(ctx, brick.x + 0.5, brick.y + 0.5, brick.w - 1, brick.h - 1, 5);
        ctx.strokeStyle = brick.palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Cracks for damaged multi-HP bricks
        if (brick.hp < brick.maxHp) {
          drawCracks(ctx, brick);
        }

        // Hit flash overlay
        if (brick.hitFlash > 0) {
          drawRoundedRect(ctx, brick.x, brick.y, brick.w, brick.h, 5);
          ctx.fillStyle = `rgba(255, 255, 255, ${(brick.hitFlash * 0.55).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Draw shock rings
      for (const ring of state.rings) {
        const alpha = (ring.life / ring.maxLife) * 0.65;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw falling power-up capsules
      for (const pu of state.powerUps) {
        const style = POWERUP_STYLES[pu.type];
        const x = pu.x - POWERUP_W / 2;
        const y = pu.y - POWERUP_H / 2;

        ctx.save();
        ctx.shadowColor = style.glow;
        ctx.shadowBlur = 10 + Math.sin(pu.pulse) * 3;
        const grad = ctx.createLinearGradient(x, y, x, y + POWERUP_H);
        grad.addColorStop(0, style.bgTop);
        grad.addColorStop(1, style.bgBottom);
        drawRoundedRect(ctx, x, y, POWERUP_W, POWERUP_H, POWERUP_H / 2);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = "#08101e";
        ctx.font = "800 12px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pu.type, pu.x, pu.y + 0.5);
        ctx.restore();
      }

      // Draw particles
      for (const p of state.particles) {
        ctx.save();
        ctx.globalAlpha = clamp(p.alpha, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.75);
        ctx.restore();
      }

      // Draw paddle
      const px = state.paddleX - state.paddleW / 2;
      const isWide = state.wideTimer > 0;
      ctx.save();
      ctx.shadowColor = isWide ? "rgba(34, 211, 238, 0.8)" : "rgba(56, 189, 248, 0.65)";
      ctx.shadowBlur = 14 + state.paddleFlash * 10;

      const pGrad = ctx.createLinearGradient(px, PADDLE_Y, px, PADDLE_Y + PADDLE_H);
      if (isWide) {
        pGrad.addColorStop(0, "#a5f3fc");
        pGrad.addColorStop(0.5, "#22d3ee");
        pGrad.addColorStop(1, "#0e7490");
      } else {
        pGrad.addColorStop(0, "#e0f2fe");
        pGrad.addColorStop(0.5, "#38bdf8");
        pGrad.addColorStop(1, "#0369a1");
      }
      drawRoundedRect(ctx, px, PADDLE_Y, state.paddleW, PADDLE_H, PADDLE_H / 2);
      ctx.fillStyle = pGrad;
      ctx.fill();

      ctx.shadowBlur = 0;
      // Metallic end caps
      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
      drawRoundedRect(ctx, px + 3, PADDLE_Y + 2.5, 10, PADDLE_H - 5, 4);
      ctx.fill();
      drawRoundedRect(ctx, px + state.paddleW - 13, PADDLE_Y + 2.5, 10, PADDLE_H - 5, 4);
      ctx.fill();

      // Center indicator bar
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      drawRoundedRect(ctx, state.paddleX - 14, PADDLE_Y + 4, 28, 2.5, 2);
      ctx.fill();

      if (state.paddleFlash > 0) {
        drawRoundedRect(ctx, px, PADDLE_Y, state.paddleW, PADDLE_H, PADDLE_H / 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${(state.paddleFlash * 0.45).toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();

      // Draw balls & glowing trails
      const slowActive = state.slowTimer > 0;
      for (const ball of state.balls) {
        // Trail
        for (let i = 0; i < ball.trail.length; i++) {
          const pt = ball.trail[i];
          const ratio = (i + 1) / ball.trail.length;
          const r = BALL_R * (0.3 + ratio * 0.62);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = slowActive
            ? `rgba(251, 191, 36, ${(ratio * 0.28).toFixed(3)})`
            : `rgba(56, 189, 248, ${(ratio * 0.34).toFixed(3)})`;
          ctx.fill();
        }

        // Docked aim indicator
        if (ball.docked && !state.finished) {
          ctx.save();
          ctx.setLineDash([4, 6]);
          ctx.strokeStyle = `rgba(125, 211, 252, ${(0.35 + Math.sin(state.elapsed * 5) * 0.15).toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(ball.x, ball.y - BALL_R - 4);
          ctx.lineTo(ball.x, ball.y - 52);
          ctx.stroke();
          ctx.restore();
        }

        // Ball body
        ctx.save();
        ctx.shadowColor = slowActive ? "rgba(251, 191, 36, 0.9)" : "rgba(125, 211, 252, 0.95)";
        ctx.shadowBlur = 14;
        const bGrad = ctx.createRadialGradient(
          ball.x - 2.2,
          ball.y - 2.2,
          1,
          ball.x,
          ball.y,
          BALL_R
        );
        bGrad.addColorStop(0, "#ffffff");
        bGrad.addColorStop(0.55, slowActive ? "#fef08a" : "#e0f2fe");
        bGrad.addColorStop(1, slowActive ? "#f59e0b" : "#38bdf8");
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
        ctx.fillStyle = bGrad;
        ctx.fill();
        ctx.restore();
      }

      // Draw floating score popups
      for (const pop of state.popups) {
        const alpha = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${pop.size}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(2, 6, 23, 0.75)";
        ctx.fillText(pop.text, pop.x + 1, pop.y + 1.2);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // Docked launch prompt
      const hasDocked = state.balls.some((b) => b.docked);
      if (hasDocked && !state.paused && !state.finished) {
        const pulse = 0.72 + Math.sin(state.elapsed * 4.5) * 0.24;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.font = "600 14px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#e0f2fe";
        ctx.fillText("Click or press Space to launch", CANVAS_W / 2, 412);
        if (!state.hasLaunchedOnce) {
          ctx.globalAlpha = 0.6;
          ctx.font = "500 12px ui-sans-serif, system-ui, sans-serif";
          ctx.fillStyle = "#94a3b8";
          ctx.fillText("Move mouse, touch drag, or ← / → / A / D", CANVAS_W / 2, 434);
        }
        ctx.restore();
      }

      // Level transition banner
      if (state.bannerTimer > 0 && !state.finished) {
        const progress = state.bannerTimer / LEVEL_BANNER_DURATION;
        const alpha =
          state.bannerTimer < 0.35
            ? state.bannerTimer / 0.35
            : progress > 0.85
              ? (1 - progress) / 0.15
              : 1;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);

        const barH = 74;
        const barY = CANVAS_H * 0.5 - barH / 2 + 24;
        const barGrad = ctx.createLinearGradient(0, barY, CANVAS_W, barY);
        barGrad.addColorStop(0, "rgba(7, 16, 31, 0)");
        barGrad.addColorStop(0.25, "rgba(7, 16, 31, 0.82)");
        barGrad.addColorStop(0.75, "rgba(7, 16, 31, 0.82)");
        barGrad.addColorStop(1, "rgba(7, 16, 31, 0)");
        ctx.fillStyle = barGrad;
        ctx.fillRect(0, barY, CANVAS_W, barH);

        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(160, barY + 0.5);
        ctx.lineTo(CANVAS_W - 160, barY + 0.5);
        ctx.moveTo(160, barY + barH - 0.5);
        ctx.lineTo(CANVAS_W - 160, barY + barH - 0.5);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "800 28px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "#f0f9ff";
        ctx.fillText(state.bannerTitle, CANVAS_W / 2, barY + 28);

        ctx.font = "500 13px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "#7dd3fc";
        ctx.fillText(state.bannerSubtitle.toUpperCase(), CANVAS_W / 2, barY + 52);
        ctx.restore();
      }

      // Inner cabinet border
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, CANVAS_W - 1, CANVAS_H - 1);

      ctx.restore();
    };

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const state = simRef.current;
      stepSimulation(state, dt);
      render(state);
      syncHud(state);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", configureCanvasSize);
    };
  }, [syncHud, triggerSound]);

  // Pointer controls (mouse move/click & touch drag/tap)
  const updatePaddleFromClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const state = simRef.current;
    if (state.paused || state.finished) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const logicalX = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const halfW = state.paddleW / 2;
    state.paddleX = clamp(logicalX, halfW + 8, CANVAS_W - halfW - 8);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      updatePaddleFromClientX(e.clientX);
      pointerDragRef.current = { active: true, startX: e.clientX, moved: false };
      if (e.pointerType !== "mouse") {
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        launchDockedBalls();
      }
    },
    [launchDockedBalls, updatePaddleFromClientX]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType !== "mouse" && !pointerDragRef.current.active) return;
      updatePaddleFromClientX(e.clientX);
      if (pointerDragRef.current.active && Math.abs(e.clientX - pointerDragRef.current.startX) > 12) {
        pointerDragRef.current.moved = true;
      }
    },
    [updatePaddleFromClientX]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType !== "mouse" && pointerDragRef.current.active && !pointerDragRef.current.moved) {
        launchDockedBalls();
      }
      pointerDragRef.current.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    },
    [launchDockedBalls]
  );

  const handlePointerCancel = useCallback(() => {
    pointerDragRef.current.active = false;
  }, []);

  const heartSlots = Math.max(START_LIVES, hud.lives);

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      <div
        className="flex flex-col gap-2"
        style={{
          width: "min(100%, 720px, calc((100dvh - 168px) * 720 / 520))",
        }}
      >
        {/* HUD Bar */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl border border-sky-400/20 bg-slate-950/75 px-3 py-2 backdrop-blur-md shadow-lg">
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] font-semibold tracking-wider text-sky-300/75 uppercase">
                Score
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm sm:text-base font-bold tabular-nums text-white">
                  {hud.score.toLocaleString()}
                </span>
                {hud.combo >= 3 && (
                  <span className="text-[10px] font-bold text-amber-300 tabular-nums">
                    ×{Math.min(1 + (hud.combo - 1) * 0.25, 4).toFixed(1)}
                  </span>
                )}
              </div>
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
              <span className="text-sm sm:text-base font-bold tabular-nums text-sky-100">
                {hud.level}/{LEVELS.length}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Active power-up timers */}
            {(hud.wideSec > 0 || hud.slowSec > 0) && (
              <div className="flex items-center gap-1.5">
                {hud.wideSec > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300/40 bg-cyan-500/20 px-2 py-0.5 text-[11px] font-bold tabular-nums text-cyan-200">
                    W {hud.wideSec}s
                  </span>
                )}
                {hud.slowSec > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-200">
                    S {hud.slowSec}s
                  </span>
                )}
              </div>
            )}

            {/* Lives */}
            <div className="flex items-center gap-1" aria-label={`Lives: ${hud.lives}`}>
              {Array.from({ length: heartSlots }).map((_, idx) => {
                const filled = idx < hud.lives;
                return (
                  <Heart
                    key={idx}
                    className={
                      filled
                        ? "w-4 h-4 fill-rose-500 text-rose-400 drop-shadow-[0_0_4px_rgba(244,63,94,0.65)]"
                        : "w-4 h-4 text-slate-600/70"
                    }
                  />
                );
              })}
            </div>

            {/* Pause button */}
            <button
              type="button"
              onClick={togglePause}
              disabled={hud.finished}
              title={hud.paused ? "Resume (P)" : "Pause (P)"}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-sky-100 transition hover:border-sky-300/50 hover:bg-slate-800/90 disabled:opacity-40 cursor-pointer"
            >
              {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{hud.paused ? "Resume" : "Pause"}</span>
              <kbd className="hidden md:inline rounded bg-slate-800 px-1 text-[10px] text-slate-400">
                P
              </kbd>
            </button>
          </div>
        </div>

        {/* Canvas Stage */}
        <div className="relative w-full aspect-[720/520] overflow-hidden rounded-xl border border-sky-400/30 bg-[#050b16] shadow-[0_18px_50px_rgba(2,6,23,0.75)]">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            className="block h-full w-full touch-none cursor-crosshair"
            aria-label="Prism Breakout game board"
          />

          {hud.paused && !hud.finished && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/65 backdrop-blur-sm">
              <h2 className="text-2xl font-extrabold tracking-widest text-white uppercase">
                Paused
              </h2>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 rounded-lg border border-sky-300/50 bg-sky-500/25 px-5 py-2 text-sm font-bold text-sky-50 shadow-lg transition hover:bg-sky-500/35 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume (P)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
