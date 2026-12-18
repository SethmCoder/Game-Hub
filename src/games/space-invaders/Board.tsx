"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Heart,
  Pause,
  Play,
  RotateCcw,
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

const LOGICAL_W = 720;
const LOGICAL_H = 560;

const ALIEN_ROWS = 5;
const ALIEN_COLS = 11;
const ALIEN_TOTAL = ALIEN_ROWS * ALIEN_COLS;
const ALIEN_COL_STEP = 48;
const ALIEN_ROW_STEP = 38;
const ALIEN_PIXEL = 3;
const ALIEN_CELL_H = 8 * ALIEN_PIXEL; // 24
const MARCH_STEP_X = 12;
const MARCH_DROP_Y = 16;
const MARGIN_X = 28;

const CANNON_Y = 498;
const CANNON_W = 13 * 3; // 39
const CANNON_H = 8 * 3; // 24
const CANNON_SPEED = 360;
const GROUND_Y = 532;

const MAX_PLAYER_SHOTS = 2;
const PLAYER_SHOT_SPEED = 560;
const PLAYER_FIRE_COOLDOWN = 0.22;

const ALIEN_BOLT_SPEED = 245;
const START_LIVES = 3;
const RESPAWN_DELAY = 1.05;
const INVULN_DURATION = 2.0;

const BUNKER_COLS = 22;
const BUNKER_ROWS = 15;
const BUNKER_PIXEL = 3;
const BUNKER_W = BUNKER_COLS * BUNKER_PIXEL; // 66
const BUNKER_H = BUNKER_ROWS * BUNKER_PIXEL; // 45
const BUNKER_Y = 428;
const BUNKER_CENTERS = [126, 282, 438, 594] as const;

const UFO_Y = 46;
const UFO_W = 16 * 3; // 48
const UFO_H = 7 * 3; // 21
const UFO_POINTS_TABLE = [50, 100, 150, 200, 300] as const;

type AlienKind = "squid" | "crab" | "octopus";

interface SpriteSpec {
  frames: readonly [readonly string[], readonly string[]];
  width: number;
  points: number;
  color: string;
  glow: string;
}

const ALIEN_SPRITES: Record<AlienKind, SpriteSpec> = {
  squid: {
    width: 8 * ALIEN_PIXEL,
    points: 30,
    color: "#e879f9",
    glow: "rgba(232, 121, 249, 0.7)",
    frames: [
      [
        "...##...",
        "..####..",
        ".######.",
        "##.##.##",
        "########",
        "..#..#..",
        ".#.##.#.",
        "#.#..#.#",
      ],
      [
        "...##...",
        "..####..",
        ".######.",
        "##.##.##",
        "########",
        ".#.##.#.",
        "#......#",
        ".#....#.",
      ],
    ],
  },
  crab: {
    width: 11 * ALIEN_PIXEL,
    points: 20,
    color: "#22d3ee",
    glow: "rgba(34, 211, 238, 0.68)",
    frames: [
      [
        "..#.....#..",
        "...#...#...",
        "..#######..",
        ".##.###.##.",
        "###########",
        "#.#######.#",
        "#.#.....#.#",
        "...##.##...",
      ],
      [
        "..#.....#..",
        "#..#...#..#",
        "#.#######.#",
        "###.###.###",
        "###########",
        ".#########.",
        "..#.....#..",
        ".#.......#.",
      ],
    ],
  },
  octopus: {
    width: 12 * ALIEN_PIXEL,
    points: 10,
    color: "#34d399",
    glow: "rgba(52, 211, 153, 0.65)",
    frames: [
      [
        "....####....",
        ".##########.",
        "############",
        "###..##..###",
        "############",
        "...##..##...",
        "..##.##.##..",
        "##........##",
      ],
      [
        "....####....",
        ".##########.",
        "############",
        "###..##..###",
        "############",
        "..###..###..",
        ".##..##..##.",
        "..##....##..",
      ],
    ],
  },
};

const UFO_SPRITE: readonly string[] = [
  ".....######.....",
  "...##########...",
  "..############..",
  ".##.##.##.##.##.",
  "################",
  "..###..##..###..",
  "...#........#...",
];

const CANNON_SPRITE: readonly string[] = [
  "......#......",
  ".....###.....",
  ".....###.....",
  ".###########.",
  "#############",
  "#############",
  "#############",
  "#############",
];

const BUNKER_TEMPLATE: Uint8Array = (() => {
  const mask = new Uint8Array(BUNKER_COLS * BUNKER_ROWS);
  for (let r = 0; r < BUNKER_ROWS; r++) {
    for (let c = 0; c < BUNKER_COLS; c++) {
      // Beveled top corners
      const topLeftCut = r + c < 4;
      const topRightCut = r + (BUNKER_COLS - 1 - c) < 4;
      // Bottom arch opening
      const inArch =
        r >= BUNKER_ROWS - 5 &&
        c >= 6 &&
        c <= BUNKER_COLS - 7 &&
        !(r === BUNKER_ROWS - 5 && (c === 6 || c === BUNKER_COLS - 7));
      mask[r * BUNKER_COLS + c] = topLeftCut || topRightCut || inArch ? 0 : 1;
    }
  }
  return mask;
})();

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  phase: number;
}

const STARS: readonly Star[] = (() => {
  const list: Star[] = [];
  let seed = 48271;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 95; i++) {
    list.push({
      x: rand() * LOGICAL_W,
      y: rand() * (GROUND_Y - 12),
      r: rand() < 0.16 ? 1.5 : 0.8 + rand() * 0.6,
      alpha: 0.2 + rand() * 0.55,
      phase: rand() * Math.PI * 2,
    });
  }
  return list;
})();

interface Alien {
  row: number;
  col: number;
  kind: AlienKind;
  cx: number;
  cy: number;
  alive: boolean;
}

interface Bunker {
  x: number;
  y: number;
  cells: Uint8Array;
}

interface PlayerShot {
  x: number;
  y: number;
}

interface AlienBolt {
  x: number;
  y: number;
  vy: number;
  style: "zigzag" | "cross";
}

interface Ufo {
  x: number;
  y: number;
  vx: number;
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
  playerX: number;
  playerAlive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  fireCooldown: number;
  aliens: Alien[];
  alienDir: 1 | -1;
  alienFrame: 0 | 1;
  marchTimer: number;
  alienFireTimer: number;
  bunkers: Bunker[];
  playerShots: PlayerShot[];
  alienBolts: AlienBolt[];
  ufo: Ufo | null;
  ufoSpawnTimer: number;
  particles: Particle[];
  popups: FloatingText[];
  score: number;
  best: number;
  lives: number;
  wave: number;
  waveBannerTimer: number;
  bannerText: string;
  shakeTimer: number;
  paused: boolean;
  gameOver: boolean;
  gameOverReason: string;
  elapsed: number;
}

interface InputState {
  left: boolean;
  right: boolean;
  fire: boolean;
}

interface HudSnapshot {
  score: number;
  best: number;
  wave: number;
  lives: number;
  paused: boolean;
  gameOver: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rowToKind(row: number): AlienKind {
  if (row === 0) return "squid";
  if (row <= 2) return "crab";
  return "octopus";
}

function createFormation(wave: number): Alien[] {
  const formationSpan = (ALIEN_COLS - 1) * ALIEN_COL_STEP;
  const startCx = (LOGICAL_W - formationSpan) / 2;
  const startCy = Math.min(182, 88 + (wave - 1) * 14);
  const aliens: Alien[] = [];
  for (let r = 0; r < ALIEN_ROWS; r++) {
    const kind = rowToKind(r);
    for (let c = 0; c < ALIEN_COLS; c++) {
      aliens.push({
        row: r,
        col: c,
        kind,
        cx: startCx + c * ALIEN_COL_STEP,
        cy: startCy + r * ALIEN_ROW_STEP,
        alive: true,
      });
    }
  }
  return aliens;
}

function createBunkers(): Bunker[] {
  return BUNKER_CENTERS.map((center) => ({
    x: center - BUNKER_W / 2,
    y: BUNKER_Y,
    cells: new Uint8Array(BUNKER_TEMPLATE),
  }));
}

function partiallyRepairBunkers(bunkers: Bunker[]): void {
  for (const b of bunkers) {
    for (let i = 0; i < b.cells.length; i++) {
      if (BUNKER_TEMPLATE[i] === 1 && b.cells[i] === 0 && Math.random() < 0.45) {
        b.cells[i] = 1;
      }
    }
  }
}

function carveCrater(bunker: Bunker, hitX: number, hitY: number, radiusCells: number): void {
  const gc = Math.floor((hitX - bunker.x) / BUNKER_PIXEL);
  const gr = Math.floor((hitY - bunker.y) / BUNKER_PIXEL);
  const ceilR = Math.ceil(radiusCells) + 1;
  for (let dr = -ceilR; dr <= ceilR; dr++) {
    const nr = gr + dr;
    if (nr < 0 || nr >= BUNKER_ROWS) continue;
    for (let dc = -ceilR; dc <= ceilR; dc++) {
      const nc = gc + dc;
      if (nc < 0 || nc >= BUNKER_COLS) continue;
      const dist = Math.hypot(dc, dr);
      if (dist <= radiusCells - 0.35 || (dist <= radiusCells + 0.55 && Math.random() < 0.6)) {
        bunker.cells[nr * BUNKER_COLS + nc] = 0;
      }
    }
  }
}

function hitTestBunkers(bunkers: Bunker[], x: number, y: number, radiusCells: number): boolean {
  for (const b of bunkers) {
    if (x < b.x || x >= b.x + BUNKER_W || y < b.y || y >= b.y + BUNKER_H) continue;
    const c = Math.floor((x - b.x) / BUNKER_PIXEL);
    const r = Math.floor((y - b.y) / BUNKER_PIXEL);
    if (b.cells[r * BUNKER_COLS + c] === 1) {
      carveCrater(b, x, y, radiusCells);
      return true;
    }
  }
  return false;
}

function erodeBunkersByAlien(bunkers: Bunker[], alien: Alien): void {
  const halfW = ALIEN_SPRITES[alien.kind].width / 2;
  const halfH = ALIEN_CELL_H / 2;
  const left = alien.cx - halfW;
  const right = alien.cx + halfW;
  const top = alien.cy - halfH;
  const bottom = alien.cy + halfH;
  if (bottom < BUNKER_Y) return;

  for (const b of bunkers) {
    if (right < b.x || left > b.x + BUNKER_W || top > b.y + BUNKER_H) continue;
    const c0 = clamp(Math.floor((left - b.x) / BUNKER_PIXEL), 0, BUNKER_COLS - 1);
    const c1 = clamp(Math.floor((right - b.x) / BUNKER_PIXEL), 0, BUNKER_COLS - 1);
    const r0 = clamp(Math.floor((top - b.y) / BUNKER_PIXEL), 0, BUNKER_ROWS - 1);
    const r1 = clamp(Math.floor((bottom - b.y) / BUNKER_PIXEL), 0, BUNKER_ROWS - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        b.cells[r * BUNKER_COLS + c] = 0;
      }
    }
  }
}

function getMarchInterval(aliveCount: number, wave: number): number {
  const ratio = aliveCount / ALIEN_TOTAL;
  const waveScale = Math.max(0.55, 1 - (wave - 1) * 0.08);
  return Math.max(0.065, (0.075 + Math.pow(ratio, 0.72) * 0.6) * waveScale);
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  rows: readonly string[],
  cx: number,
  cy: number,
  pixelSize: number,
  color: string,
  glow?: string
): void {
  const h = rows.length * pixelSize;
  const w = (rows[0]?.length ?? 0) * pixelSize;
  const startX = Math.round(cx - w / 2);
  const startY = Math.round(cy - h / 2);

  ctx.save();
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 9;
  }
  ctx.fillStyle = color;
  for (let r = 0; r < rows.length; r++) {
    const line = rows[r];
    for (let c = 0; c < line.length; c++) {
      if (line[c] === "#") {
        ctx.fillRect(startX + c * pixelSize, startY + r * pixelSize, pixelSize - 0.15, pixelSize - 0.15);
      }
    }
  }
  ctx.restore();
}

function createInitialSim(best: number): SimState {
  return {
    playerX: LOGICAL_W / 2,
    playerAlive: true,
    respawnTimer: 0,
    invulnTimer: 0.8,
    fireCooldown: 0,
    aliens: createFormation(1),
    alienDir: 1,
    alienFrame: 0,
    marchTimer: 0.65,
    alienFireTimer: 1.0,
    bunkers: createBunkers(),
    playerShots: [],
    alienBolts: [],
    ufo: null,
    ufoSpawnTimer: 16 + Math.random() * 8,
    particles: [],
    popups: [],
    score: 0,
    best,
    lives: START_LIVES,
    wave: 1,
    waveBannerTimer: 1.4,
    bannerText: "WAVE 1",
    shakeTimer: 0,
    paused: false,
    gameOver: false,
    gameOverReason: "",
    elapsed: 0,
  };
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
  const simRef = useRef<SimState>(createInitialSim(0));
  const inputRef = useRef<InputState>({ left: false, right: false, fire: false });
  const dragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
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
    wave: 1,
    lives: START_LIVES,
    paused: false,
    gameOver: false,
  });

  const syncHud = useCallback((state: SimState) => {
    const next: HudSnapshot = {
      score: state.score,
      best: Math.max(state.best, state.score),
      wave: state.wave,
      lives: state.lives,
      paused: state.paused,
      gameOver: state.gameOver,
    };
    setHud((prev) => {
      if (
        prev.score === next.score &&
        prev.best === next.best &&
        prev.wave === next.wave &&
        prev.lives === next.lives &&
        prev.paused === next.paused &&
        prev.gameOver === next.gameOver
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const triggerSound = useCallback((effect: SoundEffect, minGapMs = 30) => {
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
    inputRef.current.fire = false;
    dragRef.current.active = false;
  }, []);

  const tryFirePlayerShot = useCallback(() => {
    const state = simRef.current;
    if (
      state.paused ||
      state.gameOver ||
      !state.playerAlive ||
      state.fireCooldown > 0 ||
      state.playerShots.length >= MAX_PLAYER_SHOTS
    ) {
      return;
    }
    state.fireCooldown = PLAYER_FIRE_COOLDOWN;
    state.playerShots.push({
      x: state.playerX,
      y: CANNON_Y - CANNON_H / 2 - 4,
    });
    triggerSound("card", 35);
  }, [triggerSound]);

  const togglePause = useCallback(() => {
    const state = simRef.current;
    if (state.gameOver) return;
    state.paused = !state.paused;
    if (state.paused) clearHeldInputs();
    syncHud(state);
  }, [clearHeldInputs, syncHud]);

  const handleRestart = useCallback(() => {
    const saved = Math.max(getArcadeHighScore("space-invaders"), simRef.current.best);
    clearHeldInputs();
    if (viewPhaseRef.current === "playing") {
      finishedDispatchedRef.current = false;
    }
    simRef.current = createInitialSim(saved);
    syncHud(simRef.current);
  }, [clearHeldInputs, syncHud]);

  // Hydrate persisted best score on mount
  useEffect(() => {
    const saved = getArcadeHighScore("space-invaders");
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
      const saved = getArcadeHighScore("space-invaders");
      clearHeldInputs();
      finishedDispatchedRef.current = false;
      simRef.current = createInitialSim(saved);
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
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === " "
      ) {
        e.preventDefault();
      }

      const key = e.key.toLowerCase();
      if (key === "p") {
        if (!e.repeat) togglePause();
        return;
      }

      if (e.key === "ArrowLeft" || key === "a") inputRef.current.left = true;
      else if (e.key === "ArrowRight" || key === "d") inputRef.current.right = true;
      else if (e.key === " " || e.key === "ArrowUp" || key === "w") {
        inputRef.current.fire = true;
        if (!e.repeat) tryFirePlayerShot();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === "ArrowLeft" || key === "a") inputRef.current.left = false;
      else if (e.key === "ArrowRight" || key === "d") inputRef.current.right = false;
      else if (e.key === " " || e.key === "ArrowUp" || key === "w") inputRef.current.fire = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearHeldInputs);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearHeldInputs);
    };
  }, [clearHeldInputs, togglePause, tryFirePlayerShot]);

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

    const spawnBurst = (
      state: SimState,
      x: number,
      y: number,
      color: string,
      count: number,
      speedMax = 180
    ) => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 30 + Math.random() * speedMax;
        const maxLife = 0.22 + Math.random() * 0.3;
        state.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2 + Math.random() * 2.5,
          color,
          life: maxLife,
          maxLife,
        });
      }
    };

    const triggerGameOver = (state: SimState, reason: string) => {
      if (state.gameOver) return;
      state.gameOver = true;
      state.paused = false;
      state.gameOverReason = reason;
      clearHeldInputs();

      const finalScore = Math.round(state.score);
      saveArcadeHighScore("space-invaders", finalScore);
      if (finalScore > state.best) state.best = finalScore;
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
          summary: `${reason} • Wave ${state.wave} • ${finalScore.toLocaleString()} pts`,
        });
      }
    };

    const hitPlayer = (state: SimState) => {
      if (!state.playerAlive || state.invulnTimer > 0) return;
      state.playerAlive = false;
      state.respawnTimer = RESPAWN_DELAY;
      state.lives -= 1;
      state.shakeTimer = 0.26;
      spawnBurst(state, state.playerX, CANNON_Y, "#4ade80", 24, 220);
      spawnBurst(state, state.playerX, CANNON_Y, "#fef08a", 12, 160);
      triggerSound("capture", 50);

      if (state.lives <= 0) {
        triggerGameOver(state, "Cannon destroyed");
      } else {
        syncHud(state);
      }
    };

    const step = (state: SimState, dt: number) => {
      if (state.paused) return;
      state.elapsed += dt;
      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      if (state.waveBannerTimer > 0) state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);

      // Update particles & popups
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 120 * dt;
      }

      for (let i = state.popups.length - 1; i >= 0; i--) {
        const pop = state.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          state.popups.splice(i, 1);
          continue;
        }
        pop.y -= 28 * dt;
      }

      if (state.gameOver) return;

      // Player movement & firing
      const inp = inputRef.current;
      if (state.fireCooldown > 0) state.fireCooldown = Math.max(0, state.fireCooldown - dt);

      if (state.playerAlive) {
        if (state.invulnTimer > 0) state.invulnTimer = Math.max(0, state.invulnTimer - dt);
        const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        if (dir !== 0) {
          state.playerX = clamp(
            state.playerX + dir * CANNON_SPEED * dt,
            MARGIN_X + CANNON_W / 2,
            LOGICAL_W - MARGIN_X - CANNON_W / 2
          );
        }
        if (inp.fire) {
          tryFirePlayerShot();
        }
      } else if (state.lives > 0) {
        state.respawnTimer -= dt;
        if (state.respawnTimer <= 0) {
          state.playerAlive = true;
          state.playerX = LOGICAL_W / 2;
          state.invulnTimer = INVULN_DURATION;
          state.alienBolts = state.alienBolts.filter((b) => b.y < CANNON_Y - 120);
        }
      }

      // Mystery UFO spawn & movement
      if (!state.ufo) {
        state.ufoSpawnTimer -= dt;
        if (state.ufoSpawnTimer <= 0) {
          const fromLeft = Math.random() < 0.5;
          const speed = 132 + Math.min(48, (state.wave - 1) * 6);
          state.ufo = {
            x: fromLeft ? -UFO_W / 2 : LOGICAL_W + UFO_W / 2,
            y: UFO_Y,
            vx: fromLeft ? speed : -speed,
          };
          state.ufoSpawnTimer = 17 + Math.random() * 10;
        }
      } else {
        state.ufo.x += state.ufo.vx * dt;
        if (state.ufo.x < -UFO_W || state.ufo.x > LOGICAL_W + UFO_W) {
          state.ufo = null;
        }
      }

      // Update player shots
      for (let i = state.playerShots.length - 1; i >= 0; i--) {
        const s = state.playerShots[i];
        s.y -= PLAYER_SHOT_SPEED * dt;
        if (s.y < -12) {
          state.playerShots.splice(i, 1);
          continue;
        }

        // Player shot vs bunkers
        if (hitTestBunkers(state.bunkers, s.x, s.y, 2.7)) {
          spawnBurst(state, s.x, s.y, "#4ade80", 5, 90);
          state.playerShots.splice(i, 1);
          continue;
        }

        // Player shot vs alien bolts
        let intercepted = false;
        for (let k = state.alienBolts.length - 1; k >= 0; k--) {
          const b = state.alienBolts[k];
          if (Math.abs(s.x - b.x) <= 6 && Math.abs(s.y - b.y) <= 10) {
            spawnBurst(state, s.x, s.y, "#fde047", 7, 110);
            state.alienBolts.splice(k, 1);
            intercepted = true;
            break;
          }
        }
        if (intercepted) {
          state.playerShots.splice(i, 1);
          continue;
        }

        // Player shot vs UFO
        if (
          state.ufo &&
          Math.abs(s.x - state.ufo.x) <= UFO_W / 2 + 2 &&
          Math.abs(s.y - state.ufo.y) <= UFO_H / 2 + 4
        ) {
          const bonus =
            UFO_POINTS_TABLE[Math.floor(Math.random() * UFO_POINTS_TABLE.length)] ?? 150;
          state.score += bonus;
          if (state.score > state.best) state.best = state.score;
          spawnBurst(state, state.ufo.x, state.ufo.y, "#fb7185", 22, 220);
          spawnBurst(state, state.ufo.x, state.ufo.y, "#fde047", 12, 160);
          state.popups.push({
            x: clamp(state.ufo.x, 48, LOGICAL_W - 48),
            y: state.ufo.y,
            text: `UFO +${bonus}!`,
            color: "#fde047",
            life: 1.05,
            maxLife: 1.05,
            size: 16,
          });
          state.ufo = null;
          state.playerShots.splice(i, 1);
          triggerSound("win", 60);
          syncHud(state);
          continue;
        }

        // Player shot vs aliens
        let hitAlien = false;
        for (const a of state.aliens) {
          if (!a.alive) continue;
          const spec = ALIEN_SPRITES[a.kind];
          if (
            Math.abs(s.x - a.cx) <= spec.width / 2 + 2 &&
            Math.abs(s.y - a.cy) <= ALIEN_CELL_H / 2 + 3
          ) {
            a.alive = false;
            state.score += spec.points;
            if (state.score > state.best) state.best = state.score;
            spawnBurst(state, a.cx, a.cy, spec.color, 13, 175);
            state.popups.push({
              x: a.cx,
              y: a.cy - 6,
              text: `+${spec.points}`,
              color: spec.color,
              life: 0.55,
              maxLife: 0.55,
              size: 11,
            });
            triggerSound("tile", 26);
            hitAlien = true;
            syncHud(state);
            break;
          }
        }
        if (hitAlien) {
          state.playerShots.splice(i, 1);
        }
      }

      // Check wave clear
      const aliveAliens = state.aliens.filter((a) => a.alive);
      if (aliveAliens.length === 0) {
        const waveBonus = 150 * state.wave;
        state.score += waveBonus;
        if (state.score > state.best) state.best = state.score;
        state.wave += 1;
        state.aliens = createFormation(state.wave);
        state.alienDir = 1;
        state.alienFrame = 0;
        state.marchTimer = getMarchInterval(ALIEN_TOTAL, state.wave) + 0.35;
        state.playerShots = [];
        state.alienBolts = [];
        partiallyRepairBunkers(state.bunkers);
        state.bannerText = `WAVE ${state.wave}`;
        state.waveBannerTimer = 1.6;
        state.popups.push({
          x: LOGICAL_W / 2,
          y: LOGICAL_H * 0.42,
          text: `WAVE CLEAR +${waveBonus}`,
          color: "#fde047",
          life: 1.2,
          maxLife: 1.2,
          size: 17,
        });
        triggerSound("win", 80);
        syncHud(state);
        return;
      }

      // Alien marching
      state.marchTimer -= dt;
      if (state.marchTimer <= 0) {
        state.marchTimer = getMarchInterval(aliveAliens.length, state.wave);
        state.alienFrame = state.alienFrame === 0 ? 1 : 0;

        let minLeft = Infinity;
        let maxRight = -Infinity;
        for (const a of aliveAliens) {
          const halfW = ALIEN_SPRITES[a.kind].width / 2;
          minLeft = Math.min(minLeft, a.cx - halfW);
          maxRight = Math.max(maxRight, a.cx + halfW);
        }

        const hitEdge =
          (state.alienDir === 1 && maxRight + MARCH_STEP_X >= LOGICAL_W - MARGIN_X) ||
          (state.alienDir === -1 && minLeft - MARCH_STEP_X <= MARGIN_X);

        let breached = false;
        if (hitEdge) {
          state.alienDir = state.alienDir === 1 ? -1 : 1;
          for (const a of aliveAliens) {
            a.cy += MARCH_DROP_Y;
            erodeBunkersByAlien(state.bunkers, a);
            if (a.cy + ALIEN_CELL_H / 2 >= CANNON_Y - CANNON_H / 2 + 2) {
              breached = true;
            }
          }
        } else {
          for (const a of aliveAliens) {
            a.cx += state.alienDir * MARCH_STEP_X;
            erodeBunkersByAlien(state.bunkers, a);
          }
        }

        triggerSound("tick", 75);

        if (breached) {
          triggerSound("capture", 50);
          triggerGameOver(state, "Invaders breached the line");
          return;
        }
      }

      // Alien firing (bottom-most alive alien per column)
      state.alienFireTimer -= dt;
      const maxAlienBolts = Math.min(5, 2 + Math.floor((state.wave + 1) / 2));
      if (state.alienFireTimer <= 0 && state.alienBolts.length < maxAlienBolts) {
        const baseDelay = Math.max(0.38, 1.08 - (state.wave - 1) * 0.08);
        const speedBoost = 0.65 + (aliveAliens.length / ALIEN_TOTAL) * 0.35;
        state.alienFireTimer = baseDelay * speedBoost * (0.75 + Math.random() * 0.55);

        const bottomByCol = new Map<number, Alien>();
        for (const a of aliveAliens) {
          const existing = bottomByCol.get(a.col);
          if (!existing || a.row > existing.row) bottomByCol.set(a.col, a);
        }
        const shooters = Array.from(bottomByCol.values());
        if (shooters.length > 0) {
          let chosen: Alien;
          const aimChance = Math.min(0.45, 0.14 + (state.wave - 1) * 0.05);
          if (Math.random() < aimChance) {
            shooters.sort((a, b) => Math.abs(a.cx - state.playerX) - Math.abs(b.cx - state.playerX));
            chosen = shooters[0];
          } else {
            chosen = shooters[Math.floor(Math.random() * shooters.length)] ?? shooters[0];
          }
          state.alienBolts.push({
            x: chosen.cx,
            y: chosen.cy + ALIEN_CELL_H / 2 + 4,
            vy: ALIEN_BOLT_SPEED + Math.min(95, (state.wave - 1) * 14),
            style: Math.random() < 0.5 ? "zigzag" : "cross",
          });
        }
      }

      // Update alien bolts
      for (let i = state.alienBolts.length - 1; i >= 0; i--) {
        const b = state.alienBolts[i];
        b.y += b.vy * dt;
        if (b.y >= GROUND_Y) {
          spawnBurst(state, b.x, GROUND_Y - 2, "#fb7185", 4, 70);
          state.alienBolts.splice(i, 1);
          continue;
        }

        if (hitTestBunkers(state.bunkers, b.x, b.y, 3.2)) {
          spawnBurst(state, b.x, b.y, "#4ade80", 6, 95);
          state.alienBolts.splice(i, 1);
          continue;
        }

        if (
          state.playerAlive &&
          state.invulnTimer <= 0 &&
          Math.abs(b.x - state.playerX) <= CANNON_W / 2 - 2 &&
          Math.abs(b.y - CANNON_Y) <= CANNON_H / 2 + 2
        ) {
          state.alienBolts.splice(i, 1);
          hitPlayer(state);
        }
      }
    };

    const render = (state: SimState) => {
      ctx.setTransform(scaleRef.current.x, 0, 0, scaleRef.current.y, 0, 0);

      // Deep CRT space backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bg.addColorStop(0, "#050714");
      bg.addColorStop(0.6, "#060b1a");
      bg.addColorStop(1, "#03050c");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle starfield
      for (const s of STARS) {
        const tw = s.alpha * (0.65 + 0.35 * Math.sin(state.elapsed * 2 + s.phase));
        ctx.globalAlpha = tw;
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
      ctx.globalAlpha = 1;

      ctx.save();
      if (state.shakeTimer > 0) {
        const mag = Math.min(6, state.shakeTimer * 24);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Ground neon baseline
      ctx.save();
      ctx.shadowColor = "rgba(52, 211, 153, 0.7)";
      ctx.shadowBlur = 8;
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X - 8, GROUND_Y);
      ctx.lineTo(LOGICAL_W - MARGIN_X + 8, GROUND_Y);
      ctx.stroke();
      ctx.restore();

      // Destructible pixel-block bunker shields
      ctx.fillStyle = "#22c55e";
      for (const b of state.bunkers) {
        for (let r = 0; r < BUNKER_ROWS; r++) {
          for (let c = 0; c < BUNKER_COLS; c++) {
            if (b.cells[r * BUNKER_COLS + c] === 1) {
              ctx.fillRect(
                b.x + c * BUNKER_PIXEL,
                b.y + r * BUNKER_PIXEL,
                BUNKER_PIXEL - 0.1,
                BUNKER_PIXEL - 0.1
              );
            }
          }
        }
      }

      // Mystery UFO
      if (state.ufo) {
        drawSprite(ctx, UFO_SPRITE, state.ufo.x, state.ufo.y, 3, "#fb7185", "rgba(251, 113, 133, 0.85)");
      }

      // Alien formation
      for (const a of state.aliens) {
        if (!a.alive) continue;
        const spec = ALIEN_SPRITES[a.kind];
        drawSprite(ctx, spec.frames[state.alienFrame], a.cx, a.cy, ALIEN_PIXEL, spec.color, spec.glow);
      }

      // Player cannon
      if (state.playerAlive) {
        const blinkHide = state.invulnTimer > 0 && Math.floor(state.elapsed * 16) % 2 === 0;
        if (!blinkHide) {
          drawSprite(
            ctx,
            CANNON_SPRITE,
            state.playerX,
            CANNON_Y,
            3,
            "#4ade80",
            "rgba(74, 222, 128, 0.85)"
          );
        }
      }

      // Player laser shots
      ctx.save();
      ctx.shadowColor = "rgba(186, 230, 253, 0.95)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#f0f9ff";
      for (const s of state.playerShots) {
        ctx.fillRect(s.x - 1.5, s.y - 8, 3, 14);
      }
      ctx.restore();

      // Alien bolts (animated zig-zag & cross plasma)
      const flip = Math.floor(state.elapsed * 14) % 2 === 0 ? 1 : -1;
      for (const b of state.alienBolts) {
        ctx.save();
        ctx.strokeStyle = b.style === "zigzag" ? "#fde047" : "#fb7185";
        ctx.shadowColor = b.style === "zigzag" ? "rgba(250, 204, 21, 0.85)" : "rgba(251, 113, 133, 0.85)";
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        if (b.style === "zigzag") {
          ctx.moveTo(b.x, b.y - 7);
          ctx.lineTo(b.x + 3 * flip, b.y - 2);
          ctx.lineTo(b.x - 3 * flip, b.y + 3);
          ctx.lineTo(b.x, b.y + 7);
        } else {
          ctx.moveTo(b.x, b.y - 7);
          ctx.lineTo(b.x, b.y + 7);
          ctx.moveTo(b.x - 4, b.y + flip * 2);
          ctx.lineTo(b.x + 4, b.y + flip * 2);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Particles
      for (const p of state.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        ctx.restore();
      }

      // Floating popups
      for (const pop of state.popups) {
        const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${pop.size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore();

      // Wave banner
      if (state.waveBannerTimer > 0 && !state.gameOver) {
        const alpha = Math.min(1, state.waveBannerTimer / 0.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 28px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = "#e0f2fe";
        ctx.shadowColor = "rgba(34, 211, 238, 0.75)";
        ctx.shadowBlur = 14;
        ctx.fillText(state.bannerText, LOGICAL_W / 2, LOGICAL_H * 0.5);
        ctx.restore();
      }

      // Subtle CRT scanlines
      ctx.fillStyle = "rgba(0, 0, 0, 0.09)";
      for (let y = 0; y < LOGICAL_H; y += 3) {
        ctx.fillRect(0, y, LOGICAL_W, 1);
      }

      // Outer neon frame
      ctx.strokeStyle = "rgba(52, 211, 153, 0.25)";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, LOGICAL_W - 1, LOGICAL_H - 1);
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
  }, [clearHeldInputs, syncHud, triggerSound, tryFirePlayerShot]);

  // Pointer drag on canvas to steer cannon + tap/click to fire
  const movePlayerToClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const state = simRef.current;
    if (state.paused || state.gameOver || !state.playerAlive) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const logicalX = ((clientX - rect.left) / rect.width) * LOGICAL_W;
    state.playerX = clamp(
      logicalX,
      MARGIN_X + CANNON_W / 2,
      LOGICAL_W - MARGIN_X - CANNON_W / 2
    );
  }, []);

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { active: true, startX: e.clientX, moved: false };
      movePlayerToClientX(e.clientX);
      if (e.pointerType === "mouse") {
        tryFirePlayerShot();
      }
    },
    [movePlayerToClientX, tryFirePlayerShot]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!dragRef.current.active) return;
      movePlayerToClientX(e.clientX);
      if (Math.abs(e.clientX - dragRef.current.startX) > 10) {
        dragRef.current.moved = true;
      }
    },
    [movePlayerToClientX]
  );

  const handleCanvasPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType !== "mouse" && dragRef.current.active && !dragRef.current.moved) {
        tryFirePlayerShot();
      }
      dragRef.current.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    },
    [tryFirePlayerShot]
  );

  const makeHoldButton = (field: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      inputRef.current[field] = true;
      if (field === "fire") tryFirePlayerShot();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      inputRef.current[field] = false;
    },
    onPointerCancel: () => {
      inputRef.current[field] = false;
    },
  });

  const heartSlots = Math.max(START_LIVES, hud.lives);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col gap-2 p-2 sm:p-3 select-none">
      {/* HUD */}
      <div className="shrink-0 mx-auto w-full max-w-[720px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-slate-950/80 px-3 py-2 backdrop-blur-md shadow-lg">
        <div className="flex items-center gap-3 sm:gap-5">
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold tracking-wider text-emerald-300/75 uppercase">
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
              Wave
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-cyan-100">
              {hud.wave}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1" aria-label={`Lives: ${hud.lives}`}>
            {Array.from({ length: heartSlots }).map((_, idx) => (
              <Heart
                key={idx}
                className={cn(
                  "w-4 h-4",
                  idx < hud.lives
                    ? "fill-emerald-400 text-emerald-300 drop-shadow-[0_0_5px_rgba(52,211,153,0.65)]"
                    : "text-slate-600/70"
                )}
              />
            ))}
          </div>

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
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
          className="block rounded-2xl shadow-[0_18px_50px_rgba(2,6,23,0.78)] select-none touch-none cursor-crosshair"
          aria-label="Galactic Invaders game board"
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
              {hud.score.toLocaleString()} pts • Wave {hud.wave}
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
        className="shrink-0 mx-auto w-full max-w-[440px] flex lg:hidden [@media(pointer:coarse)]:flex items-center justify-between gap-2 pt-0.5"
        aria-label="Touch controls"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Move left"
            {...makeHoldButton("left")}
            className="w-16 h-12 rounded-xl border border-emerald-300/25 bg-slate-900/85 text-emerald-100 active:bg-emerald-500/30 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            aria-label="Move right"
            {...makeHoldButton("right")}
            className="w-16 h-12 rounded-xl border border-emerald-300/25 bg-slate-900/85 text-emerald-100 active:bg-emerald-500/30 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          aria-label="Fire laser"
          {...makeHoldButton("fire")}
          className="px-7 h-12 rounded-xl border border-cyan-300/40 bg-cyan-500/25 text-white active:bg-cyan-400/45 flex items-center justify-center gap-2 text-xs font-bold tracking-wider shadow-md touch-none cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
          FIRE
        </button>
      </div>
    </div>
  );
}
