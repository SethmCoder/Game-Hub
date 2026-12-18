"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Flame, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type {
  AIDifficulty,
  GameAction,
  GameBoardProps,
} from "@/lib/game-engine/types";

const LOGICAL_W = 820;
const LOGICAL_H = 480;
const WALL_PAD = 12;

const PADDLE_W = 14;
const PADDLE_H = 94;
const PADDLE_HALF = PADDLE_H / 2;
const PADDLE_MARGIN = 28;
const LEFT_PADDLE_X = PADDLE_MARGIN;
const RIGHT_PADDLE_X = LOGICAL_W - PADDLE_MARGIN - PADDLE_W;
const PLAYER_PADDLE_SPEED = 510;

const BALL_R = 8.5;
const BASE_BALL_SPEED = 460;
const MAX_BALL_SPEED = 880;
const SPEED_MULTIPLIER = 1.06;
const MAX_BOUNCE_ANGLE = (58 * Math.PI) / 180;
const SERVE_DURATION = 1.2; // 3 crisp 0.4s pulses

const MAX_TRAIL_POINTS = 18;

const COLOR_CYAN = "#22d3ee";
const COLOR_CYAN_BRIGHT = "#67e8f9";
const COLOR_FUCHSIA = "#e879f9";
const COLOR_FUCHSIA_BRIGHT = "#f5d0fe";
const COLOR_VIOLET = "#a78bfa";

const AI_SPEED: Record<AIDifficulty, number> = {
  easy: 290,
  medium: 410,
  hard: 540,
};

type SimPhase = "serving" | "playing" | "paused" | "finished";
type Side = "left" | "right";

interface TrailPoint {
  x: number;
  y: number;
  color: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface PointerTarget {
  side: Side;
  y: number;
}

interface SimState {
  phase: SimPhase;
  serveTimer: number;
  serveDir: 1 | -1;
  elapsed: number;

  p1Score: number;
  p2Score: number;
  rally: number;
  bestRally: number;

  leftY: number;
  rightY: number;
  leftFlash: number;
  rightFlash: number;
  leftKick: number;
  rightKick: number;

  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  ballSpeed: number;
  lastHitBy: Side | null;
  trail: TrailPoint[];
  particles: Particle[];

  scoreFlashAlpha: number;
  scoreFlashSide: Side | null;
  shakeTimer: number;
  shakeIntensity: number;

  aiAimOffset: number;
}

interface HudState {
  p1Score: number;
  p2Score: number;
  rally: number;
  bestRally: number;
  phase: SimPhase;
  highScore: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickAiOffset(difficulty: AIDifficulty): number {
  if (difficulty === "easy") {
    return randomRange(-26, 26);
  }
  if (difficulty === "medium") {
    return randomRange(-13, 13);
  }
  return randomRange(-6, 6);
}

function predictSingleBounceY(
  y: number,
  vy: number,
  dt: number,
  minY: number,
  maxY: number
): number {
  let predicted = y + vy * dt;
  if (predicted < minY) {
    predicted = minY + (minY - predicted);
  } else if (predicted > maxY) {
    predicted = maxY - (predicted - maxY);
  }
  return clamp(predicted, minY, maxY);
}

function predictMultiBounceY(
  y: number,
  vy: number,
  dt: number,
  minY: number,
  maxY: number
): number {
  const span = maxY - minY;
  if (span <= 0) return minY;
  const raw = y - minY + vy * dt;
  const period = span * 2;
  const mod = ((raw % period) + period) % period;
  return mod <= span ? minY + mod : minY + (period - mod);
}

function createInitialSim(difficulty: AIDifficulty): SimState {
  return {
    phase: "serving",
    serveTimer: SERVE_DURATION,
    serveDir: Math.random() < 0.5 ? 1 : -1,
    elapsed: 0,

    p1Score: 0,
    p2Score: 0,
    rally: 0,
    bestRally: 0,

    leftY: LOGICAL_H / 2,
    rightY: LOGICAL_H / 2,
    leftFlash: 0,
    rightFlash: 0,
    leftKick: 0,
    rightKick: 0,

    ballX: LOGICAL_W / 2,
    ballY: LOGICAL_H / 2,
    ballVx: 0,
    ballVy: 0,
    ballSpeed: BASE_BALL_SPEED,
    lastHitBy: null,
    trail: [],
    particles: [],

    scoreFlashAlpha: 0,
    scoreFlashSide: null,
    shakeTimer: 0,
    shakeIntensity: 0,

    aiAimOffset: pickAiOffset(difficulty),
  };
}

function spawnSparks(
  sim: SimState,
  x: number,
  y: number,
  count: number,
  baseAngle: number,
  spread: number,
  minSpeed: number,
  maxSpeed: number,
  colors: readonly string[]
): void {
  for (let i = 0; i < count; i++) {
    const angle = baseAngle + randomRange(-spread, spread);
    const speed = randomRange(minSpeed, maxSpeed);
    const maxLife = randomRange(0.22, 0.48);
    sim.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: maxLife,
      maxLife,
      size: randomRange(1.8, 3.8),
      color: colors[i % colors.length],
    });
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

function getLatestStartEventId(
  events: GameBoardProps<ArcadeView, ArcadeAction & GameAction>["events"]
): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "game_start") {
      return events[i].id;
    }
  }
  return null;
}

export default function Board(
  props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>
) {
  const { view, onAction, settings, events, isLocalMultiplayer } = props;

  const winScore = Number(view.config?.winScore) === 11 ? 11 : 7;
  const isLocalTwoPlayer = Boolean(isLocalMultiplayer);
  const difficulty: AIDifficulty = view.players[1]?.aiDifficulty ?? "medium";
  const p1Name = view.players[0]?.name ?? "Player 1";
  const p2Name =
    view.players[1]?.name ?? (isLocalTwoPlayer ? "Player 2" : "Neon AI");
  const soundEnabled = settings.soundEnabled;
  const viewFinished = view.phase === "finished";
  const startEventId = getLatestStartEventId(events);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim(difficulty));
  const keysRef = useRef<Set<string>>(new Set());
  const pointersRef = useRef<Map<number, PointerTarget>>(new Map());
  const finishedRef = useRef<boolean>(false);
  const lastStartIdRef = useRef<string | null>(startEventId);
  const canvasSizeRef = useRef<{ w: number; h: number }>({
    w: LOGICAL_W,
    h: LOGICAL_H,
  });

  const configRef = useRef({
    winScore,
    isLocalTwoPlayer,
    difficulty,
    p1Name,
    p2Name,
    soundEnabled,
    viewFinished,
    onAction,
  });

  configRef.current = {
    winScore,
    isLocalTwoPlayer,
    difficulty,
    p1Name,
    p2Name,
    soundEnabled,
    viewFinished,
    onAction,
  };

  const [hud, setHud] = useState<HudState>(() => ({
    p1Score: 0,
    p2Score: 0,
    rally: 0,
    bestRally: 0,
    phase: "serving",
    highScore: 0,
  }));

  const syncHud = useCallback((highScoreOverride?: number) => {
    const sim = simRef.current;
    setHud((prev) => {
      const nextHigh =
        highScoreOverride !== undefined ? highScoreOverride : prev.highScore;
      if (
        prev.p1Score === sim.p1Score &&
        prev.p2Score === sim.p2Score &&
        prev.rally === sim.rally &&
        prev.bestRally === sim.bestRally &&
        prev.phase === sim.phase &&
        prev.highScore === nextHigh
      ) {
        return prev;
      }
      return {
        p1Score: sim.p1Score,
        p2Score: sim.p2Score,
        rally: sim.rally,
        bestRally: sim.bestRally,
        phase: sim.phase,
        highScore: nextHigh,
      };
    });
  }, []);

  // Load persisted best score after mount to avoid SSR hydration mismatch.
  useEffect(() => {
    syncHud(getArcadeHighScore("pong"));
  }, [syncHud]);

  const launchServe = useCallback(() => {
    const sim = simRef.current;
    const { difficulty: diff, soundEnabled: sfx } = configRef.current;
    const magnitude = randomRange((9 * Math.PI) / 180, (24 * Math.PI) / 180);
    const angle = Math.random() < 0.5 ? magnitude : -magnitude;
    sim.ballSpeed = BASE_BALL_SPEED;
    sim.ballVx = Math.cos(angle) * sim.ballSpeed * sim.serveDir;
    sim.ballVy = Math.sin(angle) * sim.ballSpeed;
    sim.lastHitBy = null;
    sim.aiAimOffset = pickAiOffset(diff);
    sim.phase = "playing";
    spawnSparks(
      sim,
      sim.ballX,
      sim.ballY,
      10,
      sim.serveDir === 1 ? 0 : Math.PI,
      0.7,
      90,
      240,
      ["#ffffff", COLOR_VIOLET, sim.serveDir === 1 ? COLOR_FUCHSIA : COLOR_CYAN]
    );
    playSound("tick", sfx);
    syncHud();
  }, [syncHud]);

  const toggleServeOrPause = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === "finished" || configRef.current.viewFinished) return;
    if (sim.phase === "serving") {
      launchServe();
      return;
    }
    sim.phase = sim.phase === "playing" ? "paused" : "playing";
    playSound("tick", configRef.current.soundEnabled);
    syncHud();
  }, [launchServe, syncHud]);

  // Reset internal simulation when a fresh match starts without remounting.
  useEffect(() => {
    if (startEventId && startEventId !== lastStartIdRef.current) {
      lastStartIdRef.current = startEventId;
      simRef.current = createInitialSim(configRef.current.difficulty);
      finishedRef.current = false;
      keysRef.current.clear();
      pointersRef.current.clear();
      syncHud(getArcadeHighScore("pong"));
    }
  }, [startEventId, syncHud]);

  // Keep simulation frozen if the parent view already reports finished.
  useEffect(() => {
    if (viewFinished && simRef.current.phase !== "finished") {
      simRef.current.phase = "finished";
      finishedRef.current = true;
      syncHud();
    }
  }, [viewFinished, syncHud]);

  // Keyboard & visibility listeners.
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      if (
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }

      if (e.code === "Space" && !e.repeat) {
        toggleServeOrPause();
        return;
      }

      if (
        e.code === "KeyW" ||
        e.code === "KeyS" ||
        e.code === "ArrowUp" ||
        e.code === "ArrowDown"
      ) {
        keysRef.current.add(e.code);
        // Yield pointer drag on the side actively controlled by keyboard.
        const local2p = configRef.current.isLocalTwoPlayer;
        const isLeftKey =
          e.code === "KeyW" ||
          e.code === "KeyS" ||
          (!local2p && (e.code === "ArrowUp" || e.code === "ArrowDown"));
        const sideToClear: Side = isLeftKey ? "left" : "right";
        for (const [id, target] of pointersRef.current.entries()) {
          if (target.side === sideToClear) {
            pointersRef.current.delete(id);
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const handleBlur = () => {
      keysRef.current.clear();
      pointersRef.current.clear();
    };

    const handleVisibility = () => {
      if (document.hidden && simRef.current.phase === "playing") {
        simRef.current.phase = "paused";
        keysRef.current.clear();
        syncHud();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [syncHud, toggleServeOrPause]);

  // Track responsive canvas size with crisp DPR scaling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      canvasSizeRef.current = { w: nextW, h: nextH };
    };

    updateCanvasSize();
    const observer = new ResizeObserver(updateCanvasSize);
    observer.observe(canvas);
    window.addEventListener("resize", updateCanvasSize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateCanvasSize);
    };
  }, []);

  // Main 60fps simulation & render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const minPaddleY = WALL_PAD + PADDLE_HALF + 2;
    const maxPaddleY = LOGICAL_H - WALL_PAD - PADDLE_HALF - 2;
    const minBallY = WALL_PAD + BALL_R;
    const maxBallY = LOGICAL_H - WALL_PAD - BALL_R;

    const getPointerYForSide = (side: Side): number | null => {
      let latest: number | null = null;
      for (const target of pointersRef.current.values()) {
        if (target.side === side) {
          latest = target.y;
        }
      }
      return latest;
    };

    const handleScore = (scorer: Side) => {
      const sim = simRef.current;
      const cfg = configRef.current;

      if (scorer === "left") {
        sim.p1Score += 1;
      } else {
        sim.p2Score += 1;
      }

      const burstX = scorer === "left" ? LOGICAL_W - 8 : 8;
      const burstAngle = scorer === "left" ? Math.PI : 0;
      const burstColors =
        scorer === "left"
          ? [COLOR_CYAN_BRIGHT, COLOR_CYAN, "#ffffff"]
          : [COLOR_FUCHSIA_BRIGHT, COLOR_FUCHSIA, "#ffffff"];
      spawnSparks(
        sim,
        burstX,
        clamp(sim.ballY, minBallY, maxBallY),
        28,
        burstAngle,
        1.15,
        140,
        440,
        burstColors
      );

      sim.rally = 0;
      sim.trail.length = 0;
      sim.scoreFlashSide = scorer;
      sim.scoreFlashAlpha = 0.42;
      sim.shakeTimer = 0.24;
      sim.shakeIntensity = 6.5;

      const reachedWin =
        sim.p1Score >= cfg.winScore || sim.p2Score >= cfg.winScore;

      if (reachedWin) {
        sim.phase = "finished";
        sim.ballX = LOGICAL_W / 2;
        sim.ballY = LOGICAL_H / 2;
        sim.ballVx = 0;
        sim.ballVy = 0;

        if (!finishedRef.current) {
          finishedRef.current = true;
          const p1Won = sim.p1Score >= cfg.winScore;
          playSound(
            p1Won || cfg.isLocalTwoPlayer ? "win" : "capture",
            cfg.soundEnabled
          );
          saveArcadeHighScore("pong", sim.p1Score);
          const nextHigh = getArcadeHighScore("pong");
          const winnerName = p1Won ? cfg.p1Name : cfg.p2Name;
          const summary = `${winnerName} wins ${Math.max(sim.p1Score, sim.p2Score)}–${Math.min(sim.p1Score, sim.p2Score)} • Best rally: ${sim.bestRally}`;
          cfg.onAction({
            type: "finish",
            score: sim.p1Score,
            opponentScore: sim.p2Score,
            winnerIndex: p1Won ? 0 : 1,
            summary,
          });
          syncHud(nextHigh);
          return;
        }
        syncHud();
        return;
      }

      playSound("capture", cfg.soundEnabled);
      sim.phase = "serving";
      sim.serveTimer = SERVE_DURATION;
      sim.serveDir = scorer === "left" ? 1 : -1;
      sim.ballX = LOGICAL_W / 2;
      sim.ballY = LOGICAL_H / 2;
      sim.ballVx = 0;
      sim.ballVy = 0;
      sim.ballSpeed = BASE_BALL_SPEED;
      sim.lastHitBy = null;
      sim.aiAimOffset = pickAiOffset(cfg.difficulty);
      syncHud();
    };

    const updatePaddles = (dt: number) => {
      const sim = simRef.current;
      const keys = keysRef.current;
      const cfg = configRef.current;

      // Left paddle (Player 1)
      const leftPointerY = getPointerYForSide("left");
      if (leftPointerY !== null) {
        const diff = clamp(leftPointerY, minPaddleY, maxPaddleY) - sim.leftY;
        const maxDragStep = 1400 * dt;
        sim.leftY += clamp(diff, -maxDragStep, maxDragStep);
      } else {
        const up =
          keys.has("KeyW") || (!cfg.isLocalTwoPlayer && keys.has("ArrowUp"));
        const down =
          keys.has("KeyS") || (!cfg.isLocalTwoPlayer && keys.has("ArrowDown"));
        const dir = (down ? 1 : 0) - (up ? 1 : 0);
        sim.leftY = clamp(
          sim.leftY + dir * PLAYER_PADDLE_SPEED * dt,
          minPaddleY,
          maxPaddleY
        );
      }

      // Right paddle (Player 2 or Local AI)
      if (cfg.isLocalTwoPlayer) {
        const rightPointerY = getPointerYForSide("right");
        if (rightPointerY !== null) {
          const diff =
            clamp(rightPointerY, minPaddleY, maxPaddleY) - sim.rightY;
          const maxDragStep = 1400 * dt;
          sim.rightY += clamp(diff, -maxDragStep, maxDragStep);
        } else {
          const up = keys.has("ArrowUp");
          const down = keys.has("ArrowDown");
          const dir = (down ? 1 : 0) - (up ? 1 : 0);
          sim.rightY = clamp(
            sim.rightY + dir * PLAYER_PADDLE_SPEED * dt,
            minPaddleY,
            maxPaddleY
          );
        }
        return;
      }

      // Reactive local AI
      const aiSpeed = AI_SPEED[cfg.difficulty];
      const interceptX = RIGHT_PADDLE_X - BALL_R;
      const incoming = sim.phase === "playing" && sim.ballVx > 0;
      let targetY = sim.rightY;
      let speedScale = 1;

      if (cfg.difficulty === "easy") {
        if (incoming && sim.ballX > 360) {
          targetY = sim.ballY + sim.aiAimOffset;
        } else {
          targetY = LOGICAL_H / 2;
          speedScale = 0.25;
        }
      } else if (cfg.difficulty === "medium") {
        if (incoming) {
          const timeToReach = Math.max(0, (interceptX - sim.ballX) / sim.ballVx);
          targetY =
            predictSingleBounceY(
              sim.ballY,
              sim.ballVy,
              timeToReach,
              minBallY,
              maxBallY
            ) + sim.aiAimOffset;
        } else {
          targetY = LOGICAL_H / 2;
          speedScale = 0.45;
        }
      } else {
        // Hard: exact multi-bounce prediction + subtle edge-aiming when attacking
        if (incoming) {
          const timeToReach = Math.max(0, (interceptX - sim.ballX) / sim.ballVx);
          const landingY = predictMultiBounceY(
            sim.ballY,
            sim.ballVy,
            timeToReach,
            minBallY,
            maxBallY
          );
          const attackSign = sim.leftY < LOGICAL_H / 2 ? -1 : 1;
          const attackOffset = attackSign * 17 + sim.aiAimOffset;
          targetY = landingY + attackOffset;
        } else {
          targetY = LOGICAL_H / 2;
          const distFromCenter = Math.abs(targetY - sim.rightY);
          speedScale = clamp(distFromCenter / 90, 0.2, 0.72);
        }
      }

      const clampedTarget = clamp(targetY, minPaddleY, maxPaddleY);
      const diff = clampedTarget - sim.rightY;
      if (Math.abs(diff) > 2.5) {
        const step = aiSpeed * speedScale * dt;
        sim.rightY = clamp(
          sim.rightY + clamp(diff, -step, step),
          minPaddleY,
          maxPaddleY
        );
      }
    };

    const stepBall = (dt: number) => {
      const sim = simRef.current;
      const cfg = configRef.current;
      const steps = Math.max(1, Math.ceil((sim.ballSpeed * dt) / 6));
      const subDt = dt / steps;

      for (let i = 0; i < steps; i++) {
        sim.ballX += sim.ballVx * subDt;
        sim.ballY += sim.ballVy * subDt;

        // Top & bottom wall bounce
        if (sim.ballY <= minBallY) {
          sim.ballY = minBallY;
          sim.ballVy = Math.abs(sim.ballVy);
          spawnSparks(sim, sim.ballX, WALL_PAD + 1, 8, Math.PI / 2, 1.05, 70, 210, [
            COLOR_VIOLET,
            "#e9d5ff",
            "#ffffff",
          ]);
          playSound("tick", cfg.soundEnabled);
        } else if (sim.ballY >= maxBallY) {
          sim.ballY = maxBallY;
          sim.ballVy = -Math.abs(sim.ballVy);
          spawnSparks(
            sim,
            sim.ballX,
            LOGICAL_H - WALL_PAD - 1,
            8,
            -Math.PI / 2,
            1.05,
            70,
            210,
            [COLOR_VIOLET, "#e9d5ff", "#ffffff"]
          );
          playSound("tick", cfg.soundEnabled);
        }

        // Left paddle collision
        const leftFront = LEFT_PADDLE_X + PADDLE_W;
        if (
          sim.ballVx < 0 &&
          sim.ballX - BALL_R <= leftFront &&
          sim.ballX + BALL_R >= LEFT_PADDLE_X &&
          sim.ballY + BALL_R >= sim.leftY - PADDLE_HALF &&
          sim.ballY - BALL_R <= sim.leftY + PADDLE_HALF
        ) {
          sim.ballX = leftFront + BALL_R;
          const rel = clamp(
            (sim.ballY - sim.leftY) / (PADDLE_HALF + BALL_R * 0.45),
            -1,
            1
          );
          const angle = rel * MAX_BOUNCE_ANGLE;
          sim.rally += 1;
          if (sim.rally > sim.bestRally) sim.bestRally = sim.rally;
          sim.ballSpeed = Math.min(
            MAX_BALL_SPEED,
            sim.ballSpeed * SPEED_MULTIPLIER
          );
          sim.ballVx = Math.cos(angle) * sim.ballSpeed;
          sim.ballVy = Math.sin(angle) * sim.ballSpeed;
          sim.lastHitBy = "left";
          sim.leftFlash = 1;
          sim.leftKick = -5.5;
          sim.aiAimOffset = pickAiOffset(cfg.difficulty);
          if (sim.ballSpeed > 690) {
            sim.shakeTimer = 0.08;
            sim.shakeIntensity = 2.6;
          }
          spawnSparks(sim, leftFront, sim.ballY, 16, angle, 0.72, 110, 340, [
            COLOR_CYAN_BRIGHT,
            COLOR_CYAN,
            "#ffffff",
          ]);
          playSound("tile", cfg.soundEnabled);
          syncHud();
        }

        // Right paddle collision
        if (
          sim.ballVx > 0 &&
          sim.ballX + BALL_R >= RIGHT_PADDLE_X &&
          sim.ballX - BALL_R <= RIGHT_PADDLE_X + PADDLE_W &&
          sim.ballY + BALL_R >= sim.rightY - PADDLE_HALF &&
          sim.ballY - BALL_R <= sim.rightY + PADDLE_HALF
        ) {
          sim.ballX = RIGHT_PADDLE_X - BALL_R;
          const rel = clamp(
            (sim.ballY - sim.rightY) / (PADDLE_HALF + BALL_R * 0.45),
            -1,
            1
          );
          const angle = rel * MAX_BOUNCE_ANGLE;
          sim.rally += 1;
          if (sim.rally > sim.bestRally) sim.bestRally = sim.rally;
          sim.ballSpeed = Math.min(
            MAX_BALL_SPEED,
            sim.ballSpeed * SPEED_MULTIPLIER
          );
          sim.ballVx = -Math.cos(angle) * sim.ballSpeed;
          sim.ballVy = Math.sin(angle) * sim.ballSpeed;
          sim.lastHitBy = "right";
          sim.rightFlash = 1;
          sim.rightKick = 5.5;
          if (sim.ballSpeed > 690) {
            sim.shakeTimer = 0.08;
            sim.shakeIntensity = 2.6;
          }
          spawnSparks(
            sim,
            RIGHT_PADDLE_X,
            sim.ballY,
            16,
            Math.PI - angle,
            0.72,
            110,
            340,
            [COLOR_FUCHSIA_BRIGHT, COLOR_FUCHSIA, "#ffffff"]
          );
          playSound("tile", cfg.soundEnabled);
          syncHud();
        }

        // Scoring bounds
        if (sim.ballX + BALL_R < 0) {
          handleScore("right");
          return;
        }
        if (sim.ballX - BALL_R > LOGICAL_W) {
          handleScore("left");
          return;
        }
      }
    };

    const update = (dt: number) => {
      const sim = simRef.current;
      sim.elapsed += dt;

      // Decay visual FX even while paused/serving
      sim.leftFlash = Math.max(0, sim.leftFlash - dt * 4.5);
      sim.rightFlash = Math.max(0, sim.rightFlash - dt * 4.5);
      sim.leftKick += (0 - sim.leftKick) * Math.min(1, dt * 18);
      sim.rightKick += (0 - sim.rightKick) * Math.min(1, dt * 18);
      sim.scoreFlashAlpha = Math.max(0, sim.scoreFlashAlpha - dt * 1.1);
      sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);

      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          sim.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
      }

      if (sim.phase === "paused" || sim.phase === "finished") {
        return;
      }

      updatePaddles(dt);

      if (sim.phase === "serving") {
        sim.serveTimer -= dt;
        if (sim.serveTimer <= 0) {
          launchServe();
        }
        return;
      }

      // Playing
      const trailColor =
        sim.lastHitBy === "left"
          ? COLOR_CYAN
          : sim.lastHitBy === "right"
            ? COLOR_FUCHSIA
            : COLOR_VIOLET;
      sim.trail.push({ x: sim.ballX, y: sim.ballY, color: trailColor });
      if (sim.trail.length > MAX_TRAIL_POINTS) {
        sim.trail.shift();
      }

      stepBall(dt);
    };

    const render = () => {
      const sim = simRef.current;
      const { w, h } = canvasSizeRef.current;
      ctx.setTransform(w / LOGICAL_W, 0, 0, h / LOGICAL_H, 0, 0);

      // Subtle camera shake
      ctx.save();
      if (sim.shakeTimer > 0) {
        const mag = sim.shakeIntensity * (sim.shakeTimer / 0.24);
        ctx.translate(randomRange(-mag, mag), randomRange(-mag, mag));
      }

      // Deep obsidian-violet arena backdrop
      const bg = ctx.createRadialGradient(
        LOGICAL_W / 2,
        LOGICAL_H * 0.45,
        40,
        LOGICAL_W / 2,
        LOGICAL_H / 2,
        LOGICAL_W * 0.65
      );
      bg.addColorStop(0, "#171130");
      bg.addColorStop(0.55, "#0d091f");
      bg.addColorStop(1, "#060410");
      ctx.fillStyle = bg;
      ctx.fillRect(-10, -10, LOGICAL_W + 20, LOGICAL_H + 20);

      // Ambient side glows
      const leftAmbient = ctx.createLinearGradient(0, 0, 180, 0);
      leftAmbient.addColorStop(0, "rgba(34, 211, 238, 0.09)");
      leftAmbient.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = leftAmbient;
      ctx.fillRect(0, 0, 180, LOGICAL_H);

      const rightAmbient = ctx.createLinearGradient(
        LOGICAL_W - 180,
        0,
        LOGICAL_W,
        0
      );
      rightAmbient.addColorStop(0, "rgba(232, 121, 249, 0)");
      rightAmbient.addColorStop(1, "rgba(232, 121, 249, 0.09)");
      ctx.fillStyle = rightAmbient;
      ctx.fillRect(LOGICAL_W - 180, 0, 180, LOGICAL_H);

      // Faint perspective-free micro grid
      ctx.strokeStyle = "rgba(167, 139, 250, 0.045)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 41; gx < LOGICAL_W; gx += 41) {
        ctx.moveTo(gx, WALL_PAD);
        ctx.lineTo(gx, LOGICAL_H - WALL_PAD);
      }
      for (let gy = 48; gy < LOGICAL_H; gy += 48) {
        ctx.moveTo(0, gy);
        ctx.lineTo(LOGICAL_W, gy);
      }
      ctx.stroke();

      // Top & bottom glowing neon rails
      ctx.save();
      ctx.strokeStyle = "rgba(167, 139, 250, 0.65)";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = COLOR_VIOLET;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, WALL_PAD);
      ctx.lineTo(LOGICAL_W, WALL_PAD);
      ctx.moveTo(0, LOGICAL_H - WALL_PAD);
      ctx.lineTo(LOGICAL_W, LOGICAL_H - WALL_PAD);
      ctx.stroke();
      ctx.restore();

      // Goal-line accent hairlines
      ctx.fillStyle = "rgba(34, 211, 238, 0.35)";
      ctx.fillRect(0, WALL_PAD, 3, LOGICAL_H - WALL_PAD * 2);
      ctx.fillStyle = "rgba(232, 121, 249, 0.35)";
      ctx.fillRect(LOGICAL_W - 3, WALL_PAD, 3, LOGICAL_H - WALL_PAD * 2);

      // Glowing subtle center ring
      const ringPulse =
        sim.phase === "serving"
          ? 0.22 + Math.sin(sim.elapsed * 9) * 0.08
          : 0.14;
      ctx.save();
      ctx.strokeStyle = `rgba(167, 139, 250, ${ringPulse.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.shadowColor = COLOR_VIOLET;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(LOGICAL_W / 2, LOGICAL_H / 2, 66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Inner center ring
      ctx.strokeStyle = "rgba(196, 181, 253, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(LOGICAL_W / 2, LOGICAL_H / 2, 18, 0, Math.PI * 2);
      ctx.stroke();

      // Dashed center line
      ctx.save();
      ctx.strokeStyle = "rgba(196, 181, 253, 0.28)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.moveTo(LOGICAL_W / 2, WALL_PAD + 10);
      ctx.lineTo(LOGICAL_W / 2, LOGICAL_H - WALL_PAD - 10);
      ctx.stroke();
      ctx.restore();

      // Large translucent retro scoreboard numerals
      ctx.save();
      ctx.font =
        '700 92px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillStyle = "rgba(103, 232, 249, 0.18)";
      ctx.shadowColor = COLOR_CYAN;
      ctx.shadowBlur = 18;
      ctx.fillText(String(sim.p1Score), LOGICAL_W / 2 - 122, 112);

      ctx.fillStyle = "rgba(245, 208, 254, 0.18)";
      ctx.shadowColor = COLOR_FUCHSIA;
      ctx.shadowBlur = 18;
      ctx.fillText(String(sim.p2Score), LOGICAL_W / 2 + 122, 112);
      ctx.restore();

      // Score flash wash
      if (sim.scoreFlashAlpha > 0 && sim.scoreFlashSide) {
        const isLeft = sim.scoreFlashSide === "left";
        const flashGrad = ctx.createRadialGradient(
          isLeft ? LOGICAL_W : 0,
          LOGICAL_H / 2,
          20,
          isLeft ? LOGICAL_W : 0,
          LOGICAL_H / 2,
          LOGICAL_W * 0.72
        );
        const rgb = isLeft ? "34, 211, 238" : "232, 121, 249";
        flashGrad.addColorStop(
          0,
          `rgba(${rgb}, ${(sim.scoreFlashAlpha * 0.75).toFixed(3)})`
        );
        flashGrad.addColorStop(
          0.55,
          `rgba(${rgb}, ${(sim.scoreFlashAlpha * 0.25).toFixed(3)})`
        );
        flashGrad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }

      // Draw paddles
      const drawPaddle = (
        x: number,
        centerY: number,
        primary: string,
        bright: string,
        flash: number
      ) => {
        const topY = centerY - PADDLE_HALF;
        ctx.save();
        ctx.shadowColor = flash > 0.1 ? "#ffffff" : primary;
        ctx.shadowBlur = 18 + flash * 16;

        const grad = ctx.createLinearGradient(x, topY, x + PADDLE_W, topY + PADDLE_H);
        grad.addColorStop(0, bright);
        grad.addColorStop(0.5, primary);
        grad.addColorStop(1, bright);
        ctx.fillStyle = grad;
        drawRoundedRect(ctx, x, topY, PADDLE_W, PADDLE_H, 7);
        ctx.fill();

        // Crisp inner core highlight
        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.48 + flash * 0.45).toFixed(3)})`;
        drawRoundedRect(ctx, x + 4.5, topY + 7, 5, PADDLE_H - 14, 2.5);
        ctx.fill();
        ctx.restore();
      };

      drawPaddle(
        LEFT_PADDLE_X + sim.leftKick,
        sim.leftY,
        COLOR_CYAN,
        COLOR_CYAN_BRIGHT,
        sim.leftFlash
      );
      drawPaddle(
        RIGHT_PADDLE_X + sim.rightKick,
        sim.rightY,
        COLOR_FUCHSIA,
        COLOR_FUCHSIA_BRIGHT,
        sim.rightFlash
      );

      // Ball motion trail
      for (let i = 0; i < sim.trail.length; i++) {
        const pt = sim.trail[i];
        const ratio = (i + 1) / sim.trail.length;
        const radius = BALL_R * (0.28 + ratio * 0.68);
        ctx.save();
        ctx.globalAlpha = ratio * ratio * 0.48;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Serve countdown pulse & direction indicator
      if (sim.phase === "serving") {
        const beat = (sim.serveTimer % 0.4) / 0.4; // 1 -> 0
        const pulseR = BALL_R + 8 + (1 - beat) * 42;
        const serveColor = sim.serveDir === 1 ? COLOR_FUCHSIA : COLOR_CYAN;

        ctx.save();
        ctx.strokeStyle = serveColor;
        ctx.globalAlpha = beat * 0.7;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sim.ballX, sim.ballY, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle chevron pointing toward serve direction
        const chevX = sim.ballX + sim.serveDir * (28 + (1 - beat) * 6);
        ctx.globalAlpha = 0.65;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(chevX - sim.serveDir * 7, sim.ballY - 7);
        ctx.lineTo(chevX, sim.ballY);
        ctx.lineTo(chevX - sim.serveDir * 7, sim.ballY + 7);
        ctx.stroke();

        const count = Math.max(1, Math.ceil(sim.serveTimer / 0.4));
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = "#f5f3ff";
        ctx.shadowColor = serveColor;
        ctx.shadowBlur = 12;
        ctx.font =
          '700 20px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(count), sim.ballX, sim.ballY - 38);
        ctx.restore();
      }

      // Glowing ball (hidden once match is finished)
      if (sim.phase !== "finished") {
        const auraColor =
          sim.lastHitBy === "left"
            ? COLOR_CYAN_BRIGHT
            : sim.lastHitBy === "right"
              ? COLOR_FUCHSIA_BRIGHT
              : "#ddd6fe";
        const speedRatio = clamp(
          (sim.ballSpeed - BASE_BALL_SPEED) /
            (MAX_BALL_SPEED - BASE_BALL_SPEED),
          0,
          1
        );

        ctx.save();
        ctx.shadowColor = auraColor;
        ctx.shadowBlur = 18 + speedRatio * 14;
        const ballGrad = ctx.createRadialGradient(
          sim.ballX - 2,
          sim.ballY - 2,
          1,
          sim.ballX,
          sim.ballY,
          BALL_R
        );
        ballGrad.addColorStop(0, "#ffffff");
        ballGrad.addColorStop(0.65, "#f8fafc");
        ballGrad.addColorStop(1, auraColor);
        ctx.fillStyle = ballGrad;
        ctx.beginPath();
        ctx.arc(sim.ballX, sim.ballY, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Impact & goal sparks
      for (let i = 0; i < sim.particles.length; i++) {
        const p = sim.particles[i];
        const alpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Subtle paused veil drawn directly on canvas for crispness
      if (sim.phase === "paused") {
        ctx.fillStyle = "rgba(8, 6, 18, 0.56)";
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = clamp(rawDt, 0, 1 / 30);

      update(dt);
      render();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [launchServe, syncHud]);

  const toLogicalCoords = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pt = toLogicalCoords(e);
    if (!pt) return;
    const side: Side =
      isLocalTwoPlayer && pt.x >= LOGICAL_W / 2 ? "right" : "left";
    pointersRef.current.set(e.pointerId, { side, y: pt.y });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events.
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const existing = pointersRef.current.get(e.pointerId);
    if (!existing) return;
    const pt = toLogicalCoords(e);
    if (!pt) return;
    existing.y = pt.y;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors.
    }
  };

  const difficultyLabel =
    difficulty.charAt(0).toUpperCase() + difficulty.slice(1);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-3 sm:px-6 sm:py-4 gap-2.5 sm:gap-3 select-none">
      {/* HUD Header */}
      <div className="w-full max-w-[820px] grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 rounded-2xl border border-violet-400/20 bg-[#0d0a1e]/80 backdrop-blur-md px-3 py-2 sm:px-4 sm:py-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
        {/* Player 1 */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="w-2.5 h-7 rounded-full bg-cyan-300 shadow-[0_0_12px_#22d3ee] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-cyan-100 truncate">
              {p1Name}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-cyan-300/70">
              {isLocalTwoPlayer ? "Left • P1" : "Player 1"}
            </div>
          </div>
          <span className="ml-auto font-mono text-xl sm:text-2xl font-bold text-cyan-300 tabular-nums drop-shadow-[0_0_10px_rgba(34,211,238,0.6)]">
            {hud.p1Score}
          </span>
        </div>

        {/* Center Target & Rally Badges */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold tracking-wide uppercase bg-violet-500/15 text-violet-200 border border-violet-400/30">
              First to {winScore}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleServeOrPause();
              }}
              disabled={hud.phase === "finished"}
              title={
                hud.phase === "paused"
                  ? "Resume (Space)"
                  : hud.phase === "serving"
                    ? "Serve now (Space)"
                    : "Pause (Space)"
              }
              className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white/8 hover:bg-white/15 border border-white/15 text-violet-100 transition-colors disabled:opacity-40 cursor-pointer"
            >
              {hud.phase === "paused" || hud.phase === "serving" ? (
                <Play className="w-3 h-3 fill-current" />
              ) : (
                <Pause className="w-3 h-3 fill-current" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-mono">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors ${
                hud.rally >= 5
                  ? "bg-amber-400/20 border-amber-300/50 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.28)]"
                  : hud.rally > 0
                    ? "bg-violet-400/15 border-violet-300/30 text-violet-100"
                    : "bg-white/5 border-white/10 text-violet-200/60"
              }`}
            >
              <Flame className="w-3 h-3" />
              Rally {hud.rally}
            </span>
            {hud.bestRally > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 text-violet-300/75">
                Best {hud.bestRally}
              </span>
            )}
            {hud.highScore > 0 && hud.bestRally === 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 text-amber-200/75">
                <Trophy className="w-3 h-3" />
                Best {hud.highScore}
              </span>
            )}
          </div>
        </div>

        {/* Player 2 / AI */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="mr-auto font-mono text-xl sm:text-2xl font-bold text-fuchsia-300 tabular-nums drop-shadow-[0_0_10px_rgba(232,121,249,0.6)]">
            {hud.p2Score}
          </span>
          <div className="min-w-0 text-right">
            <div className="text-xs sm:text-sm font-semibold text-fuchsia-100 truncate">
              {p2Name}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-fuchsia-300/70">
              {isLocalTwoPlayer ? "Right • P2" : `AI • ${difficultyLabel}`}
            </div>
          </div>
          <span className="w-2.5 h-7 rounded-full bg-fuchsia-400 shadow-[0_0_12px_#e879f9] shrink-0" />
        </div>
      </div>

      {/* Responsive Neon Arena Canvas */}
      <div className="w-full max-w-[820px] flex-1 min-h-0 flex items-center justify-center">
        <div
          className="relative rounded-2xl overflow-hidden border border-violet-400/35 shadow-[0_0_45px_rgba(109,40,217,0.32),inset_0_0_30px_rgba(15,10,36,0.9)] bg-[#060410]"
          style={{
            aspectRatio: "820 / 480",
            width: "min(100%, calc(max(240px, 100vh - 13.5rem) * 820 / 480))",
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Neon Pong arena"
            className="block w-full h-full touch-none cursor-ns-resize"
          />

          {/* Paused Overlay */}
          {hud.phase === "paused" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
              <div className="pointer-events-auto flex flex-col items-center gap-3 px-6 py-4 rounded-2xl bg-[#0d0a1f]/90 border border-violet-400/40 backdrop-blur-md shadow-[0_0_35px_rgba(139,92,246,0.35)]">
                <span className="font-mono text-xl sm:text-2xl font-bold tracking-[0.25em] text-violet-100">
                  PAUSED
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    toggleServeOrPause();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 border border-violet-300/50 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Resume Match
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Control Hints */}
      <div className="w-full max-w-[820px] flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-violet-200/75">
        {isLocalTwoPlayer ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_6px_#22d3ee]" />
              <span className="text-cyan-100/90 font-medium">P1:</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
                W
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
                S
              </kbd>
              <span>or drag left</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-fuchsia-400 shadow-[0_0_6px_#e879f9]" />
              <span className="text-fuchsia-100/90 font-medium">P2:</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
                ↓
              </kbd>
              <span>or drag right</span>
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_6px_#22d3ee]" />
            <span>Move:</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
              W
            </kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
              S
            </kbd>
            <span>/</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
              ↑
            </kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
              ↓
            </kbd>
            <span>or drag arena</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/15 font-mono text-[10px] text-white">
            Space
          </kbd>
          <span>Serve / Pause</span>
        </span>
      </div>
    </div>
  );
}
