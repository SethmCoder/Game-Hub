"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ticket, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";

const LOGICAL_W = 440;
const LOGICAL_H = 680;
const CX = LOGICAL_W / 2;

const TOTAL_BALLS = 9;
const RAMP_TOP_Y = 268;
const RAMP_BOT_Y = 648;
const LAUNCH_Y = 588;
const RAMP_TOP_HALF_W = 134;
const RAMP_BOT_HALF_W = 166;
const BALL_BASE_R = 13.5;

const MIN_POWER = 0.2;
const MAX_POWER = 1.0;

interface RingDef {
  id: string;
  points: number;
  x: number;
  y: number;
  r: number;
  rim: string;
  fill: string;
  glow: string;
  textY: number;
}

const RINGS: readonly RingDef[] = [
  {
    id: "10",
    points: 10,
    x: CX,
    y: 174,
    r: 92,
    rim: "#d9ab4e",
    fill: "#231710",
    glow: "rgba(217, 171, 78, 0.5)",
    textY: 248,
  },
  {
    id: "20",
    points: 20,
    x: CX,
    y: 160,
    r: 72,
    rim: "#f59e0b",
    fill: "#1f1512",
    glow: "rgba(245, 158, 11, 0.55)",
    textY: 215,
  },
  {
    id: "30",
    points: 30,
    x: CX,
    y: 146,
    r: 53,
    rim: "#fb923c",
    fill: "#1a1314",
    glow: "rgba(251, 146, 60, 0.6)",
    textY: 184,
  },
  {
    id: "40",
    points: 40,
    x: CX,
    y: 132,
    r: 35,
    rim: "#34d399",
    fill: "#111c19",
    glow: "rgba(52, 211, 153, 0.65)",
    textY: 154,
  },
  {
    id: "50",
    points: 50,
    x: CX,
    y: 118,
    r: 20,
    rim: "#fb7185",
    fill: "#260f16",
    glow: "rgba(251, 113, 133, 0.8)",
    textY: 118,
  },
  {
    id: "100-l",
    points: 100,
    x: 110,
    y: 78,
    r: 24,
    rim: "#fde047",
    fill: "#241d08",
    glow: "rgba(253, 224, 71, 0.9)",
    textY: 78,
  },
  {
    id: "100-r",
    points: 100,
    x: LOGICAL_W - 110,
    y: 78,
    r: 24,
    rim: "#fde047",
    fill: "#241d08",
    glow: "rgba(253, 224, 71, 0.9)",
    textY: 78,
  },
];

// Sorted descending so we always score the highest matching ring
const SCORING_RINGS = [...RINGS].sort((a, b) => b.points - a.points);

type BallPhase = "aiming" | "charging" | "rolling" | "airborne" | "scored" | "gameover";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface SimState {
  phase: BallPhase;
  elapsed: number;
  score: number;
  ballsLeft: number;
  lastPoints: number | null;

  aimX: number;
  aimAngle: number; // radians, 0 = straight up
  power: number;
  powerDir: 1 | -1;
  dragMode: boolean;

  ballX: number;
  ballY: number;
  ballZ: number; // height off surface [0..1]
  ballVx: number;
  ballVy: number;
  ballSpin: number;

  flightT: number;
  flightDuration: number;
  flightStartX: number;
  flightStartY: number;
  flightTargetX: number;
  flightTargetY: number;

  scoredTimer: number;
  litRingId: string | null;
  litRingTimer: number;
  ringSinkAlpha: number;

  particles: Particle[];
  popups: FloatingPopup[];
}

interface HudState {
  score: number;
  highScore: number;
  tickets: number;
  ballsLeft: number;
  phase: BallPhase;
  lastPoints: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function rampHalfWidthAt(y: number): number {
  const t = clamp((y - RAMP_TOP_Y) / (RAMP_BOT_Y - RAMP_TOP_Y), 0, 1);
  return RAMP_TOP_HALF_W + (RAMP_BOT_HALF_W - RAMP_TOP_HALF_W) * t;
}

function powerToLandY(power: number): number {
  const t = clamp((power - MIN_POWER) / (MAX_POWER - MIN_POWER), 0, 1);
  // 0.2 -> 236 (10), ~0.74 -> 118 (50), ~0.92 -> 78 (100), 1.0 -> 58
  return 236 - t * 178;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function createInitialSim(): SimState {
  return {
    phase: "aiming",
    elapsed: 0,
    score: 0,
    ballsLeft: TOTAL_BALLS,
    lastPoints: null,
    aimX: CX,
    aimAngle: 0,
    power: 0.45,
    powerDir: 1,
    dragMode: false,
    ballX: CX,
    ballY: LAUNCH_Y,
    ballZ: 0,
    ballVx: 0,
    ballVy: 0,
    ballSpin: 0,
    flightT: 0,
    flightDuration: 0.5,
    flightStartX: CX,
    flightStartY: RAMP_TOP_Y,
    flightTargetX: CX,
    flightTargetY: 140,
    scoredTimer: 0,
    litRingId: null,
    litRingTimer: 0,
    ringSinkAlpha: 1,
    particles: [],
    popups: [],
  };
}

function spawnParticles(sim: SimState, x: number, y: number, color: string, count: number) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 70 + Math.random() * 190;
    const maxLife = 0.35 + Math.random() * 0.35;
    sim.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      color,
      size: 2.2 + Math.random() * 3,
      life: maxLife,
      maxLife,
    });
  }
}

function drawAlley(ctx: CanvasRenderingContext2D, sim: SimState) {
  // Mahogany outer cabinet
  const bg = ctx.createLinearGradient(0, 0, LOGICAL_W, 0);
  bg.addColorStop(0, "#1c0e08");
  bg.addColorStop(0.12, "#2f180e");
  bg.addColorStop(0.5, "#3a1e12");
  bg.addColorStop(0.88, "#2f180e");
  bg.addColorStop(1, "#1c0e08");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Subtle brass marquee studs around top arch
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const angle = Math.PI + t * Math.PI;
    const bx = CX + Math.cos(angle) * 184;
    const by = 205 + Math.sin(angle) * 186;
    if (by < 14 || by > 240) continue;
    const lit = Math.sin(sim.elapsed * 4 + i * 0.9) > -0.2;
    ctx.fillStyle = lit ? "#fde68a" : "#78350f";
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Raised semicircular target pit backboard
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(58, RAMP_TOP_Y + 4);
  ctx.lineTo(58, 130);
  ctx.quadraticCurveTo(58, 22, CX, 22);
  ctx.quadraticCurveTo(LOGICAL_W - 58, 22, LOGICAL_W - 58, 130);
  ctx.lineTo(LOGICAL_W - 58, RAMP_TOP_Y + 4);
  ctx.closePath();

  const pitGrad = ctx.createRadialGradient(CX, 145, 25, CX, 145, 190);
  pitGrad.addColorStop(0, "#243b2c");
  pitGrad.addColorStop(0.65, "#17271d");
  pitGrad.addColorStop(1, "#0d1711");
  ctx.fillStyle = pitGrad;
  ctx.fill();

  ctx.strokeStyle = "#d9ab4e";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Scoring rings
  for (const ring of RINGS) {
    const isLit = sim.litRingId === ring.id && sim.litRingTimer > 0;
    ctx.save();
    ctx.shadowColor = ring.glow;
    ctx.shadowBlur = isLit ? 26 : 8;
    ctx.fillStyle = isLit ? ring.rim : ring.fill;
    ctx.strokeStyle = isLit ? "#ffffff" : ring.rim;
    ctx.lineWidth = ring.points === 100 ? 3.8 : 3;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner bevel ring
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, Math.max(4, ring.r - 4), 0, Math.PI * 2);
    ctx.stroke();

    // Point label
    ctx.fillStyle = isLit ? "#1c1208" : "#fef3c7";
    ctx.font =
      ring.points >= 50
        ? "bold 14px ui-monospace, SFMono-Regular, Menlo, monospace"
        : "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(ring.points), ring.x, ring.textY);
    ctx.restore();
  }

  // Wooden ramp lane (trapezoid)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(CX - RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.lineTo(CX + RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.lineTo(CX + RAMP_BOT_HALF_W, RAMP_BOT_Y);
  ctx.lineTo(CX - RAMP_BOT_HALF_W, RAMP_BOT_Y);
  ctx.closePath();

  const wood = ctx.createLinearGradient(0, RAMP_TOP_Y, 0, RAMP_BOT_Y);
  wood.addColorStop(0, "#7c4a21");
  wood.addColorStop(0.12, "#b5743a");
  wood.addColorStop(0.55, "#c9894c");
  wood.addColorStop(1, "#9a5d29");
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.clip();

  // Perspective wood plank lines
  ctx.strokeStyle = "rgba(62, 30, 10, 0.28)";
  ctx.lineWidth = 1.4;
  const planks = 9;
  for (let i = 1; i < planks; i++) {
    const f = (i / planks) * 2 - 1;
    ctx.beginPath();
    ctx.moveTo(CX + f * RAMP_TOP_HALF_W, RAMP_TOP_Y);
    ctx.lineTo(CX + f * RAMP_BOT_HALF_W, RAMP_BOT_Y);
    ctx.stroke();
  }

  // Subtle gloss sheen down the center
  const sheen = ctx.createLinearGradient(CX - 90, 0, CX + 90, 0);
  sheen.addColorStop(0, "rgba(255, 245, 220, 0)");
  sheen.addColorStop(0.5, "rgba(255, 245, 220, 0.14)");
  sheen.addColorStop(1, "rgba(255, 245, 220, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(CX - 90, RAMP_TOP_Y, 180, RAMP_BOT_Y - RAMP_TOP_Y);

  // Brass center guide chevrons
  ctx.strokeStyle = "rgba(254, 240, 138, 0.34)";
  ctx.lineWidth = 2;
  for (let y = 340; y <= 500; y += 52) {
    ctx.beginPath();
    ctx.moveTo(CX - 14, y + 10);
    ctx.lineTo(CX, y);
    ctx.lineTo(CX + 14, y + 10);
    ctx.stroke();
  }

  // Subtle alignment guides for the twin 100 pockets
  ctx.strokeStyle = "rgba(253, 224, 71, 0.22)";
  ctx.setLineDash([5, 7]);
  ctx.lineWidth = 1.5;
  for (const gx of [110, LOGICAL_W - 110]) {
    ctx.beginPath();
    ctx.moveTo(gx, RAMP_TOP_Y + 8);
    ctx.lineTo(gx, LAUNCH_Y - 22);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Launch foul line
  ctx.strokeStyle = "rgba(120, 30, 18, 0.65)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(CX - RAMP_BOT_HALF_W, LAUNCH_Y);
  ctx.lineTo(CX + RAMP_BOT_HALF_W, LAUNCH_Y);
  ctx.stroke();

  // Ramp launch lip shadow
  const lip = ctx.createLinearGradient(0, RAMP_TOP_Y, 0, RAMP_TOP_Y + 26);
  lip.addColorStop(0, "rgba(20, 10, 4, 0.68)");
  lip.addColorStop(1, "rgba(20, 10, 4, 0)");
  ctx.fillStyle = lip;
  ctx.fillRect(0, RAMP_TOP_Y, LOGICAL_W, 26);

  ctx.restore();

  // Dark bumper rails with brass edge trim
  ctx.save();
  ctx.strokeStyle = "#180b06";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(CX - RAMP_TOP_HALF_W - 2, RAMP_TOP_Y);
  ctx.lineTo(CX - RAMP_BOT_HALF_W - 2, RAMP_BOT_Y);
  ctx.moveTo(CX + RAMP_TOP_HALF_W + 2, RAMP_TOP_Y);
  ctx.lineTo(CX + RAMP_BOT_HALF_W + 2, RAMP_BOT_Y);
  ctx.stroke();

  ctx.strokeStyle = "#d9ab4e";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(CX - RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.lineTo(CX - RAMP_BOT_HALF_W, RAMP_BOT_Y);
  ctx.moveTo(CX + RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.lineTo(CX + RAMP_BOT_HALF_W, RAMP_BOT_Y);
  ctx.stroke();

  // Curved brass ramp lip bar
  ctx.strokeStyle = "#e7be67";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(CX - RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.lineTo(CX + RAMP_TOP_HALF_W, RAMP_TOP_Y);
  ctx.stroke();
  ctx.restore();
}

function drawAimAndPower(ctx: CanvasRenderingContext2D, sim: SimState) {
  if (sim.phase !== "aiming" && sim.phase !== "charging") return;

  const bx = sim.aimX;
  const by = LAUNCH_Y;
  const isCharging = sim.phase === "charging";
  const powerFrac = (sim.power - MIN_POWER) / (MAX_POWER - MIN_POWER);
  const arrowLen = isCharging ? 48 + powerFrac * 96 : 64;

  const dx = Math.sin(sim.aimAngle);
  const dy = -Math.cos(sim.aimAngle);

  // Subtle projected path dashed guide
  ctx.save();
  ctx.strokeStyle = isCharging ? "rgba(254, 240, 138, 0.72)" : "rgba(255, 248, 220, 0.36)";
  ctx.lineWidth = isCharging ? 3 : 2;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(bx, by - BALL_BASE_R - 4);
  ctx.lineTo(bx + dx * arrowLen, by + dy * arrowLen);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrow head
  const tipX = bx + dx * (arrowLen + 6);
  const tipY = by + dy * (arrowLen + 6);
  const angle = Math.atan2(dy, dx);
  ctx.fillStyle = isCharging ? "#fde047" : "rgba(255, 248, 220, 0.65)";
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - Math.cos(angle - 0.52) * 12, tipY - Math.sin(angle - 0.52) * 12);
  ctx.lineTo(tipX - Math.cos(angle + 0.52) * 12, tipY - Math.sin(angle + 0.52) * 12);
  ctx.closePath();
  ctx.fill();

  // Power arc right behind the ball
  const arcR = 32;
  const startA = Math.PI * 0.16;
  const endA = Math.PI * 0.84;

  // Track
  ctx.strokeStyle = "rgba(18, 10, 5, 0.65)";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(bx, by + 6, arcR, startA, endA);
  ctx.stroke();

  // Active power fill
  const fillA = startA + (endA - startA) * (isCharging ? powerFrac : 0.35);
  const arcColor =
    powerFrac > 0.84 ? "#fde047" : powerFrac > 0.6 ? "#fb7185" : powerFrac > 0.38 ? "#34d399" : "#f59e0b";
  ctx.strokeStyle = isCharging ? arcColor : "rgba(217, 171, 78, 0.45)";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(bx, by + 6, arcR, startA, fillA);
  ctx.stroke();

  // Sweet-spot tick marks on arc (50 & 100)
  for (const mark of [
    { frac: (0.74 - MIN_POWER) / 0.8, color: "#fb7185" },
    { frac: (0.92 - MIN_POWER) / 0.8, color: "#fde047" },
  ]) {
    const ma = startA + (endA - startA) * mark.frac;
    ctx.strokeStyle = mark.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(ma) * (arcR - 5), by + 6 + Math.sin(ma) * (arcR - 5));
    ctx.lineTo(bx + Math.cos(ma) * (arcR + 5), by + 6 + Math.sin(ma) * (arcR + 5));
    ctx.stroke();
  }

  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, sim: SimState) {
  if (sim.phase === "gameover") return;

  const perspScale = 0.78 + clamp((sim.ballY - 60) / (LAUNCH_Y - 60), 0, 1) * 0.28;
  const arcScale = 1 + sim.ballZ * 0.46;
  const r = BALL_BASE_R * perspScale * arcScale;
  const liftY = sim.ballZ * 42;

  ctx.save();
  ctx.globalAlpha = sim.ringSinkAlpha;

  // Ground shadow
  ctx.fillStyle = `rgba(0, 0, 0, ${0.42 - sim.ballZ * 0.22})`;
  ctx.beginPath();
  ctx.ellipse(
    sim.ballX + sim.ballZ * 6,
    sim.ballY + 4,
    r * (0.95 - sim.ballZ * 0.15),
    r * 0.65,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Ivory/wood ball body
  const grad = ctx.createRadialGradient(
    sim.ballX - r * 0.34,
    sim.ballY - liftY - r * 0.36,
    r * 0.12,
    sim.ballX,
    sim.ballY - liftY,
    r
  );
  grad.addColorStop(0, "#fffdf7");
  grad.addColorStop(0.55, "#f3e3c3");
  grad.addColorStop(1, "#b89563");

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sim.ballX, sim.ballY - liftY, r, 0, Math.PI * 2);
  ctx.fill();

  // Subtle rotating stripe showing roll
  ctx.save();
  ctx.beginPath();
  ctx.arc(sim.ballX, sim.ballY - liftY, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "rgba(146, 64, 14, 0.25)";
  ctx.lineWidth = 2;
  const stripeOffset = Math.sin(sim.ballSpin) * r * 0.65;
  ctx.beginPath();
  ctx.ellipse(sim.ballX, sim.ballY - liftY + stripeOffset, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Rim stroke
  ctx.strokeStyle = "rgba(120, 74, 30, 0.45)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(sim.ballX, sim.ballY - liftY, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export default function SkeeBallBoard({
  view,
  onAction,
  events,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim());
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const highScoreRef = useRef(0);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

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

  const [hud, setHud] = useState<HudState>({
    score: 0,
    highScore: 0,
    tickets: 0,
    ballsLeft: TOTAL_BALLS,
    phase: "aiming",
    lastPoints: null,
  });

  const syncHud = useCallback((overrideHigh?: number) => {
    const s = simRef.current;
    setHud({
      score: s.score,
      highScore: overrideHigh !== undefined ? overrideHigh : highScoreRef.current,
      tickets: Math.floor(s.score / 10),
      ballsLeft: s.ballsLeft,
      phase: s.phase,
      lastPoints: s.lastPoints,
    });
  }, []);

  useEffect(() => {
    const saved = getArcadeHighScore("skee-ball");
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
      dragStartRef.current = null;
      const saved = getArcadeHighScore("skee-ball");
      highScoreRef.current = saved;
      syncHud(saved);
    }
  }, [startEventId, view.phase, syncHud]);

  const startCharge = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== "aiming" || sim.ballsLeft <= 0) return;
    sim.phase = "charging";
    sim.power = MIN_POWER + 0.05;
    sim.powerDir = 1;
    sim.dragMode = false;
    playSound("tick", propsRef.current.soundEnabled);
    syncHud();
  }, [syncHud]);

  const releaseLaunch = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== "charging") return;

    const power = clamp(sim.power, MIN_POWER, MAX_POWER);
    const rollSpeed = 480 + ((power - MIN_POWER) / (MAX_POWER - MIN_POWER)) * 390;

    sim.phase = "rolling";
    sim.ballX = sim.aimX;
    sim.ballY = LAUNCH_Y;
    sim.ballZ = 0;
    sim.ballVx = Math.sin(sim.aimAngle) * rollSpeed;
    sim.ballVy = -Math.cos(sim.aimAngle) * rollSpeed;
    sim.ringSinkAlpha = 1;
    sim.dragMode = false;
    dragStartRef.current = null;
    playSound("card", propsRef.current.soundEnabled);
    syncHud();
  }, [syncHud]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === " "
      ) {
        e.preventDefault();
      }
      if (e.key === " " && !e.repeat) {
        startCharge();
        return;
      }
      keysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") {
        releaseLaunch();
        return;
      }
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [startCharge, releaseLaunch]);

  // DPR Canvas sizing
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

  // Main 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const update = (dt: number) => {
      const sim = simRef.current;
      const { soundEnabled, viewPhase, onAction: dispatch } = propsRef.current;

      sim.elapsed += dt;
      if (sim.litRingTimer > 0) sim.litRingTimer = Math.max(0, sim.litRingTimer - dt);

      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 120 * dt;
        p.life -= dt;
        if (p.life <= 0) sim.particles.splice(i, 1);
      }
      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.y -= 34 * dt;
        pop.life -= dt;
        if (pop.life <= 0) sim.popups.splice(i, 1);
      }

      const keys = keysRef.current;
      const moveDir =
        (keys.has("arrowright") || keys.has("d") ? 1 : 0) -
        (keys.has("arrowleft") || keys.has("a") ? 1 : 0);

      if (sim.phase === "aiming" || (sim.phase === "charging" && !sim.dragMode)) {
        if (moveDir !== 0) {
          const hw = rampHalfWidthAt(LAUNCH_Y) - BALL_BASE_R - 8;
          sim.aimX = clamp(sim.aimX + moveDir * 230 * dt, CX - hw, CX + hw);
          sim.aimAngle = 0;
        }
        sim.ballX = sim.aimX;
        sim.ballY = LAUNCH_Y;
        sim.ballZ = 0;
      }

      if (sim.phase === "charging" && !sim.dragMode) {
        // Smooth, forgiving oscillating power sweep
        const sweepRate = 0.72;
        sim.power += sim.powerDir * sweepRate * dt;
        if (sim.power >= MAX_POWER) {
          sim.power = MAX_POWER;
          sim.powerDir = -1;
        } else if (sim.power <= MIN_POWER) {
          sim.power = MIN_POWER;
          sim.powerDir = 1;
        }
      } else if (sim.phase === "rolling") {
        sim.ballX += sim.ballVx * dt;
        sim.ballY += sim.ballVy * dt;
        sim.ballSpin += Math.abs(sim.ballVy) * dt * 0.05;

        // Side bumper rail bounce
        const hw = rampHalfWidthAt(sim.ballY) - BALL_BASE_R * 0.9;
        if (sim.ballX < CX - hw) {
          sim.ballX = CX - hw;
          if (sim.ballVx < 0) {
            sim.ballVx = -sim.ballVx * 0.72;
            playSound("piece", soundEnabled);
          }
        } else if (sim.ballX > CX + hw) {
          sim.ballX = CX + hw;
          if (sim.ballVx > 0) {
            sim.ballVx = -sim.ballVx * 0.72;
            playSound("piece", soundEnabled);
          }
        }

        // Launch off the ramp lip into the target pit
        if (sim.ballY <= RAMP_TOP_Y) {
          sim.phase = "airborne";
          sim.flightT = 0;
          const powerFrac = (sim.power - MIN_POWER) / (MAX_POWER - MIN_POWER);
          sim.flightDuration = 0.36 + powerFrac * 0.2;
          sim.flightStartX = sim.ballX;
          sim.flightStartY = RAMP_TOP_Y;
          const targetY = powerToLandY(sim.power);
          const driftX = sim.ballVx * sim.flightDuration * 0.55;
          sim.flightTargetX = clamp(sim.ballX + driftX, 82, LOGICAL_W - 82);
          sim.flightTargetY = clamp(targetY, 54, 248);
          playSound("dice", soundEnabled);
        }
      } else if (sim.phase === "airborne") {
        sim.flightT += dt / sim.flightDuration;
        const t = Math.min(1, sim.flightT);
        sim.ballX = sim.flightStartX + (sim.flightTargetX - sim.flightStartX) * t;
        sim.ballY = sim.flightStartY + (sim.flightTargetY - sim.flightStartY) * t;
        sim.ballZ = 4 * t * (1 - t) * (0.65 + ((sim.power - MIN_POWER) / 0.8) * 0.45);
        sim.ballSpin += dt * 14;

        if (sim.flightT >= 1) {
          sim.ballZ = 0;
          // Evaluate highest scoring ring containing landing position (slight 4px forgiving rim)
          let matched: RingDef | null = null;
          for (const ring of SCORING_RINGS) {
            const d = Math.hypot(sim.ballX - ring.x, sim.ballY - ring.y);
            if (d <= ring.r + 4) {
              matched = ring;
              break;
            }
          }

          let pts = 0;
          if (matched) {
            pts = matched.points;
            sim.litRingId = matched.id;
            sim.litRingTimer = 0.85;
            spawnParticles(
              sim,
              sim.ballX,
              sim.ballY,
              matched.rim,
              matched.points >= 50 ? 22 : 12
            );
          } else {
            // Outer pit fallback (just like real Skee-Ball catching in 10 trough)
            pts = 10;
            sim.litRingId = "10";
            sim.litRingTimer = 0.55;
            spawnParticles(sim, sim.ballX, sim.ballY, "#d9ab4e", 8);
          }

          sim.score += pts;
          sim.lastPoints = pts;
          sim.ballsLeft -= 1;
          sim.phase = "scored";
          sim.scoredTimer = 0.62;

          const popupColor = pts === 100 ? "#fde047" : pts >= 40 ? "#fb7185" : "#fef3c7";
          sim.popups.push({
            x: sim.ballX,
            y: sim.ballY - 12,
            text: pts >= 50 ? `+${pts}!` : `+${pts}`,
            color: popupColor,
            life: 0.95,
            maxLife: 0.95,
          });

          if (pts === 100) playSound("win", soundEnabled);
          else if (pts >= 30) playSound("chip", soundEnabled);
          else playSound("piece", soundEnabled);

          if (sim.score > highScoreRef.current) {
            highScoreRef.current = sim.score;
          }
          syncHud();
        }
      } else if (sim.phase === "scored") {
        sim.scoredTimer -= dt;
        sim.ringSinkAlpha = clamp(sim.scoredTimer / 0.45, 0, 1);

        if (sim.scoredTimer <= 0) {
          if (sim.ballsLeft <= 0) {
            sim.phase = "gameover";
            if (saveArcadeHighScore("skee-ball", sim.score)) {
              highScoreRef.current = sim.score;
            }
            syncHud();
            if (!finishedRef.current && viewPhase === "playing") {
              finishedRef.current = true;
              const tickets = Math.floor(sim.score / 10);
              dispatch({
                type: "finish",
                score: sim.score,
                winnerIndex: 0,
                summary: `Scored ${sim.score} pts • Won ${tickets} tickets!`,
              });
            }
          } else {
            sim.phase = "aiming";
            sim.aimAngle = 0;
            sim.ballX = sim.aimX;
            sim.ballY = LAUNCH_Y;
            sim.ballZ = 0;
            sim.ringSinkAlpha = 1;
            syncHud();
          }
        }
      }
    };

    const render = () => {
      const sim = simRef.current;
      const sx = canvas.width / LOGICAL_W;
      const sy = canvas.height / LOGICAL_H;

      ctx.save();
      ctx.setTransform(sx, 0, 0, sy, 0, 0);

      drawAlley(ctx, sim);
      drawAimAndPower(ctx, sim);
      drawBall(ctx, sim);

      // Particles
      for (const p of sim.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating score popups
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 22px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (const pop of sim.popups) {
        ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.fillStyle = "#000000";
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      update(dt);
      render();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [syncHud]);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    const pos = toLogical(e);

    if (sim.phase === "aiming") {
      const hw = rampHalfWidthAt(LAUNCH_Y) - BALL_BASE_R - 8;
      sim.aimX = clamp(pos.x, CX - hw, CX + hw);
      sim.aimAngle = 0;
      return;
    }

    if (sim.phase === "charging" && dragStartRef.current) {
      const dy = pos.y - dragStartRef.current.y;
      const dx = pos.x - dragStartRef.current.x;
      if (dy > 18) {
        sim.dragMode = true;
        sim.power = clamp(MIN_POWER + (dy / 135) * (MAX_POWER - MIN_POWER), MIN_POWER, MAX_POWER);
        sim.aimAngle = clamp(-dx * 0.0024, -0.22, 0.22);
      } else if (!sim.dragMode) {
        const hw = rampHalfWidthAt(LAUNCH_Y) - BALL_BASE_R - 8;
        sim.aimX = clamp(pos.x, CX - hw, CX + hw);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = toLogical(e);
    const sim = simRef.current;
    if (sim.phase === "aiming") {
      const hw = rampHalfWidthAt(LAUNCH_Y) - BALL_BASE_R - 8;
      sim.aimX = clamp(pos.x, CX - hw, CX + hw);
      sim.aimAngle = 0;
    }
    dragStartRef.current = pos;
    startCharge();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    releaseLaunch();
  };

  const nudgeAim = (delta: number) => {
    const sim = simRef.current;
    if (sim.phase !== "aiming") return;
    const hw = rampHalfWidthAt(LAUNCH_Y) - BALL_BASE_R - 8;
    sim.aimX = clamp(sim.aimX + delta, CX - hw, CX + hw);
    sim.aimAngle = 0;
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-2.5 sm:px-5 sm:py-3 gap-2 select-none">
      {/* HUD */}
      <div className="w-full max-w-[440px] flex items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-[#1e120a]/90 backdrop-blur-md px-3.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3.5">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-300/75">Score</div>
            <div className="font-mono text-xl font-bold text-amber-200 tabular-nums leading-tight">
              {hud.score}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-300/75 inline-flex items-center gap-1">
              <Ticket className="w-3 h-3 text-yellow-300" />
              Tickets
            </div>
            <div className="font-mono text-xl font-bold text-yellow-300 tabular-nums leading-tight">
              {hud.tickets}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-300/75 inline-flex items-center gap-1">
              <Trophy className="w-3 h-3 text-amber-400" />
              Best
            </div>
            <div className="font-mono text-lg font-bold text-amber-100/90 tabular-nums leading-tight">
              {hud.highScore}
            </div>
          </div>
        </div>

        {/* Ball Rack */}
        <div className="flex flex-col items-end gap-1">
          <span className="text-[10px] uppercase tracking-wider text-amber-200/70">
            Balls: {hud.ballsLeft}/{TOTAL_BALLS}
          </span>
          <div className="flex items-center gap-1">
            {Array.from({ length: TOTAL_BALLS }).map((_, i) => (
              <span
                key={i}
                className={
                  i < hud.ballsLeft
                    ? "w-2.5 h-2.5 rounded-full bg-gradient-to-br from-amber-50 to-amber-300 border border-amber-700/60 shadow-xs"
                    : "w-2.5 h-2.5 rounded-full bg-amber-950/70 border border-amber-800/40"
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* Alley Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
      >
        <div className="relative rounded-2xl overflow-hidden border-2 border-amber-500/45 shadow-[0_0_40px_rgba(217,119,6,0.28)] bg-[#1c0e08]">
          <canvas
            ref={canvasRef}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Parlor Skee-Ball alley"
            className="block select-none touch-none cursor-crosshair"
          />
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="w-full max-w-[440px] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => nudgeAim(-18)}
            aria-label="Aim left"
            className="p-2 rounded-xl bg-amber-950/80 hover:bg-amber-900/80 border border-amber-400/30 text-amber-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => nudgeAim(18)}
            aria-label="Aim right"
            className="p-2 rounded-xl bg-amber-950/80 hover:bg-amber-900/80 border border-amber-400/30 text-amber-100 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            startCharge();
          }}
          onPointerUp={releaseLaunch}
          onPointerLeave={() => {
            if (simRef.current.phase === "charging") releaseLaunch();
          }}
          disabled={hud.phase !== "aiming" && hud.phase !== "charging"}
          className="flex-1 py-2 px-4 rounded-xl font-semibold text-sm bg-gradient-to-b from-amber-400 to-amber-600 hover:from-amber-300 hover:to-amber-500 active:scale-[0.98] disabled:opacity-50 text-amber-950 shadow-[0_4px_16px_rgba(245,158,11,0.35)] transition-all cursor-pointer touch-none"
        >
          {hud.phase === "charging" ? "Release to Roll!" : "Hold to Launch (Space)"}
        </button>
      </div>

      <div className="text-[11px] text-amber-200/70 text-center">
        Move mouse or ←/→ to aim • Hold pointer/Space (or drag back) &amp; release
      </div>
    </div>
  );
}
