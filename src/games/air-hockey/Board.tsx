"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { AIDifficulty, GameAction, GameBoardProps } from "@/lib/game-engine/types";

const LOGICAL_W = 840;
const LOGICAL_H = 500;
const CX = LOGICAL_W / 2;
const CY = LOGICAL_H / 2;

const PAD = 20;
const CORNER_R = 46;
const GOAL_HALF_H = 74;
const GOAL_TOP = CY - GOAL_HALF_H;
const GOAL_BOT = CY + GOAL_HALF_H;

const MALLET_R = 28;
const PUCK_R = 17;

const SUB_STEPS = 6;
const MAX_PUCK_SPEED = 1140;
const MAX_MALLET_SPEED = 1180;
const KEY_MALLET_SPEED = 540;
const PUCK_FRICTION_60HZ = 0.994;
const FACEOFF_DURATION = 1.0;

type Side = "left" | "right";
type SimPhase = "faceoff" | "playing" | "paused" | "finished";

interface Mallet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hitFlash: number;
}

interface TrailPoint {
  x: number;
  y: number;
  speed: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface SimState {
  phase: SimPhase;
  faceoffTimer: number;
  faceoffSide: Side | "center";
  elapsed: number;

  p1Score: number;
  p2Score: number;

  left: Mallet;
  right: Mallet;

  puckX: number;
  puckY: number;
  puckVx: number;
  puckVy: number;
  stuckTimer: number;

  trail: TrailPoint[];
  sparks: Spark[];
  goalFlashAlpha: number;
  goalFlashSide: Side | null;
  shakeTimer: number;
}

interface HudState {
  p1Score: number;
  p2Score: number;
  highScore: number;
  phase: SimPhase;
}

interface PointerTarget {
  side: Side;
  x: number;
  y: number;
}

const AI_TUNING: Record<
  AIDifficulty,
  { speed: number; defendX: number; error: number; aggression: number; predict: number }
> = {
  easy: { speed: 330, defendX: LOGICAL_W - 108, error: 34, aggression: 0.45, predict: 0.08 },
  medium: { speed: 500, defendX: LOGICAL_W - 120, error: 14, aggression: 0.78, predict: 0.18 },
  hard: { speed: 700, defendX: LOGICAL_W - 128, error: 4, aggression: 0.96, predict: 0.3 },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function createInitialSim(): SimState {
  return {
    phase: "faceoff",
    faceoffTimer: 0.75,
    faceoffSide: "center",
    elapsed: 0,
    p1Score: 0,
    p2Score: 0,
    left: { x: 130, y: CY, vx: 0, vy: 0, hitFlash: 0 },
    right: { x: LOGICAL_W - 130, y: CY, vx: 0, vy: 0, hitFlash: 0 },
    puckX: CX,
    puckY: CY,
    puckVx: 0,
    puckVy: 0,
    stuckTimer: 0,
    trail: [],
    sparks: [],
    goalFlashAlpha: 0,
    goalFlashSide: null,
    shakeTimer: 0,
  };
}

function clampToRoundedCorners(
  x: number,
  y: number,
  radius: number,
  vx?: number,
  vy?: number
): { x: number; y: number; vx: number; vy: number; bounced: boolean } {
  let nx = x;
  let ny = y;
  let nvx = vx ?? 0;
  let nvy = vy ?? 0;
  let bounced = false;

  const left = PAD;
  const right = LOGICAL_W - PAD;
  const top = PAD;
  const bot = LOGICAL_H - PAD;
  const maxDist = CORNER_R - radius;

  const corners = [
    { cx: left + CORNER_R, cy: top + CORNER_R, check: nx < left + CORNER_R && ny < top + CORNER_R },
    { cx: right - CORNER_R, cy: top + CORNER_R, check: nx > right - CORNER_R && ny < top + CORNER_R },
    { cx: left + CORNER_R, cy: bot - CORNER_R, check: nx < left + CORNER_R && ny > bot - CORNER_R },
    { cx: right - CORNER_R, cy: bot - CORNER_R, check: nx > right - CORNER_R && ny > bot - CORNER_R },
  ];

  for (const c of corners) {
    if (!c.check) continue;
    const dx = nx - c.cx;
    const dy = ny - c.cy;
    const d = Math.hypot(dx, dy);
    if (d > maxDist && d > 1e-5) {
      const ux = dx / d;
      const uy = dy / d;
      nx = c.cx + ux * maxDist;
      ny = c.cy + uy * maxDist;
      const vn = nvx * ux + nvy * uy;
      if (vn > 0) {
        nvx -= 1.88 * vn * ux;
        nvy -= 1.88 * vn * uy;
        bounced = true;
      }
    }
  }

  return { x: nx, y: ny, vx: nvx, vy: nvy, bounced };
}

function spawnSparks(
  sim: SimState,
  x: number,
  y: number,
  color: string,
  count: number,
  speed: number
) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = speed * (0.35 + Math.random() * 0.75);
    const maxLife = 0.22 + Math.random() * 0.28;
    sim.sparks.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      color,
      size: 2 + Math.random() * 2.8,
      life: maxLife,
      maxLife,
    });
  }
}

function drawRoundedRinkPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawRink(ctx: CanvasRenderingContext2D, sim: SimState) {
  // Outer cabinet dark frame
  ctx.fillStyle = "#040814";
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  const rx = PAD;
  const ry = PAD;
  const rw = LOGICAL_W - PAD * 2;
  const rh = LOGICAL_H - PAD * 2;

  // Ice surface gradient
  ctx.save();
  drawRoundedRinkPath(ctx, rx, ry, rw, rh, CORNER_R);
  const ice = ctx.createRadialGradient(CX, CY, 40, CX, CY, 480);
  ice.addColorStop(0, "#0e1d36");
  ice.addColorStop(0.65, "#091326");
  ice.addColorStop(1, "#050b18");
  ctx.fillStyle = ice;
  ctx.fill();
  ctx.clip();

  // Subtle air-table micro-grid dots
  ctx.fillStyle = "rgba(125, 211, 252, 0.065)";
  for (let gx = rx + 28; gx < rx + rw; gx += 36) {
    for (let gy = ry + 28; gy < ry + rh; gy += 36) {
      ctx.fillRect(gx - 1, gy - 1, 2, 2);
    }
  }

  // Goal flash wash
  if (sim.goalFlashAlpha > 0.01 && sim.goalFlashSide) {
    const color =
      sim.goalFlashSide === "left"
        ? `rgba(34, 211, 238, ${sim.goalFlashAlpha * 0.28})`
        : `rgba(244, 114, 182, ${sim.goalFlashAlpha * 0.28})`;
    ctx.fillStyle = color;
    ctx.fillRect(rx, ry, rw, rh);
  }

  // Center red line
  ctx.strokeStyle = "rgba(244, 63, 94, 0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(CX, ry);
  ctx.lineTo(CX, ry + rh);
  ctx.stroke();

  // Face-off circle & dot
  ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(CX, CY, 70, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(244, 63, 94, 0.65)";
  ctx.beginPath();
  ctx.arc(CX, CY, 7, 0, Math.PI * 2);
  ctx.fill();

  // Subtle offensive zone face-off rings
  ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
  ctx.lineWidth = 2;
  for (const fx of [210, LOGICAL_W - 210]) {
    for (const fy of [130, LOGICAL_H - 130]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 34, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Glowing goal creases
  ctx.save();
  ctx.fillStyle = "rgba(34, 211, 238, 0.08)";
  ctx.strokeStyle = "rgba(34, 211, 238, 0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(rx, CY, GOAL_HALF_H + 8, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(244, 114, 182, 0.08)";
  ctx.strokeStyle = "rgba(244, 114, 182, 0.55)";
  ctx.beginPath();
  ctx.arc(rx + rw, CY, GOAL_HALF_H + 8, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // Recessed goal slots
  ctx.fillStyle = "#02050c";
  ctx.fillRect(0, GOAL_TOP, PAD + 3, GOAL_HALF_H * 2);
  ctx.fillRect(LOGICAL_W - PAD - 3, GOAL_TOP, PAD + 3, GOAL_HALF_H * 2);

  // Outer glowing rink border
  ctx.save();
  drawRoundedRinkPath(ctx, rx, ry, rw, rh, CORNER_R);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.32)";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Carve out goal mouths along the glowing rail
  ctx.fillStyle = "#02050c";
  ctx.fillRect(PAD - 6, GOAL_TOP, 10, GOAL_HALF_H * 2);
  ctx.fillRect(LOGICAL_W - PAD - 4, GOAL_TOP, 10, GOAL_HALF_H * 2);

  // Inner neon goal line strips
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#22d3ee";
  ctx.shadowColor = "#22d3ee";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(PAD, GOAL_TOP);
  ctx.lineTo(PAD, GOAL_BOT);
  ctx.stroke();

  ctx.strokeStyle = "#f472b6";
  ctx.shadowColor = "#f472b6";
  ctx.beginPath();
  ctx.moveTo(LOGICAL_W - PAD, GOAL_TOP);
  ctx.lineTo(LOGICAL_W - PAD, GOAL_BOT);
  ctx.stroke();
  ctx.restore();

  // Goal posts
  const posts = [
    { x: PAD, y: GOAL_TOP, c: "#67e8f9" },
    { x: PAD, y: GOAL_BOT, c: "#67e8f9" },
    { x: LOGICAL_W - PAD, y: GOAL_TOP, c: "#f9a8d4" },
    { x: LOGICAL_W - PAD, y: GOAL_BOT, c: "#f9a8d4" },
  ];
  for (const post of posts) {
    ctx.fillStyle = post.c;
    ctx.beginPath();
    ctx.arc(post.x, post.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMallet(
  ctx: CanvasRenderingContext2D,
  mallet: Mallet,
  primary: string,
  bright: string,
  dark: string
) {
  ctx.save();
  ctx.translate(mallet.x, mallet.y);

  // Drop shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.beginPath();
  ctx.arc(0, 4, MALLET_R + 1, 0, Math.PI * 2);
  ctx.fill();

  // Outer glowing rim
  ctx.shadowColor = primary;
  ctx.shadowBlur = 14 + mallet.hitFlash * 18;
  ctx.fillStyle = dark;
  ctx.strokeStyle = mallet.hitFlash > 0.1 ? "#ffffff" : primary;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, MALLET_R - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner grip ring
  ctx.strokeStyle = bright;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, MALLET_R * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Center knob
  const knob = ctx.createRadialGradient(-3, -3, 2, 0, 0, MALLET_R * 0.42);
  knob.addColorStop(0, bright);
  knob.addColorStop(1, primary);
  ctx.fillStyle = knob;
  ctx.beginPath();
  ctx.arc(0, 0, MALLET_R * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export default function AirHockeyBoard({
  view,
  onAction,
  events,
  settings,
  isLocalMultiplayer = false,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim());
  const keysRef = useRef<Set<string>>(new Set());
  const pointersRef = useRef<Map<number, PointerTarget>>(new Map());
  const finishedRef = useRef(false);
  const highScoreRef = useRef(0);
  const lastHitSoundRef = useRef(0);

  const winScore = Math.max(1, Number(view.config?.winScore) || 7);
  const difficulty: AIDifficulty = view.players[1]?.aiDifficulty ?? "medium";
  const p1Name = view.players[0]?.name ?? "Player 1";
  const p2Name = isLocalMultiplayer
    ? view.players[1]?.name ?? "Player 2"
    : view.players[1]?.name ?? `AI (${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)})`;

  const configRef = useRef({
    winScore,
    difficulty,
    isLocalMultiplayer,
    soundEnabled: settings.soundEnabled,
    viewPhase: view.phase,
    onAction,
    p1Name,
    p2Name,
  });

  useEffect(() => {
    configRef.current = {
      winScore,
      difficulty,
      isLocalMultiplayer,
      soundEnabled: settings.soundEnabled,
      viewPhase: view.phase,
      onAction,
      p1Name,
      p2Name,
    };
  }, [winScore, difficulty, isLocalMultiplayer, settings.soundEnabled, view.phase, onAction, p1Name, p2Name]);

  const [hud, setHud] = useState<HudState>({
    p1Score: 0,
    p2Score: 0,
    highScore: 0,
    phase: "faceoff",
  });

  const syncHud = useCallback((overrideHigh?: number) => {
    const s = simRef.current;
    setHud({
      p1Score: s.p1Score,
      p2Score: s.p2Score,
      highScore: overrideHigh !== undefined ? overrideHigh : highScoreRef.current,
      phase: s.phase,
    });
  }, []);

  useEffect(() => {
    const saved = getArcadeHighScore("air-hockey");
    highScoreRef.current = saved;
    syncHud(saved);
  }, [syncHud]);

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
      simRef.current = createInitialSim();
      finishedRef.current = false;
      keysRef.current.clear();
      pointersRef.current.clear();
      const saved = getArcadeHighScore("air-hockey");
      highScoreRef.current = saved;
      syncHud(saved);
    }
  }, [startEventId, view.phase, syncHud]);

  const togglePause = useCallback(() => {
    const s = simRef.current;
    if (s.phase === "playing") {
      s.phase = "paused";
      playSound("tick", configRef.current.soundEnabled);
      syncHud();
    } else if (s.phase === "paused") {
      s.phase = "playing";
      playSound("tick", configRef.current.soundEnabled);
      syncHud();
    }
  }, [syncHud]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === " "
      ) {
        e.preventDefault();
      }
      if (e.key === "p" || e.key === "P" || e.key === " ") {
        togglePause();
        return;
      }
      keysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [togglePause]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scale = Math.min(rect.width / LOGICAL_W, rect.height / LOGICAL_H);
      const cssW = Math.max(1, Math.floor(LOGICAL_W * scale));
      const cssH = Math.max(1, Math.floor(LOGICAL_H * scale));
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
    };

    resize();
    const obs = new ResizeObserver(resize);
    obs.observe(stage);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const triggerHitSound = (now: number, intensity: number) => {
      if (now - lastHitSoundRef.current < 42) return;
      lastHitSoundRef.current = now;
      playSound(intensity > 520 ? "piece" : "tile", configRef.current.soundEnabled);
    };

    const handleGoal = (scorer: Side) => {
      const sim = simRef.current;
      const cfg = configRef.current;

      if (scorer === "left") sim.p1Score += 1;
      else sim.p2Score += 1;

      sim.goalFlashAlpha = 1;
      sim.goalFlashSide = scorer;
      sim.shakeTimer = 0.28;
      sim.trail = [];
      sim.stuckTimer = 0;

      const burstX = scorer === "left" ? LOGICAL_W - PAD : PAD;
      const burstColor = scorer === "left" ? "#22d3ee" : "#f472b6";
      spawnSparks(sim, burstX, CY, burstColor, 28, 380);
      playSound("win", cfg.soundEnabled);

      if (sim.p1Score >= cfg.winScore || sim.p2Score >= cfg.winScore) {
        sim.phase = "finished";
        sim.puckX = CX;
        sim.puckY = CY;
        sim.puckVx = 0;
        sim.puckVy = 0;
        if (saveArcadeHighScore("air-hockey", sim.p1Score)) {
          highScoreRef.current = sim.p1Score;
        }
        syncHud();
        if (!finishedRef.current && cfg.viewPhase === "playing") {
          finishedRef.current = true;
          const winnerIndex = sim.p1Score > sim.p2Score ? 0 : 1;
          const winnerName = winnerIndex === 0 ? cfg.p1Name : cfg.p2Name;
          cfg.onAction({
            type: "finish",
            score: sim.p1Score,
            opponentScore: sim.p2Score,
            winnerIndex,
            summary: `${winnerName} wins ${sim.p1Score}–${sim.p2Score}!`,
          });
        }
        return;
      }

      sim.phase = "faceoff";
      sim.faceoffTimer = FACEOFF_DURATION;
      sim.faceoffSide = scorer === "left" ? "right" : "left";
      sim.puckX = sim.faceoffSide === "left" ? CX - 95 : CX + 95;
      sim.puckY = CY;
      sim.puckVx = 0;
      sim.puckVy = 0;
      sim.left.x = 130;
      sim.left.y = CY;
      sim.left.vx = 0;
      sim.left.vy = 0;
      sim.right.x = LOGICAL_W - 130;
      sim.right.y = CY;
      sim.right.vx = 0;
      sim.right.vy = 0;
      syncHud();
    };

    const collideMalletPuck = (sim: SimState, m: Mallet, color: string, now: number) => {
      const dx = sim.puckX - m.x;
      const dy = sim.puckY - m.y;
      const minDist = MALLET_R + PUCK_R;
      const d = Math.hypot(dx, dy);
      if (d >= minDist || d < 1e-5) return;

      const nx = dx / d;
      const ny = dy / d;
      const overlap = minDist - d;

      // Push puck cleanly out of mallet
      sim.puckX += nx * overlap * 0.96;
      sim.puckY += ny * overlap * 0.96;

      const rvx = sim.puckVx - m.vx;
      const rvy = sim.puckVy - m.vy;
      const velAlongNormal = rvx * nx + rvy * ny;

      if (velAlongNormal < 0) {
        const restitution = 0.92;
        const j = -(1 + restitution) * velAlongNormal;
        sim.puckVx += j * nx;
        sim.puckVy += j * ny;

        // Add subtle spin/tangential transfer from fast mallet swings
        const tx = -ny;
        const ty = nx;
        const tangentVel = m.vx * tx + m.vy * ty;
        sim.puckVx += tangentVel * 0.14 * tx;
        sim.puckVy += tangentVel * 0.14 * ty;

        // Minimum snappy pop when hit softly
        const speed = Math.hypot(sim.puckVx, sim.puckVy);
        if (speed > MAX_PUCK_SPEED) {
          const s = MAX_PUCK_SPEED / speed;
          sim.puckVx *= s;
          sim.puckVy *= s;
        }

        m.hitFlash = 1;
        const impactX = m.x + nx * MALLET_R;
        const impactY = m.y + ny * MALLET_R;
        spawnSparks(sim, impactX, impactY, color, Math.min(14, 5 + Math.floor(Math.abs(velAlongNormal) / 90)), 220);
        triggerHitSound(now, Math.abs(velAlongNormal));
      }
    };

    const computeAiTarget = (sim: SimState, diff: AIDifficulty): { x: number; y: number; speed: number } => {
      const tune = AI_TUNING[diff];
      const wobbleY = Math.sin(sim.elapsed * 2.7) * tune.error;

      // Predict puck position briefly
      const predX = sim.puckX + sim.puckVx * tune.predict;
      const predY = clamp(sim.puckY + sim.puckVy * tune.predict, PAD + PUCK_R, LOGICAL_H - PAD - PUCK_R);

      // Puck in AI's half (or rapidly entering)
      const incoming = sim.puckX > CX - 20 || (sim.puckVx > 240 && predX > CX - 30);

      if (incoming) {
        // Avoid own-goaling when puck is behind mallet near right wall
        if (sim.puckX > sim.right.x + 8) {
          const offsetY = sim.puckY < CY ? 62 : -62;
          return {
            x: LOGICAL_W - PAD - MALLET_R - 8,
            y: clamp(sim.puckY + offsetY, PAD + MALLET_R, LOGICAL_H - PAD - MALLET_R),
            speed: tune.speed * 1.05,
          };
        }

        // Aim diagonally away from player's mallet on harder difficulties
        const aimBias =
          diff === "hard" ? (sim.left.y > CY ? 10 : -10) : 0;

        const targetX = clamp(
          predX + (1 - tune.aggression) * 28 - tune.aggression * 6,
          CX + MALLET_R + 4,
          LOGICAL_W - PAD - MALLET_R - 14
        );
        return {
          x: targetX,
          y: clamp(predY + aimBias + wobbleY, PAD + MALLET_R, LOGICAL_H - PAD - MALLET_R),
          speed: tune.speed,
        };
      }

      // Defend the goal crease cleanly
      const trackY = CY + (sim.puckY - CY) * (diff === "easy" ? 0.28 : diff === "medium" ? 0.42 : 0.52);
      return {
        x: tune.defendX,
        y: clamp(trackY + wobbleY * 0.5, GOAL_TOP + 12, GOAL_BOT - 12),
        speed: tune.speed * 0.78,
      };
    };

    const update = (dt: number, now: number) => {
      const sim = simRef.current;
      const cfg = configRef.current;

      sim.elapsed += dt;
      sim.left.hitFlash = Math.max(0, sim.left.hitFlash - dt * 5);
      sim.right.hitFlash = Math.max(0, sim.right.hitFlash - dt * 5);
      sim.goalFlashAlpha = Math.max(0, sim.goalFlashAlpha - dt * 2.2);
      sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);

      for (let i = sim.sparks.length - 1; i >= 0; i--) {
        const sp = sim.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= Math.pow(0.92, dt * 60);
        sp.vy *= Math.pow(0.92, dt * 60);
        sp.life -= dt;
        if (sp.life <= 0) sim.sparks.splice(i, 1);
      }

      if (sim.phase === "paused" || sim.phase === "finished") return;

      if (sim.phase === "faceoff") {
        sim.faceoffTimer -= dt;
        if (sim.faceoffTimer <= 0) {
          sim.phase = "playing";
          playSound("tick", cfg.soundEnabled);
          syncHud();
        }
        return;
      }

      // Gather active pointer targets per side
      let leftPtr: PointerTarget | null = null;
      let rightPtr: PointerTarget | null = null;
      pointersRef.current.forEach((pt) => {
        if (pt.side === "left") leftPtr = pt;
        else if (cfg.isLocalMultiplayer) rightPtr = pt;
      });

      const keys = keysRef.current;
      const p1Up = keys.has("w") || (!cfg.isLocalMultiplayer && keys.has("arrowup"));
      const p1Down = keys.has("s") || (!cfg.isLocalMultiplayer && keys.has("arrowdown"));
      const p1Left = keys.has("a") || (!cfg.isLocalMultiplayer && keys.has("arrowleft"));
      const p1Right = keys.has("d") || (!cfg.isLocalMultiplayer && keys.has("arrowright"));

      const p2Up = cfg.isLocalMultiplayer && keys.has("arrowup");
      const p2Down = cfg.isLocalMultiplayer && keys.has("arrowdown");
      const p2Left = cfg.isLocalMultiplayer && keys.has("arrowleft");
      const p2Right = cfg.isLocalMultiplayer && keys.has("arrowright");

      const subDt = dt / SUB_STEPS;
      const friction = Math.pow(PUCK_FRICTION_60HZ, subDt * 60);
      const goalPosts = [
        { x: PAD, y: GOAL_TOP },
        { x: PAD, y: GOAL_BOT },
        { x: LOGICAL_W - PAD, y: GOAL_TOP },
        { x: LOGICAL_W - PAD, y: GOAL_BOT },
      ];

      for (let step = 0; step < SUB_STEPS; step++) {
        // Move Left Mallet
        const oldLx = sim.left.x;
        const oldLy = sim.left.y;
        const lp = leftPtr as PointerTarget | null;
        if (lp) {
          const dx = lp.x - sim.left.x;
          const dy = lp.y - sim.left.y;
          const d = Math.hypot(dx, dy);
          const maxMove = MAX_MALLET_SPEED * subDt;
          if (d <= maxMove) {
            sim.left.x = lp.x;
            sim.left.y = lp.y;
          } else {
            sim.left.x += (dx / d) * maxMove;
            sim.left.y += (dy / d) * maxMove;
          }
        } else {
          const mx = (p1Right ? 1 : 0) - (p1Left ? 1 : 0);
          const my = (p1Down ? 1 : 0) - (p1Up ? 1 : 0);
          const len = Math.hypot(mx, my);
          if (len > 0) {
            sim.left.x += (mx / len) * KEY_MALLET_SPEED * subDt;
            sim.left.y += (my / len) * KEY_MALLET_SPEED * subDt;
          }
        }
        sim.left.x = clamp(sim.left.x, PAD + MALLET_R, CX - MALLET_R);
        sim.left.y = clamp(sim.left.y, PAD + MALLET_R, LOGICAL_H - PAD - MALLET_R);
        const lc = clampToRoundedCorners(sim.left.x, sim.left.y, MALLET_R);
        sim.left.x = lc.x;
        sim.left.y = lc.y;
        sim.left.vx = (sim.left.x - oldLx) / subDt;
        sim.left.vy = (sim.left.y - oldLy) / subDt;

        // Move Right Mallet (P2 or AI)
        const oldRx = sim.right.x;
        const oldRy = sim.right.y;
        const rp = rightPtr as PointerTarget | null;
        if (cfg.isLocalMultiplayer) {
          if (rp) {
            const dx = rp.x - sim.right.x;
            const dy = rp.y - sim.right.y;
            const d = Math.hypot(dx, dy);
            const maxMove = MAX_MALLET_SPEED * subDt;
            if (d <= maxMove) {
              sim.right.x = rp.x;
              sim.right.y = rp.y;
            } else {
              sim.right.x += (dx / d) * maxMove;
              sim.right.y += (dy / d) * maxMove;
            }
          } else {
            const mx = (p2Right ? 1 : 0) - (p2Left ? 1 : 0);
            const my = (p2Down ? 1 : 0) - (p2Up ? 1 : 0);
            const len = Math.hypot(mx, my);
            if (len > 0) {
              sim.right.x += (mx / len) * KEY_MALLET_SPEED * subDt;
              sim.right.y += (my / len) * KEY_MALLET_SPEED * subDt;
            }
          }
        } else {
          const ai = computeAiTarget(sim, cfg.difficulty);
          const dx = ai.x - sim.right.x;
          const dy = ai.y - sim.right.y;
          const d = Math.hypot(dx, dy);
          const maxMove = ai.speed * subDt;
          if (d <= maxMove) {
            sim.right.x = ai.x;
            sim.right.y = ai.y;
          } else {
            sim.right.x += (dx / d) * maxMove;
            sim.right.y += (dy / d) * maxMove;
          }
        }
        sim.right.x = clamp(sim.right.x, CX + MALLET_R, LOGICAL_W - PAD - MALLET_R);
        sim.right.y = clamp(sim.right.y, PAD + MALLET_R, LOGICAL_H - PAD - MALLET_R);
        const rc = clampToRoundedCorners(sim.right.x, sim.right.y, MALLET_R);
        sim.right.x = rc.x;
        sim.right.y = rc.y;
        sim.right.vx = (sim.right.x - oldRx) / subDt;
        sim.right.vy = (sim.right.y - oldRy) / subDt;

        // Move Puck
        sim.puckX += sim.puckVx * subDt;
        sim.puckY += sim.puckVy * subDt;
        sim.puckVx *= friction;
        sim.puckVy *= friction;

        // Mallet collisions
        collideMalletPuck(sim, sim.left, "#22d3ee", now);
        collideMalletPuck(sim, sim.right, "#f472b6", now);

        // Top & bottom walls
        if (sim.puckY < PAD + PUCK_R) {
          sim.puckY = PAD + PUCK_R;
          if (sim.puckVy < 0) {
            sim.puckVy = -sim.puckVy * 0.9;
            spawnSparks(sim, sim.puckX, PAD, "#7dd3fc", 5, 130);
            triggerHitSound(now, Math.abs(sim.puckVy));
          }
        } else if (sim.puckY > LOGICAL_H - PAD - PUCK_R) {
          sim.puckY = LOGICAL_H - PAD - PUCK_R;
          if (sim.puckVy > 0) {
            sim.puckVy = -sim.puckVy * 0.9;
            spawnSparks(sim, sim.puckX, LOGICAL_H - PAD, "#7dd3fc", 5, 130);
            triggerHitSound(now, Math.abs(sim.puckVy));
          }
        }

        // Left & right walls (excluding goal mouth)
        const inGoalMouth = sim.puckY > GOAL_TOP + PUCK_R * 0.25 && sim.puckY < GOAL_BOT - PUCK_R * 0.25;
        if (!inGoalMouth) {
          if (sim.puckX < PAD + PUCK_R) {
            sim.puckX = PAD + PUCK_R;
            if (sim.puckVx < 0) {
              sim.puckVx = -sim.puckVx * 0.9;
              spawnSparks(sim, PAD, sim.puckY, "#7dd3fc", 5, 130);
              triggerHitSound(now, Math.abs(sim.puckVx));
            }
          } else if (sim.puckX > LOGICAL_W - PAD - PUCK_R) {
            sim.puckX = LOGICAL_W - PAD - PUCK_R;
            if (sim.puckVx > 0) {
              sim.puckVx = -sim.puckVx * 0.9;
              spawnSparks(sim, LOGICAL_W - PAD, sim.puckY, "#7dd3fc", 5, 130);
              triggerHitSound(now, Math.abs(sim.puckVx));
            }
          }
        }

        // Rounded corners
        const pc = clampToRoundedCorners(sim.puckX, sim.puckY, PUCK_R, sim.puckVx, sim.puckVy);
        sim.puckX = pc.x;
        sim.puckY = pc.y;
        sim.puckVx = pc.vx;
        sim.puckVy = pc.vy;

        // Goal post circles
        for (const post of goalPosts) {
          const dx = sim.puckX - post.x;
          const dy = sim.puckY - post.y;
          const minD = PUCK_R + 5.5;
          const d = Math.hypot(dx, dy);
          if (d < minD && d > 1e-5) {
            const nx = dx / d;
            const ny = dy / d;
            sim.puckX = post.x + nx * minD;
            sim.puckY = post.y + ny * minD;
            const vn = sim.puckVx * nx + sim.puckVy * ny;
            if (vn < 0) {
              sim.puckVx -= 1.85 * vn * nx;
              sim.puckVy -= 1.85 * vn * ny;
              triggerHitSound(now, Math.abs(vn));
            }
          }
        }

        // Goal scored check
        if (sim.puckX < PAD - PUCK_R * 0.65) {
          handleGoal("right");
          return;
        }
        if (sim.puckX > LOGICAL_W - PAD + PUCK_R * 0.65) {
          handleGoal("left");
          return;
        }
      }

      // Anti-stuck gentle nudge if puck stops dead in a corner
      const puckSpeed = Math.hypot(sim.puckVx, sim.puckVy);
      const nearCorner =
        (sim.puckX < PAD + 68 || sim.puckX > LOGICAL_W - PAD - 68) &&
        (sim.puckY < PAD + 68 || sim.puckY > LOGICAL_H - PAD - 68);
      if (nearCorner && puckSpeed < 24) {
        sim.stuckTimer += dt;
        if (sim.stuckTimer > 0.55) {
          const dx = CX - sim.puckX;
          const dy = CY - sim.puckY;
          const d = Math.hypot(dx, dy) || 1;
          sim.puckVx += (dx / d) * 190;
          sim.puckVy += (dy / d) * 190;
          sim.stuckTimer = 0;
        }
      } else {
        sim.stuckTimer = 0;
      }

      // Record trail
      if (puckSpeed > 65) {
        sim.trail.push({ x: sim.puckX, y: sim.puckY, speed: puckSpeed });
        if (sim.trail.length > 16) sim.trail.shift();
      } else if (sim.trail.length > 0) {
        sim.trail.shift();
      }
    };

    const render = () => {
      const sim = simRef.current;
      const sx = canvas.width / LOGICAL_W;
      const sy = canvas.height / LOGICAL_H;

      ctx.save();
      ctx.setTransform(sx, 0, 0, sy, 0, 0);

      if (sim.shakeTimer > 0) {
        const mag = sim.shakeTimer * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      drawRink(ctx, sim);

      // Puck trail
      for (let i = 0; i < sim.trail.length; i++) {
        const pt = sim.trail[i];
        const ratio = (i + 1) / sim.trail.length;
        ctx.fillStyle = `rgba(250, 204, 21, ${ratio * 0.28})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, PUCK_R * (0.45 + ratio * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      // Puck
      ctx.save();
      ctx.translate(sim.puckX, sim.puckY);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.arc(0, 3, PUCK_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 14;
      const pg = ctx.createRadialGradient(-4, -4, 2, 0, 0, PUCK_R);
      pg.addColorStop(0, "#fef9c3");
      pg.addColorStop(0.55, "#facc15");
      pg.addColorStop(1, "#ca8a04");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Mallets
      drawMallet(ctx, sim.left, "#22d3ee", "#a5f3fc", "#083344");
      drawMallet(ctx, sim.right, "#f472b6", "#fbcfe8", "#500724");

      // Sparks
      for (const sp of sim.sparks) {
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Face-off indicator
      if (sim.phase === "faceoff") {
        const pulse = 0.7 + Math.sin(sim.faceoffTimer * 12) * 0.3;
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse * 0.75})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sim.puckX, sim.puckY, PUCK_R + 10 + sim.faceoffTimer * 18, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#e0f2fe";
        ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText("FACE-OFF", CX, 68);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      update(dt, now);
      render();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [syncHud]);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = toLogical(e);
    const side: Side = isLocalMultiplayer && pos.x >= CX ? "right" : "left";
    pointersRef.current.set(e.pointerId, { side, x: pos.x, y: pos.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const existing = pointersRef.current.get(e.pointerId);
    if (!existing) return;
    const pos = toLogical(e);
    pointersRef.current.set(e.pointerId, { side: existing.side, x: pos.x, y: pos.y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-2.5 sm:px-6 sm:py-3.5 gap-2.5 select-none">
      {/* HUD */}
      <div className="w-full max-w-[840px] grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 rounded-2xl border border-sky-400/25 bg-[#071124]/85 backdrop-blur-md px-3.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-3 h-7 rounded-full bg-cyan-400 shadow-[0_0_12px_#22d3ee] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-cyan-100 truncate">{p1Name}</div>
            <div className="text-[10px] uppercase tracking-wider text-cyan-300/70">Left • P1</div>
          </div>
          <span className="ml-auto font-mono text-2xl font-bold text-cyan-300 tabular-nums">
            {hud.p1Score}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-sky-300/70">First to</div>
            <div className="font-mono text-sm font-bold text-white tabular-nums">{winScore}</div>
          </div>
          <div className="hidden sm:block text-center">
            <div className="text-[10px] uppercase tracking-wider text-amber-300/70 inline-flex items-center gap-0.5">
              <Trophy className="w-2.5 h-2.5" />
              Best
            </div>
            <div className="font-mono text-sm font-bold text-amber-200 tabular-nums">
              {hud.highScore}
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              togglePause();
            }}
            aria-label={hud.phase === "paused" ? "Resume match" : "Pause match"}
            className="p-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/35 text-sky-100 transition-colors cursor-pointer"
          >
            {hud.phase === "paused" ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="mr-auto font-mono text-2xl font-bold text-pink-300 tabular-nums">
            {hud.p2Score}
          </span>
          <div className="min-w-0 text-right">
            <div className="text-xs sm:text-sm font-semibold text-pink-100 truncate">{p2Name}</div>
            <div className="text-[10px] uppercase tracking-wider text-pink-300/70">
              {isLocalMultiplayer ? "Right • P2" : `AI • ${difficulty}`}
            </div>
          </div>
          <span className="w-3 h-7 rounded-full bg-pink-400 shadow-[0_0_12px_#f472b6] shrink-0" />
        </div>
      </div>

      {/* Rink Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
      >
        <div className="relative rounded-2xl overflow-hidden border border-sky-400/40 shadow-[0_0_45px_rgba(14,165,233,0.28)] bg-[#040814]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Neon Air Hockey rink"
            className="block select-none touch-none cursor-none"
          />

          {hud.phase === "paused" && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#030712]/70 backdrop-blur-xs">
              <div className="flex flex-col items-center gap-3 px-6 py-4 rounded-2xl bg-[#081329]/95 border border-sky-400/40 shadow-2xl">
                <span className="font-mono text-xl font-bold tracking-[0.25em] text-sky-100">
                  PAUSED
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    togglePause();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-sky-500/30 hover:bg-sky-500/45 border border-sky-300/50 text-sm font-semibold text-white cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Resume
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Controls Hint */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-sky-200/75">
        {isLocalMultiplayer ? (
          <>
            <span>P1: WASD or drag left half</span>
            <span>P2: Arrows or drag right half</span>
          </>
        ) : (
          <span>Drag left half or use WASD / Arrows</span>
        )}
        <span>Space / P: Pause</span>
      </div>
    </div>
  );
}
