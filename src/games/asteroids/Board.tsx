"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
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

const LOGICAL_W = 840;
const LOGICAL_H = 580;

const SHIP_RADIUS = 14;
const SHIP_ROT_SPEED = 4.3; // rad/s
const SHIP_THRUST = 460; // px/s^2
const SHIP_MAX_SPEED = 460; // px/s
const SHIP_DRAG_PER_SEC = 0.48; // velocity multiplier per second
const INVULN_DURATION = 2.5;
const RESPAWN_DELAY = 0.95;

const FIRE_COOLDOWN = 0.18;
const BULLET_SPEED = 660;
const BULLET_LIFE = 1.05;
const MAX_PLAYER_BULLETS = 7;

const HYPERSPACE_COOLDOWN = 3.0;
const START_LIVES = 3;
const MAX_LIVES = 5;
const EXTRA_LIFE_SCORE = 10000;

type AsteroidSize = "large" | "medium" | "small";

const ASTEROID_CONFIG: Record<
  AsteroidSize,
  { radius: number; points: number; speedMin: number; speedMax: number; next: AsteroidSize | null }
> = {
  large: { radius: 42, points: 20, speedMin: 52, speedMax: 105, next: "medium" },
  medium: { radius: 24, points: 50, speedMin: 86, speedMax: 155, next: "small" },
  small: { radius: 13, points: 100, speedMin: 125, speedMax: 215, next: null },
};

const UFO_RADIUS = 19;
const UFO_POINTS = 200;
const UFO_BULLET_SPEED = 310;
const UFO_BULLET_LIFE = 1.85;

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  phase: number;
  speed: number;
  tint: string;
}

interface Ship {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // -PI/2 = up
  alive: boolean;
  invulnTimer: number;
  respawnTimer: number;
  fireCooldown: number;
  hyperCooldown: number;
  thrusting: boolean;
  thrusterEmitTimer: number;
}

interface Asteroid {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: AsteroidSize;
  radius: number;
  vertices: { x: number; y: number }[];
  stroke: string;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  fromUfo: boolean;
}

interface Ufo {
  x: number;
  y: number;
  baseY: number;
  vx: number;
  age: number;
  fireTimer: number;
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

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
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
  ship: Ship;
  asteroids: Asteroid[];
  bullets: Bullet[];
  ufo: Ufo | null;
  ufoSpawnTimer: number;
  particles: Particle[];
  rings: ShockRing[];
  popups: FloatingText[];
  score: number;
  best: number;
  lives: number;
  nextExtraLife: number;
  wave: number;
  waveClearTimer: number;
  bannerText: string;
  bannerTimer: number;
  flashAlpha: number;
  shakeTimer: number;
  paused: boolean;
  gameOver: boolean;
  elapsed: number;
}

interface InputState {
  left: boolean;
  right: boolean;
  thrust: boolean;
  fire: boolean;
}

interface HudSnapshot {
  score: number;
  best: number;
  wave: number;
  lives: number;
  hyperSec: number;
  paused: boolean;
  gameOver: boolean;
}

/* -------------------------------------------------------------------------- */
/* Deterministic Starfield & Helpers                                          */
/* -------------------------------------------------------------------------- */

const STARS: readonly Star[] = (() => {
  const tints = ["#e2e8f0", "#bae6fd", "#fde68a", "#e9d5ff", "#cbd5e1"];
  const list: Star[] = [];
  let seed = 13379;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 130; i++) {
    list.push({
      x: rand() * LOGICAL_W,
      y: rand() * LOGICAL_H,
      r: rand() < 0.14 ? 1.8 : 0.7 + rand() * 0.9,
      alpha: 0.25 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      speed: 0.8 + rand() * 2.2,
      tint: tints[Math.floor(rand() * tints.length)] ?? "#e2e8f0",
    });
  }
  return list;
})();

const ASTEROID_STROKES = ["#cbd5e1", "#bae6fd", "#a5f3fc", "#ddd6fe"];

function wrapCoord(v: number, size: number): number {
  let n = v % size;
  if (n < 0) n += size;
  return n;
}

function wrapDelta(a: number, b: number, size: number): number {
  let d = a - b;
  if (d > size / 2) d -= size;
  if (d < -size / 2) d += size;
  return d;
}

function toroidalDistSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = wrapDelta(ax, bx, LOGICAL_W);
  const dy = wrapDelta(ay, by, LOGICAL_H);
  return dx * dx + dy * dy;
}

function forEachWrapped(
  x: number,
  y: number,
  margin: number,
  draw: (ox: number, oy: number) => void
): void {
  const xs = [0];
  const ys = [0];
  if (x < margin) xs.push(LOGICAL_W);
  else if (x > LOGICAL_W - margin) xs.push(-LOGICAL_W);
  if (y < margin) ys.push(LOGICAL_H);
  else if (y > LOGICAL_H - margin) ys.push(-LOGICAL_H);

  for (const dx of xs) {
    for (const dy of ys) {
      draw(x + dx, y + dy);
    }
  }
}

function createAsteroid(
  x: number,
  y: number,
  size: AsteroidSize,
  wave: number
): Asteroid {
  const cfg = ASTEROID_CONFIG[size];
  const speedScale = 1 + Math.min(0.65, (wave - 1) * 0.07);
  const speed = (cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin)) * speedScale;
  const dir = Math.random() * Math.PI * 2;
  const vertCount = size === "large" ? 12 : size === "medium" ? 10 : 8;
  const vertices: { x: number; y: number }[] = [];
  for (let i = 0; i < vertCount; i++) {
    const theta = (i / vertCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
    const r = cfg.radius * (0.74 + Math.random() * 0.36);
    vertices.push({ x: Math.cos(theta) * r, y: Math.sin(theta) * r });
  }
  return {
    x: wrapCoord(x, LOGICAL_W),
    y: wrapCoord(y, LOGICAL_H),
    vx: Math.cos(dir) * speed,
    vy: Math.sin(dir) * speed,
    angle: Math.random() * Math.PI * 2,
    vAngle: (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 1.15),
    size,
    radius: cfg.radius,
    vertices,
    stroke: ASTEROID_STROKES[Math.floor(Math.random() * ASTEROID_STROKES.length)] ?? "#bae6fd",
  };
}

function spawnWaveAsteroids(wave: number, avoidX: number, avoidY: number): Asteroid[] {
  const count = Math.min(12, 3 + wave); // Wave 1 = 4, Wave 2 = 5, ...
  const list: Asteroid[] = [];
  const minDist = 185;
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
      if (Math.random() < 0.5) {
        x = Math.random() < 0.5 ? Math.random() * 90 : LOGICAL_W - Math.random() * 90;
        y = Math.random() * LOGICAL_H;
      } else {
        x = Math.random() * LOGICAL_W;
        y = Math.random() < 0.5 ? Math.random() * 80 : LOGICAL_H - Math.random() * 80;
      }
      if (toroidalDistSq(x, y, avoidX, avoidY) >= minDist * minDist) break;
    }
    list.push(createAsteroid(x, y, "large", wave));
  }
  return list;
}

function createShip(): Ship {
  return {
    x: LOGICAL_W / 2,
    y: LOGICAL_H / 2,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    alive: true,
    invulnTimer: INVULN_DURATION,
    respawnTimer: 0,
    fireCooldown: 0,
    hyperCooldown: 0,
    thrusting: false,
    thrusterEmitTimer: 0,
  };
}

function createInitialSim(best: number): SimState {
  const ship = createShip();
  return {
    ship,
    asteroids: spawnWaveAsteroids(1, ship.x, ship.y),
    bullets: [],
    ufo: null,
    ufoSpawnTimer: 16 + Math.random() * 8,
    particles: [],
    rings: [],
    popups: [],
    score: 0,
    best,
    lives: START_LIVES,
    nextExtraLife: EXTRA_LIFE_SCORE,
    wave: 1,
    waveClearTimer: 0,
    bannerText: "WAVE 1",
    bannerTimer: 1.5,
    flashAlpha: 0,
    shakeTimer: 0,
    paused: false,
    gameOver: false,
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
  const inputRef = useRef<InputState>({
    left: false,
    right: false,
    thrust: false,
    fire: false,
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
    hyperSec: 0,
    paused: false,
    gameOver: false,
  });

  const syncHud = useCallback((state: SimState) => {
    const next: HudSnapshot = {
      score: state.score,
      best: Math.max(state.best, state.score),
      wave: state.wave,
      lives: state.lives,
      hyperSec: state.ship.hyperCooldown > 0 ? Math.ceil(state.ship.hyperCooldown) : 0,
      paused: state.paused,
      gameOver: state.gameOver,
    };
    setHud((prev) => {
      if (
        prev.score === next.score &&
        prev.best === next.best &&
        prev.wave === next.wave &&
        prev.lives === next.lives &&
        prev.hyperSec === next.hyperSec &&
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
    inputRef.current.thrust = false;
    inputRef.current.fire = false;
  }, []);

  const triggerHyperspace = useCallback(() => {
    const state = simRef.current;
    const ship = state.ship;
    if (state.paused || state.gameOver || !ship.alive || ship.hyperCooldown > 0) return;

    const oldX = ship.x;
    const oldY = ship.y;

    // Pick safest candidate out of 24 random locations
    let bestX = LOGICAL_W / 2;
    let bestY = LOGICAL_H / 2;
    let bestMinDist = -1;
    for (let i = 0; i < 24; i++) {
      const cx = 64 + Math.random() * (LOGICAL_W - 128);
      const cy = 64 + Math.random() * (LOGICAL_H - 128);
      let nearest = Infinity;
      for (const a of state.asteroids) {
        nearest = Math.min(nearest, Math.sqrt(toroidalDistSq(cx, cy, a.x, a.y)) - a.radius);
      }
      if (state.ufo) {
        nearest = Math.min(nearest, Math.sqrt(toroidalDistSq(cx, cy, state.ufo.x, state.ufo.y)) - UFO_RADIUS);
      }
      for (const b of state.bullets) {
        if (b.fromUfo) {
          nearest = Math.min(nearest, Math.sqrt(toroidalDistSq(cx, cy, b.x, b.y)));
        }
      }
      if (nearest > bestMinDist) {
        bestMinDist = nearest;
        bestX = cx;
        bestY = cy;
      }
      if (nearest >= 145) break;
    }

    // Departure & arrival rings + particles
    for (const [px, py, color] of [
      [oldX, oldY, "#a855f7"],
      [bestX, bestY, "#22d3ee"],
    ] as const) {
      state.rings.push({
        x: px,
        y: py,
        r: 6,
        maxR: 62,
        color,
        life: 0.34,
        maxLife: 0.34,
        lineWidth: 2.5,
      });
      for (let i = 0; i < 14; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 190;
        const maxLife = 0.25 + Math.random() * 0.28;
        state.particles.push({
          x: px,
          y: py,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2 + Math.random() * 2,
          color,
          life: maxLife,
          maxLife,
        });
      }
    }

    ship.x = bestX;
    ship.y = bestY;
    ship.vx *= 0.25;
    ship.vy *= 0.25;
    ship.hyperCooldown = HYPERSPACE_COOLDOWN;
    ship.invulnTimer = Math.max(ship.invulnTimer, 0.3);
    state.flashAlpha = 0.24;
    triggerSound("dice", 40);
    syncHud(state);
  }, [syncHud, triggerSound]);

  const togglePause = useCallback(() => {
    const state = simRef.current;
    if (state.gameOver) return;
    state.paused = !state.paused;
    if (state.paused) clearHeldInputs();
    syncHud(state);
  }, [clearHeldInputs, syncHud]);

  const handleRestart = useCallback(() => {
    const saved = Math.max(getArcadeHighScore("asteroids"), simRef.current.best);
    clearHeldInputs();
    if (viewPhaseRef.current === "playing") {
      finishedDispatchedRef.current = false;
    }
    simRef.current = createInitialSim(saved);
    syncHud(simRef.current);
  }, [clearHeldInputs, syncHud]);

  // Hydrate persisted best score on mount
  useEffect(() => {
    const saved = getArcadeHighScore("asteroids");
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
      const saved = getArcadeHighScore("asteroids");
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
      else if (e.key === "ArrowUp" || key === "w") inputRef.current.thrust = true;
      else if (e.key === " ") inputRef.current.fire = true;
      else if (e.key === "Shift" || key === "h") {
        if (!e.repeat) triggerHyperspace();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === "ArrowLeft" || key === "a") inputRef.current.left = false;
      else if (e.key === "ArrowRight" || key === "d") inputRef.current.right = false;
      else if (e.key === "ArrowUp" || key === "w") inputRef.current.thrust = false;
      else if (e.key === " ") inputRef.current.fire = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearHeldInputs);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearHeldInputs);
    };
  }, [clearHeldInputs, togglePause, triggerHyperspace]);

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

    const spawnExplosion = (
      state: SimState,
      x: number,
      y: number,
      color: string,
      count: number,
      maxRingR: number,
      speedMax = 210
    ) => {
      state.rings.push({
        x,
        y,
        r: 5,
        maxR: maxRingR,
        color,
        life: 0.36,
        maxLife: 0.36,
        lineWidth: 2,
      });
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 35 + Math.random() * speedMax;
        const maxLife = 0.28 + Math.random() * 0.42;
        state.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 1.6 + Math.random() * 2.4,
          color,
          life: maxLife,
          maxLife,
        });
      }
    };

    const addScore = (state: SimState, pts: number, x: number, y: number, color: string) => {
      state.score += pts;
      if (state.score > state.best) state.best = state.score;
      state.popups.push({
        x: Math.max(40, Math.min(LOGICAL_W - 40, x)),
        y: Math.max(24, Math.min(LOGICAL_H - 24, y)),
        text: `+${pts}`,
        color,
        life: 0.75,
        maxLife: 0.75,
        size: pts >= 200 ? 15 : 12,
      });

      if (state.score >= state.nextExtraLife) {
        state.nextExtraLife += EXTRA_LIFE_SCORE;
        if (state.lives < MAX_LIVES) {
          state.lives += 1;
          state.popups.push({
            x: LOGICAL_W / 2,
            y: 88,
            text: "+1 EXTRA LIFE!",
            color: "#fde047",
            life: 1.4,
            maxLife: 1.4,
            size: 18,
          });
          triggerSound("win", 80);
        }
      }
    };

    const triggerGameOver = (state: SimState) => {
      if (state.gameOver) return;
      state.gameOver = true;
      state.paused = false;
      clearHeldInputs();

      const finalScore = Math.round(state.score);
      saveArcadeHighScore("asteroids", finalScore);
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
          summary: `Reached Wave ${state.wave} • ${finalScore.toLocaleString()} pts`,
        });
      }
    };

    const destroyShip = (state: SimState) => {
      const ship = state.ship;
      if (!ship.alive || ship.invulnTimer > 0) return;
      ship.alive = false;
      ship.thrusting = false;
      ship.respawnTimer = RESPAWN_DELAY;
      state.lives -= 1;
      state.shakeTimer = 0.28;
      spawnExplosion(state, ship.x, ship.y, "#38bdf8", 28, 72, 260);
      spawnExplosion(state, ship.x, ship.y, "#fb923c", 14, 42, 180);
      triggerSound("capture", 50);

      if (state.lives <= 0) {
        triggerGameOver(state);
      } else {
        syncHud(state);
      }
    };

    const destroyAsteroid = (state: SimState, index: number, awardScore: boolean) => {
      const a = state.asteroids[index];
      state.asteroids.splice(index, 1);
      const cfg = ASTEROID_CONFIG[a.size];
      if (awardScore) {
        addScore(state, cfg.points, a.x, a.y, a.stroke);
      }
      spawnExplosion(
        state,
        a.x,
        a.y,
        a.stroke,
        a.size === "large" ? 18 : a.size === "medium" ? 13 : 9,
        a.radius * 1.45,
        a.size === "large" ? 190 : 150
      );
      triggerSound(a.size === "small" ? "tile" : "piece", 26);

      if (cfg.next) {
        for (let k = 0; k < 2; k++) {
          const offsetAng = Math.random() * Math.PI * 2;
          const child = createAsteroid(
            a.x + Math.cos(offsetAng) * 8,
            a.y + Math.sin(offsetAng) * 8,
            cfg.next,
            state.wave
          );
          state.asteroids.push(child);
        }
      }
    };

    const step = (state: SimState, dt: number) => {
      if (state.paused) return;
      state.elapsed += dt;
      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      if (state.flashAlpha > 0) state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.1);
      if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);

      // Update particles, rings, popups
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        p.x = wrapCoord(p.x + p.vx * dt, LOGICAL_W);
        p.y = wrapCoord(p.y + p.vy * dt, LOGICAL_H);
        const drag = Math.pow(0.28, dt);
        p.vx *= drag;
        p.vy *= drag;
      }

      for (let i = state.rings.length - 1; i >= 0; i--) {
        const r = state.rings[i];
        r.life -= dt;
        if (r.life <= 0) {
          state.rings.splice(i, 1);
          continue;
        }
        const t = 1 - r.life / r.maxLife;
        r.r = 5 + (r.maxR - 5) * t;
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

      const ship = state.ship;
      const inp = inputRef.current;

      if (ship.hyperCooldown > 0) {
        ship.hyperCooldown = Math.max(0, ship.hyperCooldown - dt);
      }

      if (ship.alive) {
        if (ship.invulnTimer > 0) ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        if (ship.fireCooldown > 0) ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);

        if (inp.left) ship.angle -= SHIP_ROT_SPEED * dt;
        if (inp.right) ship.angle += SHIP_ROT_SPEED * dt;

        ship.thrusting = inp.thrust;
        if (inp.thrust) {
          ship.vx += Math.cos(ship.angle) * SHIP_THRUST * dt;
          ship.vy += Math.sin(ship.angle) * SHIP_THRUST * dt;
          const spd = Math.hypot(ship.vx, ship.vy);
          if (spd > SHIP_MAX_SPEED) {
            ship.vx = (ship.vx / spd) * SHIP_MAX_SPEED;
            ship.vy = (ship.vy / spd) * SHIP_MAX_SPEED;
          }
          ship.thrusterEmitTimer -= dt;
          if (ship.thrusterEmitTimer <= 0) {
            ship.thrusterEmitTimer = 0.022;
            const backX = ship.x - Math.cos(ship.angle) * 14;
            const backY = ship.y - Math.sin(ship.angle) * 14;
            const spread = ship.angle + Math.PI + (Math.random() - 0.5) * 0.55;
            const spdOut = 110 + Math.random() * 140;
            const maxLife = 0.16 + Math.random() * 0.18;
            state.particles.push({
              x: backX,
              y: backY,
              vx: Math.cos(spread) * spdOut + ship.vx * 0.3,
              vy: Math.sin(spread) * spdOut + ship.vy * 0.3,
              size: 1.8 + Math.random() * 1.8,
              color: Math.random() < 0.5 ? "#fb923c" : "#fde047",
              life: maxLife,
              maxLife,
            });
          }
        }

        const drag = Math.pow(SHIP_DRAG_PER_SEC, dt);
        ship.vx *= drag;
        ship.vy *= drag;
        ship.x = wrapCoord(ship.x + ship.vx * dt, LOGICAL_W);
        ship.y = wrapCoord(ship.y + ship.vy * dt, LOGICAL_H);

        // Fire laser (supports hold auto-fire with cooldown)
        if (inp.fire && ship.fireCooldown <= 0) {
          const activePlayerBullets = state.bullets.filter((b) => !b.fromUfo).length;
          if (activePlayerBullets < MAX_PLAYER_BULLETS) {
            ship.fireCooldown = FIRE_COOLDOWN;
            const noseX = ship.x + Math.cos(ship.angle) * (SHIP_RADIUS + 4);
            const noseY = ship.y + Math.sin(ship.angle) * (SHIP_RADIUS + 4);
            state.bullets.push({
              x: wrapCoord(noseX, LOGICAL_W),
              y: wrapCoord(noseY, LOGICAL_H),
              vx: Math.cos(ship.angle) * BULLET_SPEED + ship.vx * 0.25,
              vy: Math.sin(ship.angle) * BULLET_SPEED + ship.vy * 0.25,
              life: BULLET_LIFE,
              fromUfo: false,
            });
            triggerSound("tick", 40);
          }
        }
      } else if (state.lives > 0) {
        ship.respawnTimer -= dt;
        if (ship.respawnTimer <= 0) {
          ship.x = LOGICAL_W / 2;
          ship.y = LOGICAL_H / 2;
          ship.vx = 0;
          ship.vy = 0;
          ship.angle = -Math.PI / 2;
          ship.alive = true;
          ship.invulnTimer = INVULN_DURATION;
          ship.fireCooldown = 0;
        }
      }

      // Update asteroids
      for (const a of state.asteroids) {
        a.x = wrapCoord(a.x + a.vx * dt, LOGICAL_W);
        a.y = wrapCoord(a.y + a.vy * dt, LOGICAL_H);
        a.angle += a.vAngle * dt;
      }

      // UFO spawn & AI
      if (!state.ufo) {
        state.ufoSpawnTimer -= dt;
        if (state.ufoSpawnTimer <= 0) {
          const fromLeft = Math.random() < 0.5;
          const speed = 105 + Math.min(70, state.wave * 8);
          const baseY = 76 + Math.random() * (LOGICAL_H - 152);
          state.ufo = {
            x: fromLeft ? -UFO_RADIUS : LOGICAL_W + UFO_RADIUS,
            y: baseY,
            baseY,
            vx: fromLeft ? speed : -speed,
            age: 0,
            fireTimer: 1.2 + Math.random() * 0.8,
          };
          state.ufoSpawnTimer = Math.max(12, 22 - state.wave * 0.9) + Math.random() * 8;
        }
      } else {
        const u = state.ufo;
        u.age += dt;
        u.x += u.vx * dt;
        u.y = Math.max(46, Math.min(LOGICAL_H - 46, u.baseY + Math.sin(u.age * 2.1) * 42));
        u.fireTimer -= dt;

        if (u.fireTimer <= 0 && ship.alive) {
          u.fireTimer = Math.max(1.15, 2.1 - state.wave * 0.1) + Math.random() * 0.6;
          const aim = Math.atan2(ship.y - u.y, ship.x - u.x);
          const inaccuracy = Math.max(0.16, 0.52 - state.wave * 0.045);
          const shotAngle = aim + (Math.random() - 0.5) * inaccuracy * 2;
          state.bullets.push({
            x: u.x,
            y: u.y,
            vx: Math.cos(shotAngle) * UFO_BULLET_SPEED,
            vy: Math.sin(shotAngle) * UFO_BULLET_SPEED,
            life: UFO_BULLET_LIFE,
            fromUfo: true,
          });
          triggerSound("card", 50);
        }

        if (u.x < -UFO_RADIUS * 2.5 || u.x > LOGICAL_W + UFO_RADIUS * 2.5) {
          state.ufo = null;
        }
      }

      // Update bullets & check collisions
      for (let i = state.bullets.length - 1; i >= 0; i--) {
        const b = state.bullets[i];
        b.life -= dt;
        if (b.life <= 0) {
          state.bullets.splice(i, 1);
          continue;
        }
        b.x = wrapCoord(b.x + b.vx * dt, LOGICAL_W);
        b.y = wrapCoord(b.y + b.vy * dt, LOGICAL_H);

        let hit = false;

        // Bullet vs Asteroids
        for (let j = state.asteroids.length - 1; j >= 0; j--) {
          const a = state.asteroids[j];
          const hitR = a.radius * 0.92 + 3;
          if (toroidalDistSq(b.x, b.y, a.x, a.y) <= hitR * hitR) {
            destroyAsteroid(state, j, !b.fromUfo);
            hit = true;
            break;
          }
        }
        if (hit) {
          state.bullets.splice(i, 1);
          continue;
        }

        // Player bullet vs UFO
        if (!b.fromUfo && state.ufo) {
          const dx = b.x - state.ufo.x;
          const dy = b.y - state.ufo.y;
          if (dx * dx + dy * dy <= (UFO_RADIUS + 4) * (UFO_RADIUS + 4)) {
            addScore(state, UFO_POINTS, state.ufo.x, state.ufo.y, "#f0abfc");
            spawnExplosion(state, state.ufo.x, state.ufo.y, "#e879f9", 24, 58, 220);
            state.ufo = null;
            triggerSound("chip", 40);
            state.bullets.splice(i, 1);
            continue;
          }
        }

        // UFO bullet vs Ship
        if (b.fromUfo && ship.alive && ship.invulnTimer <= 0) {
          if (toroidalDistSq(b.x, b.y, ship.x, ship.y) <= (SHIP_RADIUS + 2) * (SHIP_RADIUS + 2)) {
            state.bullets.splice(i, 1);
            destroyShip(state);
            continue;
          }
        }
      }

      // Ship vs Asteroids
      if (ship.alive && ship.invulnTimer <= 0) {
        for (let j = state.asteroids.length - 1; j >= 0; j--) {
          const a = state.asteroids[j];
          const hitR = a.radius * 0.84 + SHIP_RADIUS * 0.78;
          if (toroidalDistSq(ship.x, ship.y, a.x, a.y) <= hitR * hitR) {
            destroyAsteroid(state, j, false);
            destroyShip(state);
            break;
          }
        }
      }

      // Ship vs UFO
      if (ship.alive && ship.invulnTimer <= 0 && state.ufo) {
        const dx = ship.x - state.ufo.x;
        const dy = ship.y - state.ufo.y;
        const hitR = UFO_RADIUS + SHIP_RADIUS * 0.8;
        if (dx * dx + dy * dy <= hitR * hitR) {
          spawnExplosion(state, state.ufo.x, state.ufo.y, "#e879f9", 22, 54, 210);
          state.ufo = null;
          destroyShip(state);
        }
      }

      // Wave progression
      if (state.asteroids.length === 0 && !state.ufo && !state.gameOver) {
        state.waveClearTimer += dt;
        if (state.waveClearTimer >= 1.1) {
          state.waveClearTimer = 0;
          state.wave += 1;
          state.asteroids = spawnWaveAsteroids(state.wave, ship.x, ship.y);
          state.bannerText = `WAVE ${state.wave}`;
          state.bannerTimer = 1.6;
          triggerSound("win", 80);
        }
      } else {
        state.waveClearTimer = 0;
      }

      syncHud(state);
    };

    const drawShipAt = (ship: Ship, elapsed: number, ox: number, oy: number) => {
      const blinkHide = ship.invulnTimer > 0 && Math.floor(elapsed * 16) % 2 === 0;

      ctx.save();
      ctx.translate(ox, oy);

      // Invulnerability shield ring
      if (ship.invulnTimer > 0) {
        const shieldAlpha = 0.28 + Math.sin(elapsed * 14) * 0.18;
        ctx.save();
        ctx.strokeStyle = `rgba(34, 211, 238, ${shieldAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, SHIP_RADIUS + 9, elapsed * 2.5, elapsed * 2.5 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (blinkHide) {
        ctx.restore();
        return;
      }

      ctx.rotate(ship.angle);

      // Flickering thruster plume
      if (ship.thrusting) {
        const flicker = 14 + Math.random() * 14;
        ctx.save();
        ctx.shadowColor = "rgba(251, 146, 60, 0.9)";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(-10, -5.5);
        ctx.lineTo(-flicker - 6, 0);
        ctx.lineTo(-10, 5.5);
        ctx.closePath();
        ctx.fillStyle = "rgba(251, 146, 60, 0.78)";
        ctx.fill();
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      // Glowing vector ship silhouette
      ctx.shadowColor = "rgba(56, 189, 248, 0.9)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-13, -10.5);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-13, 10.5);
      ctx.closePath();
      ctx.fillStyle = "rgba(14, 116, 144, 0.32)";
      ctx.fill();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.stroke();

      // Inner cockpit accent
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-5, -3.2);
      ctx.lineTo(-5, 3.2);
      ctx.closePath();
      ctx.fillStyle = "rgba(56, 189, 248, 0.75)";
      ctx.fill();

      ctx.restore();
    };

    const drawUfo = (u: Ufo, elapsed: number) => {
      ctx.save();
      ctx.translate(u.x, u.y);
      ctx.shadowColor = "rgba(232, 121, 249, 0.85)";
      ctx.shadowBlur = 14;

      // Upper dome
      ctx.beginPath();
      ctx.moveTo(-10, -3);
      ctx.lineTo(-6, -11);
      ctx.lineTo(6, -11);
      ctx.lineTo(10, -3);
      ctx.strokeStyle = "#f5d0fe";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Saucer hull
      ctx.beginPath();
      ctx.moveTo(-21, 0);
      ctx.lineTo(-11, -3.5);
      ctx.lineTo(11, -3.5);
      ctx.lineTo(21, 0);
      ctx.lineTo(12, 7.5);
      ctx.lineTo(-12, 7.5);
      ctx.closePath();
      ctx.fillStyle = "rgba(192, 38, 211, 0.25)";
      ctx.fill();
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Center belt line
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.strokeStyle = "rgba(250, 232, 255, 0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Pulsing running lights
      const lightPhase = Math.floor(elapsed * 8) % 3;
      [-10, 0, 10].forEach((lx, idx) => {
        ctx.beginPath();
        ctx.arc(lx, 3.5, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = idx === lightPhase ? "#fef08a" : "#f0abfc";
        ctx.fill();
      });

      ctx.restore();
    };

    const render = (state: SimState) => {
      ctx.setTransform(scaleRef.current.x, 0, 0, scaleRef.current.y, 0, 0);

      // Deep space background
      const bg = ctx.createRadialGradient(
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.45,
        40,
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.5,
        560
      );
      bg.addColorStop(0, "#091224");
      bg.addColorStop(0.6, "#050914");
      bg.addColorStop(1, "#02040a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle nebula wash
      const neb = ctx.createRadialGradient(200, 160, 10, 200, 160, 290);
      neb.addColorStop(0, "rgba(56, 189, 248, 0.06)");
      neb.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      const neb2 = ctx.createRadialGradient(670, 430, 10, 670, 430, 270);
      neb2.addColorStop(0, "rgba(168, 85, 247, 0.06)");
      neb2.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Starfield
      for (const s of STARS) {
        const twinkle = s.alpha * (0.65 + 0.35 * Math.sin(state.elapsed * s.speed + s.phase));
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      if (state.shakeTimer > 0) {
        const mag = Math.min(7, state.shakeTimer * 26);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Shock rings
      for (const r of state.rings) {
        const alpha = Math.max(0, r.life / r.maxLife) * 0.72;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.lineWidth;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Asteroids (with ghost wrap copies)
      for (const a of state.asteroids) {
        forEachWrapped(a.x, a.y, a.radius + 14, (ox, oy) => {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(a.angle);
          ctx.shadowColor = "rgba(125, 211, 252, 0.45)";
          ctx.shadowBlur = 10;
          ctx.beginPath();
          a.vertices.forEach((v, idx) => {
            if (idx === 0) ctx.moveTo(v.x, v.y);
            else ctx.lineTo(v.x, v.y);
          });
          ctx.closePath();
          ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
          ctx.fill();
          ctx.strokeStyle = a.stroke;
          ctx.lineWidth = 1.9;
          ctx.lineJoin = "round";
          ctx.stroke();
          ctx.restore();
        });
      }

      // UFO
      if (state.ufo) {
        drawUfo(state.ufo, state.elapsed);
      }

      // Bullets
      for (const b of state.bullets) {
        forEachWrapped(b.x, b.y, 10, (ox, oy) => {
          ctx.save();
          ctx.shadowColor = b.fromUfo ? "rgba(244, 63, 94, 0.95)" : "rgba(56, 189, 248, 0.95)";
          ctx.shadowBlur = 10;
          ctx.fillStyle = b.fromUfo ? "#fda4af" : "#e0f2fe";
          ctx.beginPath();
          ctx.arc(ox, oy, b.fromUfo ? 3.2 : 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }

      // Particles
      for (const p of state.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        ctx.restore();
      }

      // Player ship (with ghost wrap copies)
      if (state.ship.alive) {
        forEachWrapped(state.ship.x, state.ship.y, SHIP_RADIUS + 18, (ox, oy) => {
          drawShipAt(state.ship, state.elapsed, ox, oy);
        });
      }

      // Floating score popups
      for (const pop of state.popups) {
        const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${pop.size}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore();

      // Hyperspace flash
      if (state.flashAlpha > 0) {
        ctx.fillStyle = `rgba(186, 230, 253, ${state.flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }

      // Wave banner
      if (state.bannerTimer > 0 && !state.gameOver) {
        const alpha = Math.min(1, state.bannerTimer / 0.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 30px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "#e0f2fe";
        ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
        ctx.shadowBlur = 14;
        ctx.fillText(state.bannerText, LOGICAL_W / 2, LOGICAL_H * 0.34);
        ctx.restore();
      }

      // Subtle frame line
      ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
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
  }, [clearHeldInputs, syncHud, triggerSound]);

  const makeHoldButton = (field: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      inputRef.current[field] = true;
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
      <div className="shrink-0 mx-auto w-full max-w-[840px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/20 bg-slate-950/80 px-3 py-2 backdrop-blur-md shadow-lg">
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
              Wave
            </span>
            <span className="text-sm sm:text-base font-bold tabular-nums text-sky-100">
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
                    ? "fill-cyan-400 text-cyan-300 drop-shadow-[0_0_5px_rgba(34,211,238,0.65)]"
                    : "text-slate-600/70"
                )}
              />
            ))}
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerHyperspace}
            disabled={hud.hyperSec > 0 || hud.paused || hud.gameOver}
            title="Hyperspace (Shift / H)"
            className="hidden sm:inline-flex px-2.5 gap-1"
          >
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
            <span className="tabular-nums">{hud.hyperSec > 0 ? `Warp ${hud.hyperSec}s` : "Warp"}</span>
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
          className="block rounded-2xl shadow-[0_18px_50px_rgba(2,6,23,0.78)] select-none touch-none"
          aria-label="Vector Drift Asteroids game board"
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
        className="shrink-0 mx-auto w-full max-w-[540px] flex lg:hidden [@media(pointer:coarse)]:flex items-center justify-between gap-2 pt-0.5"
        aria-label="Touch controls"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Rotate left"
            {...makeHoldButton("left")}
            className="w-14 h-12 rounded-xl border border-cyan-300/25 bg-slate-900/85 text-cyan-100 active:bg-cyan-500/30 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            aria-label="Rotate right"
            {...makeHoldButton("right")}
            className="w-14 h-12 rounded-xl border border-cyan-300/25 bg-slate-900/85 text-cyan-100 active:bg-cyan-500/30 flex items-center justify-center shadow-md touch-none cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Hyperspace warp"
            disabled={hud.hyperSec > 0}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerHyperspace();
            }}
            className="px-3 h-12 rounded-xl border border-fuchsia-300/30 bg-fuchsia-500/15 text-fuchsia-200 active:bg-fuchsia-500/35 disabled:opacity-40 flex items-center justify-center gap-1 text-xs font-bold shadow-md touch-none cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {hud.hyperSec > 0 ? `${hud.hyperSec}s` : "WARP"}
          </button>
          <button
            type="button"
            aria-label="Thrust"
            {...makeHoldButton("thrust")}
            className="px-4 h-12 rounded-xl border border-amber-300/30 bg-amber-500/18 text-amber-100 active:bg-amber-500/35 flex items-center justify-center gap-1.5 text-xs font-bold shadow-md touch-none cursor-pointer"
          >
            <Flame className="w-4 h-4" />
            THRUST
          </button>
          <button
            type="button"
            aria-label="Fire"
            {...makeHoldButton("fire")}
            className="px-4 h-12 rounded-xl border border-cyan-300/40 bg-cyan-500/25 text-white active:bg-cyan-400/45 flex items-center justify-center gap-1.5 text-xs font-bold shadow-md touch-none cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
            FIRE
          </button>
        </div>
      </div>
    </div>
  );
}
