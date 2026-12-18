"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { AIDifficulty, GameAction, GameBoardProps } from "@/lib/game-engine/types";
import type { ArcadeAction, ArcadeView } from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import { Button } from "@/components/ui/Button";
import { RotateCcw } from "lucide-react";

const W = 880;
const H = 490;
const RAIL = 46;
const LEFT = RAIL;
const RIGHT = W - RAIL;
const TOP = RAIL;
const BOTTOM = H - RAIL;
const MID_X = W / 2;
const MID_Y = H / 2;
const HEAD_X = LEFT + (RIGHT - LEFT) * 0.25;
const FOOT_X = LEFT + (RIGHT - LEFT) * 0.72;

const BALL_R = 11.5;
const POCKET_R = 23;
const SUB_STEPS = 8;
const MAX_DT = 0.033;
const MAX_POWER = 1160;
const MAX_PULL = 135;
const MIN_PULL = 14;
const STOP_SPEED = 7;

const POCKETS = [
  { x: LEFT + 2, y: TOP + 2 },
  { x: MID_X, y: TOP - 5 },
  { x: RIGHT - 2, y: TOP + 2 },
  { x: LEFT + 2, y: BOTTOM - 2 },
  { x: MID_X, y: BOTTOM + 5 },
  { x: RIGHT - 2, y: BOTTOM - 2 },
];

const BALL_COLORS: Record<number, string> = {
  0: "#f8f4e8",
  1: "#eab308",
  2: "#2563eb",
  3: "#dc2626",
  4: "#7c3aed",
  5: "#ea580c",
  6: "#15803d",
  7: "#881337",
  8: "#141418",
  9: "#eab308",
  10: "#2563eb",
  11: "#dc2626",
  12: "#7c3aed",
  13: "#ea580c",
  14: "#15803d",
  15: "#881337",
};

type Group = "solids" | "stripes" | null;
type Phase = "aiming" | "moving" | "ball_in_hand" | "ai_aiming" | "finished";

interface Ball {
  num: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
}

interface PoolState {
  balls: Ball[];
  turn: 0 | 1;
  groups: [Group, Group];
  phase: Phase;
  isBreak: boolean;
  pocketedThisShot: number[];
  firstContact: number | null;
  dragging: boolean;
  aimAngle: number; // direction the cue ball will travel
  pullDist: number;
  hoverX: number;
  hoverY: number;
  aiTimer: number;
  aiAimAngle: number;
  aiPower: number;
  message: string;
  messageTimer: number;
  winner: 0 | 1 | null;
  finishedDispatched: boolean;
  lastSoundTime: number;
  time: number;
}

interface HudSnap {
  turn: 0 | 1;
  groups: [Group, Group];
  phase: Phase;
  solidsLeft: number;
  stripesLeft: number;
  message: string;
  winner: 0 | 1 | null;
  powerPct: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function ballGroup(num: number): Group {
  if (num >= 1 && num <= 7) return "solids";
  if (num >= 9 && num <= 15) return "stripes";
  return null;
}

function createRack(): Ball[] {
  const balls: Ball[] = [{ num: 0, x: HEAD_X, y: MID_Y, vx: 0, vy: 0, pocketed: false }];
  // Standard 5-row triangle: 8 in center (row 2 col 1), 1 solid & 1 stripe in back corners
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 15, 7];
  const spacing = BALL_R * 2 + 0.8;
  const dx = spacing * Math.cos(Math.PI / 6);
  let idx = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const num = order[idx++];
      const x = FOOT_X + row * dx;
      const y = MID_Y + (col - row / 2) * spacing;
      balls.push({ num, x, y, vx: 0, vy: 0, pocketed: false });
    }
  }
  return balls;
}

function createInitialState(): PoolState {
  return {
    balls: createRack(),
    turn: 0,
    groups: [null, null],
    phase: "aiming",
    isBreak: true,
    pocketedThisShot: [],
    firstContact: null,
    dragging: false,
    aimAngle: 0,
    pullDist: 0,
    hoverX: HEAD_X,
    hoverY: MID_Y,
    aiTimer: 0,
    aiAimAngle: 0,
    aiPower: 0,
    message: "Break shot — drag back to aim & release",
    messageTimer: 3.0,
    winner: null,
    finishedDispatched: false,
    lastSoundTime: 0,
    time: 0,
  };
}

function isValidCueSpot(balls: Ball[], x: number, y: number, breakOnly: boolean): boolean {
  const maxX = breakOnly ? HEAD_X : RIGHT - BALL_R - 2;
  if (x < LEFT + BALL_R + 2 || x > maxX || y < TOP + BALL_R + 2 || y > BOTTOM - BALL_R - 2) {
    return false;
  }
  for (const b of balls) {
    if (b.num === 0 || b.pocketed) continue;
    if (Math.hypot(b.x - x, b.y - y) < BALL_R * 2 + 1) return false;
  }
  return true;
}

function findSafeCueSpot(balls: Ball[], breakOnly: boolean): { x: number; y: number } {
  if (isValidCueSpot(balls, HEAD_X, MID_Y, breakOnly)) return { x: HEAD_X, y: MID_Y };
  for (let r = 15; r < 220; r += 14) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      const x = HEAD_X + Math.cos(a) * r;
      const y = MID_Y + Math.sin(a) * r;
      if (isValidCueSpot(balls, x, y, breakOnly)) return { x, y };
    }
  }
  return { x: LEFT + 60, y: MID_Y };
}

function rayFirstHit(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  balls: Ball[]
): { dist: number; ball: Ball | null } {
  let bestDist = 1200;
  let bestBall: Ball | null = null;

  // Cushion bounds
  if (dx < -1e-6) bestDist = Math.min(bestDist, (LEFT + BALL_R - ox) / dx);
  if (dx > 1e-6) bestDist = Math.min(bestDist, (RIGHT - BALL_R - ox) / dx);
  if (dy < -1e-6) bestDist = Math.min(bestDist, (TOP + BALL_R - oy) / dy);
  if (dy > 1e-6) bestDist = Math.min(bestDist, (BOTTOM - BALL_R - oy) / dy);

  const hitR = BALL_R * 2;
  for (const b of balls) {
    if (b.num === 0 || b.pocketed) continue;
    const fx = b.x - ox;
    const fy = b.y - oy;
    const proj = fx * dx + fy * dy;
    if (proj <= 0) continue;
    const perpSq = fx * fx + fy * fy - proj * proj;
    if (perpSq >= hitR * hitR) continue;
    const thc = Math.sqrt(hitR * hitR - perpSq);
    const t = proj - thc;
    if (t > 0 && t < bestDist) {
      bestDist = t;
      bestBall = b;
    }
  }
  return { dist: Math.max(0, bestDist), ball: bestBall };
}

function isSegmentClear(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  balls: Ball[],
  ignoreA: number,
  ignoreB: number
): boolean {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1) return true;
  const minR = BALL_R * 1.95;
  for (const b of balls) {
    if (b.pocketed || b.num === ignoreA || b.num === ignoreB) continue;
    const t = clamp(((b.x - ax) * vx + (b.y - ay) * vy) / lenSq, 0, 1);
    const px = ax + t * vx;
    const py = ay + t * vy;
    if (Math.hypot(b.x - px, b.y - py) < minR) return false;
  }
  return true;
}

function chooseAIShot(state: PoolState, difficulty: AIDifficulty): { angle: number; power: number } {
  const cue = state.balls[0];
  const myGroup = state.groups[state.turn];
  const remainingOwn = state.balls.filter(
    (b) => !b.pocketed && b.num !== 0 && (myGroup ? ballGroup(b.num) === myGroup : b.num !== 8)
  );
  const targets =
    remainingOwn.length > 0
      ? remainingOwn
      : state.balls.filter((b) => !b.pocketed && b.num === 8);

  let bestScore = -Infinity;
  let bestAngle = 0;
  let bestPower = 620;

  for (const t of targets) {
    for (const p of POCKETS) {
      const toPx = p.x - t.x;
      const toPy = p.y - t.y;
      const dTP = Math.hypot(toPx, toPy);
      if (dTP < 1) continue;
      const nx = toPx / dTP;
      const ny = toPy / dTP;
      const ghostX = t.x - nx * BALL_R * 2;
      const ghostY = t.y - ny * BALL_R * 2;
      if (ghostX < LEFT + BALL_R || ghostX > RIGHT - BALL_R || ghostY < TOP + BALL_R || ghostY > BOTTOM - BALL_R) {
        continue;
      }
      const toGx = ghostX - cue.x;
      const toGy = ghostY - cue.y;
      const dCG = Math.hypot(toGx, toGy);
      if (dCG < 1) continue;
      const gx = toGx / dCG;
      const gy = toGy / dCG;
      const cut = gx * nx + gy * ny;
      if (cut < 0.25) continue; // impossible/extreme thin cut

      const clear1 = isSegmentClear(cue.x, cue.y, ghostX, ghostY, state.balls, 0, t.num);
      const clear2 = isSegmentClear(t.x, t.y, p.x, p.y, state.balls, 0, t.num);
      const score = cut * 180 - dCG * 0.12 - dTP * 0.14 + (clear1 ? 140 : -120) + (clear2 ? 140 : -120);
      if (score > bestScore) {
        bestScore = score;
        bestAngle = Math.atan2(gy, gx);
        bestPower = clamp(360 + (dCG + dTP) * 0.58 + (1 - cut) * 200, 420, 980);
      }
    }
  }

  if (bestScore < -50 && targets.length > 0) {
    // Hit directly toward nearest target
    const t = targets[0];
    bestAngle = Math.atan2(t.y - cue.y, t.x - cue.x);
    bestPower = state.isBreak ? 1050 : 620;
  }

  const jitter = difficulty === "easy" ? 0.11 : difficulty === "medium" ? 0.045 : 0.012;
  return {
    angle: bestAngle + (Math.random() - 0.5) * jitter * 2,
    power: clamp(bestPower * (0.94 + Math.random() * 0.12), 340, MAX_POWER),
  };
}

function countGroupLeft(balls: Ball[], group: "solids" | "stripes"): number {
  return balls.filter((b) => !b.pocketed && ballGroup(b.num) === group).length;
}

function drawBall(ctx: CanvasRenderingContext2D, b: Ball): void {
  const color = BALL_COLORS[b.num] ?? "#ffffff";
  const isStripe = b.num >= 9 && b.num <= 15;

  // Shadow
  ctx.beginPath();
  ctx.arc(b.x + 2, b.y + 3, BALL_R, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.clip();

  if (isStripe) {
    ctx.fillStyle = "#f8f4e8";
    ctx.fillRect(b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
    ctx.fillStyle = color;
    ctx.fillRect(b.x - BALL_R, b.y - BALL_R * 0.52, BALL_R * 2, BALL_R * 1.04);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
  }

  // Spherical shading
  const shade = ctx.createRadialGradient(
    b.x - BALL_R * 0.35,
    b.y - BALL_R * 0.38,
    1,
    b.x,
    b.y,
    BALL_R
  );
  shade.addColorStop(0, "rgba(255,255,255,0.48)");
  shade.addColorStop(0.55, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = shade;
  ctx.fillRect(b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
  ctx.restore();

  // Number disc
  if (b.num > 0) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.9, 0, Math.PI * 2);
    ctx.fillStyle = "#faf6ee";
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.font = "800 6.8px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(b.num), b.x, b.y + 0.5);
  }
}

function renderTable(ctx: CanvasRenderingContext2D, state: PoolState, showHints: boolean): void {
  // Mahogany outer frame
  const wood = ctx.createLinearGradient(0, 0, 0, H);
  wood.addColorStop(0, "#5c3317");
  wood.addColorStop(0.5, "#3e210e");
  wood.addColorStop(1, "#2b1609");
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 26);
  ctx.fill();

  // Brass trim
  ctx.strokeStyle = "rgba(217,171,78,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(4, 4, W - 8, H - 8, 22);
  ctx.stroke();

  // Rail diamond sights
  ctx.fillStyle = "#e6bc67";
  for (const frac of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) {
    const x = LEFT + (RIGHT - LEFT) * frac;
    ctx.beginPath();
    ctx.arc(x, RAIL / 2, 2.5, 0, Math.PI * 2);
    ctx.arc(x, H - RAIL / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const frac of [0.25, 0.5, 0.75]) {
    const y = TOP + (BOTTOM - TOP) * frac;
    ctx.beginPath();
    ctx.arc(RAIL / 2, y, 2.5, 0, Math.PI * 2);
    ctx.arc(W - RAIL / 2, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner cushion bevel
  ctx.fillStyle = "#0a3b2a";
  ctx.fillRect(LEFT - 8, TOP - 8, RIGHT - LEFT + 16, BOTTOM - TOP + 16);

  // Tournament emerald baize
  const felt = ctx.createRadialGradient(MID_X, MID_Y, 40, MID_X, MID_Y, 480);
  felt.addColorStop(0, "#15805a");
  felt.addColorStop(0.7, "#0e6143");
  felt.addColorStop(1, "#09422e");
  ctx.fillStyle = felt;
  ctx.fillRect(LEFT, TOP, RIGHT - LEFT, BOTTOM - TOP);

  // Head string & spots
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(HEAD_X, TOP);
  ctx.lineTo(HEAD_X, BOTTOM);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.arc(HEAD_X, MID_Y, 3, 0, Math.PI * 2);
  ctx.arc(FOOT_X, MID_Y, 3, 0, Math.PI * 2);
  ctx.fill();

  // Pockets
  for (const p of POCKETS) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, POCKET_R + 3, 0, Math.PI * 2);
    ctx.fillStyle = "#c99a3e";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, POCKET_R, 0, Math.PI * 2);
    ctx.fillStyle = "#050708";
    ctx.fill();
  }

  // Balls
  for (const b of state.balls) {
    if (!b.pocketed) drawBall(ctx, b);
  }

  // Ball-in-hand ghost
  if (state.phase === "ball_in_hand") {
    const valid = isValidCueSpot(state.balls, state.hoverX, state.hoverY, false);
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(state.hoverX, state.hoverY, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = valid ? "#f8f4e8" : "#ef4444";
    ctx.fill();
    ctx.strokeStyle = valid ? "#fde047" : "#fecaca";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Aiming guideline & cue stick
  const cue = state.balls[0];
  const isHumanAim = state.phase === "aiming" && state.dragging && state.pullDist >= MIN_PULL;
  const isAiAim = state.phase === "ai_aiming" && state.aiTimer < 0.65;
  if (!cue.pocketed && (isHumanAim || isAiAim)) {
    const angle = isHumanAim ? state.aimAngle : state.aiAimAngle;
    const pull = isHumanAim ? state.pullDist : (state.aiPower / MAX_POWER) * MAX_PULL;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    if (showHints && isHumanAim) {
      const hit = rayFirstHit(cue.x, cue.y, dx, dy, state.balls);
      const gx = cue.x + dx * hit.dist;
      const gy = cue.y + dy * hit.dist;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(255,255,255,0.62)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cue.x, cue.y);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ghost cue ball
      ctx.beginPath();
      ctx.arc(gx, gy, BALL_R, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Object ball deflection vector
      if (hit.ball) {
        const tx = hit.ball.x - gx;
        const ty = hit.ball.y - gy;
        const tl = Math.hypot(tx, ty) || 1;
        ctx.strokeStyle = "rgba(253,224,71,0.75)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hit.ball.x, hit.ball.y);
        ctx.lineTo(hit.ball.x + (tx / tl) * 65, hit.ball.y + (ty / tl) * 65);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Cue stick
    const tipDist = BALL_R + 8 + pull * 0.72;
    const buttDist = tipDist + 230;
    const x1 = cue.x - dx * tipDist;
    const y1 = cue.y - dy * tipDist;
    const x2 = cue.x - dx * buttDist;
    const y2 = cue.y - dy * buttDist;
    ctx.save();
    ctx.lineCap = "round";
    const stickGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    stickGrad.addColorStop(0, "#60a5fa"); // chalk tip
    stickGrad.addColorStop(0.03, "#f5e6c8"); // shaft
    stickGrad.addColorStop(0.55, "#c9965b");
    stickGrad.addColorStop(1, "#3b1d0c"); // handle
    ctx.strokeStyle = stickGrad;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle cue pulse when waiting for human drag
  if (!cue.pocketed && state.phase === "aiming" && !state.dragging) {
    const pulse = 0.4 + 0.4 * Math.sin(state.time * 4);
    ctx.beginPath();
    ctx.arc(cue.x, cue.y, BALL_R + 5 + pulse * 3, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse * 0.7})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Transient table message
  if (state.messageTimer > 0 && state.message) {
    const alpha = clamp(state.messageTimer / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
    const tw = ctx.measureText(state.message).width + 28;
    ctx.fillStyle = "rgba(8, 12, 10, 0.82)";
    ctx.beginPath();
    ctx.roundRect(MID_X - tw / 2, TOP + 14, tw, 30, 15);
    ctx.fill();
    ctx.strokeStyle = "rgba(217,171,78,0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f5f0e6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.message, MID_X, TOP + 29);
    ctx.restore();
  }
}

export default function Board(props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const { view, onAction, settings, isLocalMultiplayer } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<PoolState>(createInitialState());

  const onActionRef = useRef(onAction);
  const settingsRef = useRef(settings);
  const localRef = useRef(Boolean(isLocalMultiplayer));
  const diffRef = useRef<AIDifficulty>(view.players[1]?.aiDifficulty ?? "medium");

  useEffect(() => { onActionRef.current = onAction; }, [onAction]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { localRef.current = Boolean(isLocalMultiplayer); }, [isLocalMultiplayer]);
  useEffect(() => { diffRef.current = view.players[1]?.aiDifficulty ?? "medium"; }, [view.players]);

  const [hud, setHud] = useState<HudSnap>({
    turn: 0,
    groups: [null, null],
    phase: "aiming",
    solidsLeft: 7,
    stripesLeft: 7,
    message: "Break shot",
    winner: null,
    powerPct: 0,
  });

  const syncHud = useCallback(() => {
    const s = stateRef.current;
    const solidsLeft = countGroupLeft(s.balls, "solids");
    const stripesLeft = countGroupLeft(s.balls, "stripes");
    const powerPct = s.dragging ? Math.round((clamp(s.pullDist, 0, MAX_PULL) / MAX_PULL) * 100) : 0;
    setHud((prev) => {
      if (
        prev.turn === s.turn &&
        prev.groups[0] === s.groups[0] &&
        prev.phase === s.phase &&
        prev.solidsLeft === solidsLeft &&
        prev.stripesLeft === stripesLeft &&
        prev.winner === s.winner &&
        prev.powerPct === powerPct
      ) {
        return prev;
      }
      return {
        turn: s.turn,
        groups: [s.groups[0], s.groups[1]],
        phase: s.phase,
        solidsLeft,
        stripesLeft,
        message: s.message,
        winner: s.winner,
        powerPct,
      };
    });
  }, []);

  const resetGame = useCallback(() => {
    stateRef.current = createInitialState();
    syncHud();
  }, [syncHud]);

  // Responsive HiDPI canvas sizing
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const update = () => {
      const rect = stage.getBoundingClientRect();
      const aw = rect.width - 8;
      const ah = rect.height - 8;
      if (aw <= 0 || ah <= 0) return;
      const aspect = W / H;
      let cw = aw;
      let ch = cw / aspect;
      if (ch > ah) {
        ch = ah;
        cw = ch * aspect;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.style.width = `${Math.floor(cw)}px`;
      canvas.style.height = `${Math.floor(ch)}px`;
      const pw = Math.round(cw * dpr);
      const ph = Math.round(ch * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(stage);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  // Main 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();

    const finishMatch = (s: PoolState, winner: 0 | 1, reason: string) => {
      s.phase = "finished";
      s.winner = winner;
      s.message = reason;
      s.messageTimer = 99;
      playSound("win", settingsRef.current.soundEnabled);
      if (!s.finishedDispatched) {
        s.finishedDispatched = true;
        const p1Pocketed = s.groups[0] === "solids" ? 7 - countGroupLeft(s.balls, "solids") : s.groups[0] === "stripes" ? 7 - countGroupLeft(s.balls, "stripes") : winner === 0 ? 1 : 0;
        const p2Pocketed = s.groups[1] === "solids" ? 7 - countGroupLeft(s.balls, "solids") : s.groups[1] === "stripes" ? 7 - countGroupLeft(s.balls, "stripes") : winner === 1 ? 1 : 0;
        onActionRef.current({
          type: "finish",
          score: p1Pocketed + (winner === 0 ? 1 : 0),
          opponentScore: p2Pocketed + (winner === 1 ? 1 : 0),
          winnerIndex: winner,
          summary: reason,
        });
      }
    };

    const resolveShot = (s: PoolState) => {
      const shooter = s.turn;
      const opp: 0 | 1 = shooter === 0 ? 1 : 0;
      const scratched = s.pocketedThisShot.includes(0);
      const potted8 = s.pocketedThisShot.includes(8);
      const objectPotted = s.pocketedThisShot.filter((n) => n !== 0 && n !== 8);
      const myGroup = s.groups[shooter];

      const ownClearedBefore8 =
        myGroup !== null && countGroupLeft(s.balls, myGroup) === 0;

      if (potted8) {
        if (scratched || !ownClearedBefore8 || s.isBreak) {
          finishMatch(
            s,
            opp,
            `${shooter === 0 ? "Player 1" : localRef.current ? "Player 2" : "AI"} fouled on the 8-ball!`
          );
        } else {
          finishMatch(
            s,
            shooter,
            `${shooter === 0 ? "You sunk" : localRef.current ? "Player 2 sunk" : "AI sunk"} the 8-ball!`
          );
        }
        return;
      }

      let keepTurn = false;
      if (!s.isBreak && myGroup === null && objectPotted.length > 0 && !scratched) {
        const assigned = ballGroup(objectPotted[0]);
        if (assigned) {
          s.groups[shooter] = assigned;
          s.groups[opp] = assigned === "solids" ? "stripes" : "solids";
          s.message = `${shooter === 0 ? "You take" : localRef.current ? "Player 2 takes" : "AI takes"} ${assigned}!`;
          s.messageTimer = 2.4;
          keepTurn = true;
        }
      } else if (myGroup !== null && objectPotted.some((n) => ballGroup(n) === myGroup) && !scratched) {
        keepTurn = true;
      } else if (s.isBreak && objectPotted.length > 0 && !scratched) {
        keepTurn = true;
      }

      s.isBreak = false;
      const cue = s.balls[0];

      if (scratched) {
        s.turn = opp;
        const spot = findSafeCueSpot(s.balls, false);
        cue.pocketed = false;
        cue.x = spot.x;
        cue.y = spot.y;
        cue.vx = 0;
        cue.vy = 0;
        s.hoverX = spot.x;
        s.hoverY = spot.y;
        s.message = "Scratch! Ball in hand";
        s.messageTimer = 2.4;
        if (opp === 1 && !localRef.current) {
          s.phase = "ai_aiming";
          const shot = chooseAIShot(s, diffRef.current);
          s.aiAimAngle = shot.angle;
          s.aiPower = shot.power;
          s.aiTimer = 1.0;
        } else {
          s.phase = "ball_in_hand";
        }
        return;
      }

      if (!keepTurn) s.turn = opp;
      if (s.turn === 1 && !localRef.current) {
        s.phase = "ai_aiming";
        const shot = chooseAIShot(s, diffRef.current);
        s.aiAimAngle = shot.angle;
        s.aiPower = shot.power;
        s.aiTimer = 1.05;
      } else {
        s.phase = "aiming";
      }
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, MAX_DT);
      last = now;
      const s = stateRef.current;
      s.time += dt;
      if (s.messageTimer > 0 && s.phase !== "finished") {
        s.messageTimer = Math.max(0, s.messageTimer - dt);
      }

      if (s.phase === "ai_aiming") {
        s.aiTimer -= dt;
        if (s.aiTimer <= 0) {
          const cue = s.balls[0];
          cue.vx = Math.cos(s.aiAimAngle) * s.aiPower;
          cue.vy = Math.sin(s.aiAimAngle) * s.aiPower;
          s.pocketedThisShot = [];
          s.firstContact = null;
          s.phase = "moving";
          playSound("piece", settingsRef.current.soundEnabled);
        }
      } else if (s.phase === "moving") {
        const subDt = dt / SUB_STEPS;
        const friction = Math.exp(-1.15 * subDt);
        for (let step = 0; step < SUB_STEPS; step++) {
          for (const b of s.balls) {
            if (b.pocketed) continue;
            b.x += b.vx * subDt;
            b.y += b.vy * subDt;
            b.vx *= friction;
            b.vy *= friction;

            // Pocket check
            let sunk = false;
            for (const p of POCKETS) {
              if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R - 1) {
                b.pocketed = true;
                b.vx = 0;
                b.vy = 0;
                s.pocketedThisShot.push(b.num);
                playSound(b.num === 0 ? "capture" : "tile", settingsRef.current.soundEnabled);
                sunk = true;
                break;
              }
            }
            if (sunk) continue;

            // Rail collisions (skip near side/corner pocket mouths)
            const nearSideX = Math.abs(b.x - MID_X) < POCKET_R - 4;
            const nearCornerY = b.y < TOP + POCKET_R - 4 || b.y > BOTTOM - POCKET_R + 4;
            const nearCornerX = b.x < LEFT + POCKET_R - 4 || b.x > RIGHT - POCKET_R + 4;
            if (!nearCornerY) {
              if (b.x < LEFT + BALL_R) { b.x = LEFT + BALL_R; b.vx = Math.abs(b.vx) * 0.78; }
              if (b.x > RIGHT - BALL_R) { b.x = RIGHT - BALL_R; b.vx = -Math.abs(b.vx) * 0.78; }
            }
            if (!nearSideX && !nearCornerX) {
              if (b.y < TOP + BALL_R) { b.y = TOP + BALL_R; b.vy = Math.abs(b.vy) * 0.78; }
              if (b.y > BOTTOM - BALL_R) { b.y = BOTTOM - BALL_R; b.vy = -Math.abs(b.vy) * 0.78; }
            }
          }

          // Ball-ball elastic collisions
          for (let i = 0; i < s.balls.length; i++) {
            const a = s.balls[i];
            if (a.pocketed) continue;
            for (let j = i + 1; j < s.balls.length; j++) {
              const b = s.balls[j];
              if (b.pocketed) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const distSq = dx * dx + dy * dy;
              const minD = BALL_R * 2;
              if (distSq >= minD * minD || distSq < 1e-8) continue;
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const imp = -(1 + 0.94) * vn * 0.5;
                a.vx -= nx * imp;
                a.vy -= ny * imp;
                b.vx += nx * imp;
                b.vy += ny * imp;
                if (s.firstContact === null && (a.num === 0 || b.num === 0)) {
                  s.firstContact = a.num === 0 ? b.num : a.num;
                }
                if (-vn > 55 && now - s.lastSoundTime > 45) {
                  s.lastSoundTime = now;
                  playSound("chip", settingsRef.current.soundEnabled);
                }
              }
            }
          }
        }

        let anyMoving = false;
        for (const b of s.balls) {
          if (b.pocketed) continue;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp < STOP_SPEED) {
            b.vx = 0;
            b.vy = 0;
          } else {
            anyMoving = true;
          }
        }
        if (!anyMoving) resolveShot(s);
      }

      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      renderTable(ctx, s, settingsRef.current.showHints);
      syncHud();
      raf = window.requestAnimationFrame(frame);
    };

    raf = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(raf);
  }, [syncHud]);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLogical(e);
    const s = stateRef.current;
    if (s.phase === "ball_in_hand") {
      if (isValidCueSpot(s.balls, pt.x, pt.y, false)) {
        s.balls[0].x = pt.x;
        s.balls[0].y = pt.y;
        s.phase = "aiming";
        playSound("tick", settingsRef.current.soundEnabled);
        syncHud();
      }
      return;
    }
    if (s.phase !== "aiming") return;
    s.dragging = true;
    const cue = s.balls[0];
    const dx = cue.x - pt.x;
    const dy = cue.y - pt.y;
    s.aimAngle = Math.atan2(dy, dx);
    s.pullDist = clamp(Math.hypot(dx, dy), 0, MAX_PULL);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLogical(e);
    const s = stateRef.current;
    if (s.phase === "ball_in_hand") {
      s.hoverX = clamp(pt.x, LEFT + BALL_R + 2, RIGHT - BALL_R - 2);
      s.hoverY = clamp(pt.y, TOP + BALL_R + 2, BOTTOM - BALL_R - 2);
      return;
    }
    if (!s.dragging || s.phase !== "aiming") return;
    const cue = s.balls[0];
    const dx = cue.x - pt.x;
    const dy = cue.y - pt.y;
    s.aimAngle = Math.atan2(dy, dx);
    s.pullDist = clamp(Math.hypot(dx, dy), 0, MAX_PULL);
  };

  const onPointerUp = () => {
    const s = stateRef.current;
    if (!s.dragging || s.phase !== "aiming") return;
    s.dragging = false;
    if (s.pullDist < MIN_PULL) {
      s.pullDist = 0;
      return;
    }
    const power = (s.pullDist / MAX_PULL) * MAX_POWER;
    const cue = s.balls[0];
    cue.vx = Math.cos(s.aimAngle) * power;
    cue.vy = Math.sin(s.aimAngle) * power;
    s.pullDist = 0;
    s.pocketedThisShot = [];
    s.firstContact = null;
    s.phase = "moving";
    playSound("piece", settingsRef.current.soundEnabled);
    syncHud();
  };

  const p1Name = view.players[0]?.name ?? "You";
  const p2Name = view.players[1]?.name ?? (isLocalMultiplayer ? "Player 2" : "House AI");

  const statusLabel =
    hud.phase === "finished"
      ? hud.winner === 0
        ? `${p1Name} Wins!`
        : `${p2Name} Wins!`
      : hud.phase === "ai_aiming"
        ? `${p2Name} aiming...`
        : hud.phase === "ball_in_hand"
          ? `${hud.turn === 0 ? p1Name : p2Name} • Place Cue Ball`
          : hud.phase === "moving"
            ? "Rolling..."
            : hud.turn === 0 && p1Name === "You"
              ? "Your Turn"
              : `${hud.turn === 0 ? p1Name : p2Name}'s Turn`;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-3 px-3 py-3 select-none">
      {/* Top HUD */}
      <div className="w-full max-w-[880px] shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-[#0b1812]/90 border border-[#d9ab4e]/30 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-2.5 h-2.5 rounded-full ${hud.turn === 0 && hud.phase !== "finished" ? "bg-[#d9ab4e] shadow-[0_0_8px_#d9ab4e]" : "bg-white/20"}`}
          />
          <div>
            <div className="text-xs font-semibold text-[#f5f0e6]">{p1Name}</div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
              {hud.groups[0] ? `${hud.groups[0]} (${hud.groups[0] === "solids" ? hud.solidsLeft : hud.stripesLeft} left)` : "Open Table"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/8 border border-white/12 text-[#f0c975]">
            {statusLabel}
          </span>
          {hud.powerPct > 0 && (
            <div className="w-20 h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                style={{ width: `${hud.powerPct}%` }}
              />
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={resetGame} className="h-8 px-2 text-xs text-white/70 hover:text-white">
            <RotateCcw className="w-3.5 h-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-2.5 text-right">
          <div>
            <div className="text-xs font-semibold text-[#f5f0e6]">{p2Name}</div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
              {hud.groups[1] ? `${hud.groups[1]} (${hud.groups[1] === "solids" ? hud.solidsLeft : hud.stripesLeft} left)` : "Open Table"}
            </div>
          </div>
          <span
            className={`w-2.5 h-2.5 rounded-full ${hud.turn === 1 && hud.phase !== "finished" ? "bg-[#d9ab4e] shadow-[0_0_8px_#d9ab4e]" : "bg-white/20"}`}
          />
        </div>
      </div>

      {/* Canvas stage */}
      <div ref={stageRef} className="flex-1 min-h-0 w-full max-w-[920px] flex items-center justify-center overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="block rounded-[26px] shadow-[0_24px_60px_rgba(0,0,0,0.65)] cursor-crosshair touch-none"
          aria-label="8-Ball Pool table"
        />
      </div>

      <p className="text-[11px] text-[#9d968a] shrink-0">
        Drag away from the cue ball to aim &amp; set power, then release to shoot.
      </p>
    </div>
  );
}
