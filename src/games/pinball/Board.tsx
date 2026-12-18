"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import type { ArcadeAction, ArcadeView } from "@/lib/game-engine/arcade";
import { getArcadeHighScore, saveArcadeHighScore } from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import { Button } from "@/components/ui/Button";
import { Layers, Pause, Play, RotateCcw, Sparkles, Trophy, Unlock, Zap } from "lucide-react";
import {
  DEFAULT_TABLE_ID,
  PINBALL_TABLES,
  createDefaultProgress,
  evaluatePinballUnlocks,
  getPinballTable,
  loadPinballProgress,
  savePinballProgress,
  type BumperOrbit,
  type PinballProgress,
  type PinballTableDef,
  type PinballTableId,
} from "./tables";
import { TableSelectModal } from "./TableSelectModal";

// ============================================================================
// Constants & Playfield Geometry (420 x 700 logical coordinates)
// ============================================================================

const W = 420;
const H = 700;

const SUB_STEPS = 8;
const MAX_DT = 0.033;

const BALL_R = 9.5;

const LEFT_WALL = 16;
const RIGHT_WALL = 404;
const DIVIDER_X = 370;
const PLAY_CX = (LEFT_WALL + DIVIDER_X) / 2; // 193
const SHOOTER_CX = (DIVIDER_X + RIGHT_WALL) / 2; // 387

// Semicircular upper arch matching LEFT_WALL and RIGHT_WALL smoothly
const ARCH_CX = 210;
const ARCH_CY = 208;
const ARCH_R = 194; // 210 - 194 = 16, 210 + 194 = 404, top = 14
// Where x = DIVIDER_X intersects the arch
const GATE_TOP_Y = ARCH_CY - Math.sqrt(ARCH_R * ARCH_R - (DIVIDER_X - ARCH_CX) ** 2); // ~106.7
const DIVIDER_TOP_Y = 210;

// Plunger geometry
const PLUNGER_REST_Y = 648;
const PLUNGER_MAX_PULL = 36;
const SHOOTER_FLOOR_Y = 686;

// Flippers (length comes from active table definition)
const FLIP_R_PIVOT = 9;
const FLIP_R_TIP = 5.5;
const FLIP_REST_OFFSET = (28 * Math.PI) / 180;
const FLIP_ACTIVE_OFFSET = (-30 * Math.PI) / 180;
const FLIP_UP_SPEED = 25; // rad/s
const FLIP_DOWN_SPEED = 14; // rad/s

const DRAIN_Y = 715;
const NUDGE_COOLDOWN = 0.75;
const NUDGE_DECAY_SEC = 5.0;
const STUCK_SPEED_THRESHOLD = 8;
const STUCK_TIME_THRESHOLD = 2.0;

// ============================================================================
// Types
// ============================================================================

interface Vec2 {
  x: number;
  y: number;
}

interface WallSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  radius: number;
  restitution: number;
  color: string;
  glow?: string;
}

interface Flipper {
  side: "left" | "right";
  px: number;
  py: number;
  length: number;
  rPivot: number;
  rTip: number;
  restAngle: number;
  activeAngle: number;
  angle: number;
  omega: number;
}

interface PopBumper {
  x: number;
  y: number;
  r: number;
  color: string;
  coreColor: string;
  kickSpeed?: number;
  orbit?: BumperOrbit;
  pulse: number;
}

interface KickPost {
  x: number;
  y: number;
  r: number;
  color: string;
  kickSpeed: number;
  points: number;
  label?: string;
  pulse: number;
}

interface Slingshot {
  // Active kicker edge is A -> C; B is outer corner
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  kickNx: number;
  kickNy: number;
  color: string;
  flash: number;
}

interface RolloverLane {
  label: string;
  x: number;
  y: number;
  r: number;
  lit: boolean;
  wasInside: boolean;
  pulse: number;
  color: string;
}

interface DropTarget {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  up: boolean;
  flash: number;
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

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface Banner {
  title: string;
  subtitle?: string;
  life: number;
  maxLife: number;
  color: string;
}

interface InputState {
  left: boolean;
  right: boolean;
  launch: boolean;
}

interface PinballState {
  table: PinballTableDef;
  walls: WallSegment[];
  chevron: [WallSegment, WallSegment] | null;
  ball: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    trail: Vec2[];
  };
  inPlayfield: boolean;
  gateAnim: number; // 0 = open, 1 = closed
  plungerCharge: number;
  wasCharging: boolean;
  plungerKick: number;
  flippers: [Flipper, Flipper];
  bumpers: PopBumper[];
  posts: KickPost[];
  slingshots: Slingshot[];
  rollovers: RolloverLane[];
  rolloverResetTimer: number;
  dropTargets: DropTarget[];
  dropTargetResetTimer: number;
  rightDropTargets: DropTarget[];
  rightDropTargetResetTimer: number;
  chevronFlash: number;
  particles: Particle[];
  rings: ShockRing[];
  popups: FloatingText[];
  banner: Banner | null;
  score: number;
  best: number;
  ballNum: number;
  multiplier: number;
  maxMultiplierReached: number;
  paused: boolean;
  gameOver: boolean;
  finishedDispatched: boolean;
  nudgeCooldown: number;
  nudgeWarnings: number;
  nudgeDecayTimer: number;
  tilted: boolean;
  stuckTimer: number;
  shake: number;
  time: number;
  input: InputState;
}

interface HudSnapshot {
  score: number;
  best: number;
  ballNum: number;
  multiplier: number;
  paused: boolean;
  gameOver: boolean;
  inShooter: boolean;
  nudgeReady: boolean;
  nudgeWarnings: number;
  tilted: boolean;
}

// ============================================================================
// Static Playfield Walls
// ============================================================================

function buildStaticWalls(table: PinballTableDef): WallSegment[] {
  const p = table.palette;
  const walls: WallSegment[] = [
    // Left outer vertical wall
    {
      ax: LEFT_WALL,
      ay: ARCH_CY,
      bx: LEFT_WALL,
      by: table.hasOutlanes ? 618 : 553,
      radius: 3,
      restitution: 0.45,
      color: p.wallColor,
    },
    // Right outer vertical wall (shooter lane)
    {
      ax: RIGHT_WALL,
      ay: ARCH_CY,
      bx: RIGHT_WALL,
      by: SHOOTER_FLOOR_Y,
      radius: 3,
      restitution: 0.3,
      color: p.wallColor,
    },
    // Shooter lane divider wall
    {
      ax: DIVIDER_X,
      ay: DIVIDER_TOP_Y,
      bx: DIVIDER_X,
      by: SHOOTER_FLOOR_Y,
      radius: 3.5,
      restitution: 0.45,
      color: p.dividerColor,
    },
    ...(table.hasOutlanes
      ? [
          // Open side outlanes: steep outer drain chutes + raised inlane guide rails
          { ax: LEFT_WALL, ay: 618, bx: 98, by: H + 12, radius: 2.5, restitution: 0.25, color: "#ef4444" },
          { ax: DIVIDER_X, ay: 618, bx: 288, by: H + 12, radius: 2.5, restitution: 0.25, color: "#ef4444" },
          { ax: 48, ay: 512, bx: 48, by: 566, radius: 2.5, restitution: 0.5, color: p.leftAccent, glow: p.leftAccent },
          { ax: 48, ay: 566, bx: 107, by: 607, radius: 2.5, restitution: 0.25, color: p.leftAccent, glow: p.leftAccent },
          { ax: 338, ay: 512, bx: 338, by: 566, radius: 2.5, restitution: 0.5, color: p.rightAccent, glow: p.rightAccent },
          { ax: 338, ay: 566, bx: 279, by: 607, radius: 2.5, restitution: 0.25, color: p.rightAccent, glow: p.rightAccent },
        ]
      : [
          // Closed tapered inlane aprons (glide onto flippers)
          { ax: LEFT_WALL, ay: 553, bx: 107, by: 607, radius: 2.5, restitution: 0.25, color: p.leftAccent, glow: p.leftAccent },
          { ax: DIVIDER_X, ay: 553, bx: 279, by: 607, radius: 2.5, restitution: 0.25, color: p.rightAccent, glow: p.rightAccent },
          { ax: LEFT_WALL, ay: 560, bx: 120, by: H + 10, radius: 2, restitution: 0.2, color: p.drainGuideColor },
          { ax: DIVIDER_X, ay: 560, bx: 266, by: H + 10, radius: 2, restitution: 0.2, color: p.drainGuideColor },
        ]),
    // Left drop-target backing ledge (prevents ball slipping behind targets)
    {
      ax: LEFT_WALL,
      ay: 244,
      bx: 25,
      by: 262,
      radius: 2.5,
      restitution: 0.5,
      color: p.targetBacking,
    },
    {
      ax: 25,
      ay: 262,
      bx: 35,
      by: 374,
      radius: 2.5,
      restitution: 0.5,
      color: p.targetBackDim,
    },
    {
      ax: 35,
      ay: 374,
      bx: LEFT_WALL,
      by: 398,
      radius: 2.5,
      restitution: 0.5,
      color: p.targetBacking,
    },
    // Top rollover lane divider fins (4 fins -> 3 lanes centered at 157, 193, 229)
    { ax: 139, ay: 86, bx: 139, by: 132, radius: 3.5, restitution: 0.5, color: p.finColor },
    { ax: 175, ay: 86, bx: 175, by: 132, radius: 3.5, restitution: 0.5, color: p.finColor },
    { ax: 211, ay: 86, bx: 211, by: 132, radius: 3.5, restitution: 0.5, color: p.finColor },
    { ax: 247, ay: 86, bx: 247, by: 132, radius: 3.5, restitution: 0.5, color: p.finColor },
  ];

  // Optional right drop-target backing ledge (Inferno Vault / Clockwork / Apex)
  if (table.hasRightDropBank) {
    walls.push(
      { ax: DIVIDER_X, ay: 274, bx: 357, by: 290, radius: 2.5, restitution: 0.5, color: p.targetBacking },
      { ax: 357, ay: 290, bx: 357, by: 362, radius: 2.5, restitution: 0.5, color: p.targetBackDim },
      { ax: 357, ay: 362, bx: DIVIDER_X, by: 378, radius: 2.5, restitution: 0.5, color: p.targetBacking }
    );
  }

  // Optional angled deflector baffles (Cryo Outlanes, etc.)
  for (const bf of table.baffles) {
    walls.push({
      ax: bf.ax,
      ay: bf.ay,
      bx: bf.bx,
      by: bf.by,
      radius: 3.5,
      restitution: bf.restitution ?? 0.85,
      color: bf.color,
      glow: bf.color,
    });
  }
  return walls;
}

function buildRightChevron(table: PinballTableDef): [WallSegment, WallSegment] | null {
  if (table.hasRightDropBank) return null;
  const c = table.palette.chevronColor;
  return [
    { ax: DIVIDER_X, ay: 288, bx: 352, by: 326, radius: 3.5, restitution: 0.85, color: c },
    { ax: 352, ay: 326, bx: DIVIDER_X, by: 364, radius: 3.5, restitution: 0.85, color: c },
  ];
}

// Deterministic background star positions for Cosmic Zero-G
const COSMIC_STARS: { x: number; y: number; r: number; phase: number }[] = Array.from(
  { length: 42 },
  (_, i) => ({
    x: 24 + ((i * 73 + 19) % 336),
    y: 54 + ((i * 131 + 41) % 520),
    r: 0.8 + ((i * 17) % 3) * 0.55,
    phase: i * 1.1,
  })
);

// ============================================================================
// State Factory
// ============================================================================

function makeDropTargets(): DropTarget[] {
  return [
    { ax: 28.5, ay: 268, bx: 31.1, by: 296, up: true, flash: 0 },
    { ax: 31.8, ay: 304, bx: 34.4, by: 332, up: true, flash: 0 },
    { ax: 35.1, ay: 340, bx: 37.7, by: 368, up: true, flash: 0 },
  ];
}

function makeRightDropTargets(table: PinballTableDef): DropTarget[] {
  if (!table.hasRightDropBank) return [];
  return [
    { ax: 352.5, ay: 294, bx: 352.5, by: 322, up: true, flash: 0 },
    { ax: 352.5, ay: 330, bx: 352.5, by: 358, up: true, flash: 0 },
  ];
}

function makeRollovers(table: PinballTableDef): RolloverLane[] {
  return [
    { label: table.rolloverLabels[0], x: 157, y: 109, r: 14, lit: false, wasInside: false, pulse: 0, color: table.rolloverColors[0] },
    { label: table.rolloverLabels[1], x: 193, y: 109, r: 14, lit: false, wasInside: false, pulse: 0, color: table.rolloverColors[1] },
    { label: table.rolloverLabels[2], x: 229, y: 109, r: 14, lit: false, wasInside: false, pulse: 0, color: table.rolloverColors[2] },
  ];
}

function createInitialState(best: number, table: PinballTableDef = getPinballTable(DEFAULT_TABLE_ID)): PinballState {
  const leftFlipper: Flipper = {
    side: "left",
    px: PLAY_CX - 78, // 115
    py: 616,
    length: table.flipperLength,
    rPivot: FLIP_R_PIVOT,
    rTip: FLIP_R_TIP,
    restAngle: FLIP_REST_OFFSET,
    activeAngle: FLIP_ACTIVE_OFFSET,
    angle: FLIP_REST_OFFSET,
    omega: 0,
  };
  const rightFlipper: Flipper = {
    side: "right",
    px: PLAY_CX + 78, // 271
    py: 616,
    length: table.flipperLength,
    rPivot: FLIP_R_PIVOT,
    rTip: FLIP_R_TIP,
    restAngle: Math.PI - FLIP_REST_OFFSET,
    activeAngle: Math.PI - FLIP_ACTIVE_OFFSET,
    angle: Math.PI - FLIP_REST_OFFSET,
    omega: 0,
  };

  // Precompute slingshot outward normals for A -> C kicker edge (shifted inward when outlanes are open)
  const slAx = table.hasOutlanes ? 78 : 54;
  const slAy = table.hasOutlanes ? 458 : 452;
  const slBy = table.hasOutlanes ? 530 : 532;
  const slCx = table.hasOutlanes ? 116 : 104;
  const slCy = table.hasOutlanes ? 560 : 566;
  const leftDx = slCx - slAx;
  const leftDy = slCy - slAy;
  const leftLen = Math.hypot(leftDx, leftDy);

  const slingshots: Slingshot[] = [
    {
      ax: slAx,
      ay: slAy,
      bx: slAx,
      by: slBy,
      cx: slCx,
      cy: slCy,
      kickNx: leftDy / leftLen,
      kickNy: -leftDx / leftLen,
      color: table.palette.leftAccent,
      flash: 0,
    },
    {
      ax: PLAY_CX * 2 - slAx,
      ay: slAy,
      bx: PLAY_CX * 2 - slAx,
      by: slBy,
      cx: PLAY_CX * 2 - slCx,
      cy: slCy,
      kickNx: -leftDy / leftLen,
      kickNy: -leftDx / leftLen,
      color: table.palette.rightAccent,
      flash: 0,
    },
  ];

  return {
    table,
    walls: buildStaticWalls(table),
    chevron: buildRightChevron(table),
    ball: {
      x: SHOOTER_CX,
      y: PLUNGER_REST_Y - BALL_R - 1,
      vx: 0,
      vy: 0,
      trail: [],
    },
    inPlayfield: false,
    gateAnim: 0,
    plungerCharge: 0,
    wasCharging: false,
    plungerKick: 0,
    flippers: [leftFlipper, rightFlipper],
    bumpers: table.bumpers.map((b) => ({ ...b, pulse: 0 })),
    posts: table.posts.map((p) => ({ ...p, pulse: 0 })),
    slingshots,
    rollovers: makeRollovers(table),
    rolloverResetTimer: 0,
    dropTargets: makeDropTargets(),
    dropTargetResetTimer: 0,
    rightDropTargets: makeRightDropTargets(table),
    rightDropTargetResetTimer: 0,
    chevronFlash: 0,
    particles: [],
    rings: [],
    popups: [],
    banner: {
      title: table.name.toUpperCase(),
      subtitle: "BALL 1 • HOLD SPACE TO LAUNCH",
      life: 2.4,
      maxLife: 2.4,
      color: table.palette.hudAccent,
    },
    score: 0,
    best,
    ballNum: 1,
    multiplier: 1,
    maxMultiplierReached: 1,
    paused: false,
    gameOver: false,
    finishedDispatched: false,
    nudgeCooldown: 0,
    nudgeWarnings: 0,
    nudgeDecayTimer: 0,
    tilted: false,
    stuckTimer: 0,
    shake: 0,
    time: 0,
    input: { left: false, right: false, launch: false },
  };
}

// ============================================================================
// Physics Helpers
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isBallInShooter(state: PinballState): boolean {
  return !state.inPlayfield && state.ball.x > 362 && state.ball.y > 580;
}

function collideSegment(
  ball: PinballState["ball"],
  ax: number,
  ay: number,
  bx: number,
  by: number,
  segR: number,
  restitution: number
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return false;
  const t = clamp(((ball.x - ax) * abx + (ball.y - ay) * aby) / lenSq, 0, 1);
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const distSq = dx * dx + dy * dy;
  const minDist = BALL_R + segR;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  let nx: number;
  let ny: number;
  if (dist > 1e-6) {
    nx = dx / dist;
    ny = dy / dist;
  } else {
    const len = Math.sqrt(lenSq);
    nx = -aby / len;
    ny = abx / len;
  }

  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const impulse = -(1 + restitution) * vn;
    ball.vx += nx * impulse;
    ball.vy += ny * impulse;
  }
  return true;
}

function collideFlipper(ball: PinballState["ball"], f: Flipper): boolean {
  const cosA = Math.cos(f.angle);
  const sinA = Math.sin(f.angle);
  const abx = cosA * f.length;
  const aby = sinA * f.length;
  const lenSq = f.length * f.length;

  const t = clamp(((ball.x - f.px) * abx + (ball.y - f.py) * aby) / lenSq, 0, 1);
  const cx = f.px + t * abx;
  const cy = f.py + t * aby;
  const rFlip = f.rPivot + (f.rTip - f.rPivot) * t;

  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const distSq = dx * dx + dy * dy;
  const minDist = BALL_R + rFlip;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-6 ? dx / dist : 0;
  const ny = dist > 1e-6 ? dy / dist : -1;

  // Separate ball out of flipper capsule
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  // Surface linear velocity from angular velocity omega (2D cross: w x r)
  const rx = cx - f.px;
  const ry = cy - f.py;
  const surfVx = -f.omega * ry;
  const surfVy = f.omega * rx;

  const relVx = ball.vx - surfVx;
  const relVy = ball.vy - surfVy;
  const vn = relVx * nx + relVy * ny;

  if (vn < 0) {
    const swinging = Math.abs(f.omega) > 1.5;
    const restitution = swinging ? 0.5 : 0.3;
    const j = -(1 + restitution) * vn;
    ball.vx += nx * j;
    ball.vy += ny * j;

    // Gentle tangential grip so resting flippers can cradle and aim
    const tx = -ny;
    const ty = nx;
    const vt = relVx * tx + relVy * ty;
    const grip = swinging ? 0.06 : 0.14;
    ball.vx -= tx * vt * grip;
    ball.vy -= ty * vt * grip;

    return swinging && -vn > 90;
  }
  return false;
}

function spawnSparks(
  state: PinballState,
  x: number,
  y: number,
  color: string,
  count: number,
  speedMin = 80,
  speedMax = 290
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = 0.24 + Math.random() * 0.26;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: maxLife,
      maxLife,
      size: 1.8 + Math.random() * 2.4,
      color: i % 3 === 0 ? "#ffffff" : color,
    });
  }
}

function spawnRing(
  state: PinballState,
  x: number,
  y: number,
  r: number,
  maxR: number,
  color: string
): void {
  state.rings.push({ x, y, r, maxR, life: 0.28, maxLife: 0.28, color });
}

function spawnPopup(
  state: PinballState,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1
): void {
  state.popups.push({
    x: clamp(x, 48, DIVIDER_X - 42),
    y: clamp(y, 50, H - 60),
    vy: -48,
    text,
    color,
    life: 0.9,
    maxLife: 0.9,
    scale,
  });
}

function addScore(state: PinballState, points: number): void {
  state.score += points;
  if (state.score > state.best) {
    state.best = state.score;
  }
}

function resetBallToShooter(state: PinballState): void {
  state.ball.x = SHOOTER_CX;
  state.ball.y = PLUNGER_REST_Y - BALL_R - 1;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.trail = [];
  state.inPlayfield = false;
  state.plungerCharge = 0;
  state.wasCharging = false;
  state.stuckTimer = 0;
  for (const lane of state.rollovers) {
    lane.wasInside = false;
  }
}

// ============================================================================
// Physics Step
// ============================================================================

function stepSimulation(
  state: PinballState,
  dt: number,
  soundEnabled: boolean,
  onGameOver: (score: number) => void
): void {
  state.time += dt;

  // Decay visual timers even while paused? Only when active so pause truly freezes.
  if (state.paused || state.gameOver) return;

  if (state.nudgeCooldown > 0) state.nudgeCooldown = Math.max(0, state.nudgeCooldown - dt);
  if (state.nudgeWarnings > 0 && !state.tilted) {
    state.nudgeDecayTimer += dt;
    if (state.nudgeDecayTimer >= NUDGE_DECAY_SEC) {
      state.nudgeDecayTimer = 0;
      state.nudgeWarnings = Math.max(0, state.nudgeWarnings - 1);
    }
  }
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 28);
  if (state.plungerKick > 0) state.plungerKick = Math.max(0, state.plungerKick - dt * 6.5);
  if (state.chevronFlash > 0) state.chevronFlash = Math.max(0, state.chevronFlash - dt * 5);

  // Smooth gate animation
  const gateTarget = state.inPlayfield ? 1 : 0;
  state.gateAnim += (gateTarget - state.gateAnim) * Math.min(1, dt * 16);

  // Bumper / post / slingshot / rollover / target decay
  const table = state.table;
  const pal = table.palette;
  for (const b of state.bumpers) {
    if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - dt * 5.8);
  }
  for (const post of state.posts) {
    if (post.pulse > 0) post.pulse = Math.max(0, post.pulse - dt * 6);
  }
  for (const s of state.slingshots) {
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 6);
  }
  for (const r of state.rollovers) {
    if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - dt * 4);
  }
  for (const t of state.dropTargets) {
    if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 5);
  }
  for (const t of state.rightDropTargets) {
    if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 5);
  }

  // Delayed rollover reset after completing P-A-R
  if (state.rolloverResetTimer > 0) {
    state.rolloverResetTimer -= dt;
    if (state.rolloverResetTimer <= 0) {
      for (const r of state.rollovers) {
        r.lit = false;
        r.pulse = 0.5;
      }
    }
  }

  // Delayed drop target bank raise
  if (state.dropTargetResetTimer > 0) {
    state.dropTargetResetTimer -= dt;
    if (state.dropTargetResetTimer <= 0) {
      // Wait if ball is right on top of the targets
      const nearBank = state.ball.x < 52 && state.ball.y > 255 && state.ball.y < 380;
      if (!nearBank) {
        for (const t of state.dropTargets) {
          t.up = true;
          t.flash = 0.85;
        }
        playSound("tick", soundEnabled);
      } else {
        state.dropTargetResetTimer = 0.15;
      }
    }
  }

  // Delayed right drop target bank raise (Inferno Vault)
  if (state.rightDropTargetResetTimer > 0) {
    state.rightDropTargetResetTimer -= dt;
    if (state.rightDropTargetResetTimer <= 0) {
      const nearRight = state.ball.x > 332 && state.ball.y > 280 && state.ball.y < 372;
      if (!nearRight) {
        for (const t of state.rightDropTargets) {
          t.up = true;
          t.flash = 0.85;
        }
        playSound("tick", soundEnabled);
      } else {
        state.rightDropTargetResetTimer = 0.15;
      }
    }
  }

  // Plunger charge & release
  const readyToLaunch = isBallInShooter(state);
  if (state.input.launch && readyToLaunch) {
    state.plungerCharge = Math.min(1, state.plungerCharge + dt * 1.15);
    state.wasCharging = true;
  } else if (state.wasCharging && !state.input.launch) {
    if (readyToLaunch) {
      const charge = Math.max(0.08, state.plungerCharge);
      const jitter = (Math.random() - 0.5) * 38;
      const minLaunch = Math.sqrt(2 * table.gravity * 520);
      const launchSpeed = clamp(minLaunch + charge * 360 + jitter, minLaunch * 0.92, table.maxSpeed);
      state.ball.vy = -launchSpeed;
      state.ball.vx = (Math.random() - 0.5) * 16;
      state.plungerKick = 1;
      state.shake = Math.max(state.shake, 2.5);
      spawnSparks(state, SHOOTER_CX, PLUNGER_REST_Y + charge * PLUNGER_MAX_PULL - 4, "#fbbf24", 12, 60, 220);
      playSound("piece", soundEnabled);
    }
    state.plungerCharge = 0;
    state.wasCharging = false;
  } else if (!readyToLaunch) {
    state.plungerCharge = Math.max(0, state.plungerCharge - dt * 5);
    if (!state.input.launch) state.wasCharging = false;
  }

  const plungerY =
    PLUNGER_REST_Y + state.plungerCharge * PLUNGER_MAX_PULL - Math.sin(state.plungerKick * Math.PI) * 5;

  // Sub-stepped physics loop
  const subDt = dt / SUB_STEPS;
  const damping = Math.exp(-table.airDamping * subDt);
  const maxSpeed = table.maxSpeed;
  const ball = state.ball;

  // Update moving / orbiting bumpers smoothly
  for (const b of state.bumpers) {
    if (b.orbit) {
      const ang = state.time * b.orbit.speed + b.orbit.phase;
      b.x = b.orbit.cx + Math.cos(ang) * b.orbit.rx;
      b.y = b.orbit.cy + Math.sin(ang) * b.orbit.ry;
    }
  }

  let flipperHitThisFrame = false;
  let bumperHitThisFrame = false;
  let postHitThisFrame = false;
  let slingHitThisFrame = false;

  for (let step = 0; step < SUB_STEPS; step++) {
    // Update flippers and compute instantaneous angular velocity (disabled when TILTED!)
    for (const f of state.flippers) {
      const held = !state.tilted && (f.side === "left" ? state.input.left : state.input.right);
      const target = held ? f.activeAngle : f.restAngle;
      const prev = f.angle;
      const diff = target - prev;
      const movingUp =
        (f.side === "left" && diff < 0) || (f.side === "right" && diff > 0);
      const maxDelta = (movingUp ? FLIP_UP_SPEED : FLIP_DOWN_SPEED) * subDt;
      if (Math.abs(diff) <= maxDelta) {
        f.angle = target;
      } else {
        f.angle = prev + Math.sign(diff) * maxDelta;
      }
      f.omega = (f.angle - prev) / subDt;
    }

    // Integrate ball
    ball.vy += table.gravity * subDt;

    // Optional mid-field gravity vortex (Black Hole & Obsidian Apex)
    if (table.vortex && state.inPlayfield) {
      const vx = table.vortex.x - ball.x;
      const vy = table.vortex.y - ball.y;
      const dist = Math.hypot(vx, vy);
      if (dist > table.vortex.coreR && dist < table.vortex.radius) {
        const falloff = 1 - dist / table.vortex.radius;
        const nx = vx / dist;
        const ny = vy / dist;
        ball.vx += (nx * table.vortex.strength - ny * table.vortex.swirl) * falloff * subDt;
        ball.vy += (ny * table.vortex.strength + nx * table.vortex.swirl) * falloff * subDt;
      } else if (dist <= table.vortex.coreR && dist > 1e-4) {
        // Slingshot eject so ball never stalls in the center
        const nx = -vx / dist;
        const ny = -vy / dist;
        ball.vx = nx * 520 - ny * 260;
        ball.vy = ny * 520 + nx * 260;
      }
    }

    ball.vx *= damping;
    ball.vy *= damping;

    const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
    if (speedSq > maxSpeed * maxSpeed) {
      const scale = maxSpeed / Math.sqrt(speedSq);
      ball.vx *= scale;
      ball.vy *= scale;
    }

    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;

    // 1. Upper semicircular arch (analytical for buttery-smooth orbiting)
    if (ball.y <= ARCH_CY) {
      const dx = ball.x - ARCH_CX;
      const dy = ball.y - ARCH_CY;
      const dist = Math.hypot(dx, dy);
      const maxDist = ARCH_R - BALL_R - 2;
      if (dist > maxDist && dist > 1e-6) {
        const nx = -dx / dist; // inward normal
        const ny = -dy / dist;
        ball.x += nx * (dist - maxDist);
        ball.y += ny * (dist - maxDist);
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          // Low restitution while glancing along the arch so launched balls hug smoothly
          const speed = Math.hypot(ball.vx, ball.vy);
          const glancing = speed > 1 ? Math.abs(vn) / speed : 1;
          const restitution = !state.inPlayfield || glancing < 0.45 ? 0.06 : 0.42;
          const impulse = -(1 + restitution) * vn;
          ball.vx += nx * impulse;
          ball.vy += ny * impulse;
        }
      }
    }

    // 2. Check one-way shooter gate trigger (356 ensures 1.5px clearance from gate radius 3 at x=370)
    if (!state.inPlayfield && ball.x < 356 && ball.y < 360) {
      state.inPlayfield = true;
    }
    if (state.inPlayfield) {
      collideSegment(ball, DIVIDER_X, GATE_TOP_Y, DIVIDER_X, DIVIDER_TOP_Y, 3, 0.5);
    }

    // 3. Drop targets (left wall — checked before static backing wall so fast shots always register)
    for (const target of state.dropTargets) {
      if (!target.up) continue;
      if (collideSegment(ball, target.ax, target.ay, target.bx, target.by, 4, 0.72)) {
        target.up = false;
        target.flash = 1;
        const mx = (target.ax + target.bx) / 2;
        const my = (target.ay + target.by) / 2;
        const pts = table.dropTargetPoints * state.multiplier;
        addScore(state, pts);
        spawnSparks(state, mx + 6, my, pal.targetColor, 12, 90, 270);
        spawnPopup(state, mx + 36, my, `+${pts}`, pal.targetSoft, 1.0);
        state.shake = Math.max(state.shake, 2.0);
        playSound("tile", soundEnabled);

        if (state.dropTargets.every((d) => !d.up)) {
          const leveledUp = state.multiplier < table.maxMultiplier;
          state.multiplier = Math.min(table.maxMultiplier, state.multiplier + 1);
          if (state.multiplier > state.maxMultiplierReached) {
            state.maxMultiplierReached = state.multiplier;
          }
          const bonus = 400 * state.multiplier;
          addScore(state, bonus);
          state.dropTargetResetTimer = 0.7;
          state.shake = Math.max(state.shake, 3.8);
          spawnSparks(state, 38, 318, pal.targetColor, 24, 120, 380);
          spawnRing(state, 38, 318, 12, 70, pal.targetColor);
          spawnPopup(
            state,
            130,
            290,
            leveledUp ? `${state.multiplier}× MULTI!` : `MAX ${table.maxMultiplier}×!`,
            "#fde047",
            1.35
          );
          spawnPopup(state, 130, 316, `+${bonus} BONUS!`, "#fb923c", 1.15);
          playSound("win", soundEnabled);
        }
      }
    }

    // 3b. Optional right drop targets (Inferno Vault)
    for (const target of state.rightDropTargets) {
      if (!target.up) continue;
      if (collideSegment(ball, target.ax, target.ay, target.bx, target.by, 4, 0.72)) {
        target.up = false;
        target.flash = 1;
        const my = (target.ay + target.by) / 2;
        const pts = table.dropTargetPoints * state.multiplier;
        addScore(state, pts);
        spawnSparks(state, target.ax - 6, my, pal.targetColor, 12, 90, 270);
        spawnPopup(state, target.ax - 36, my, `+${pts}`, pal.targetSoft, 1.0);
        state.shake = Math.max(state.shake, 2.0);
        playSound("tile", soundEnabled);

        if (state.rightDropTargets.every((d) => !d.up)) {
          const leveledUp = state.multiplier < table.maxMultiplier;
          state.multiplier = Math.min(table.maxMultiplier, state.multiplier + 1);
          if (state.multiplier > state.maxMultiplierReached) {
            state.maxMultiplierReached = state.multiplier;
          }
          const bonus = 350 * state.multiplier;
          addScore(state, bonus);
          state.rightDropTargetResetTimer = 0.75;
          state.shake = Math.max(state.shake, 3.8);
          spawnSparks(state, 344, 326, pal.targetColor, 22, 120, 360);
          spawnRing(state, 344, 326, 12, 66, pal.targetColor);
          spawnPopup(
            state,
            262,
            296,
            leveledUp ? `${state.multiplier}× MULTI!` : `MAX ${table.maxMultiplier}×!`,
            "#fde047",
            1.3
          );
          spawnPopup(state, 262, 320, `+${bonus} BONUS!`, "#fb923c", 1.1);
          playSound("win", soundEnabled);
        }
      }
    }

    // 4. Static playfield walls
    for (const w of state.walls) {
      collideSegment(ball, w.ax, w.ay, w.bx, w.by, w.radius, w.restitution);
    }

    // 4b. Right-wall neon deflector chevron
    if (state.chevron) {
      for (const seg of state.chevron) {
        if (collideSegment(ball, seg.ax, seg.ay, seg.bx, seg.by, seg.radius, seg.restitution)) {
          if (state.chevronFlash < 0.5) {
            state.chevronFlash = 1;
            const pts = 25 * state.multiplier;
            addScore(state, pts);
            spawnSparks(state, ball.x, ball.y, pal.chevronColor, 6, 60, 180);
            spawnPopup(state, ball.x - 16, ball.y - 10, `+${pts}`, pal.chevronSoft, 0.85);
            playSound("tick", soundEnabled);
          }
        }
      }
    }

    // 5. Shooter lane plunger surface & hard floor
    if (ball.x > DIVIDER_X - 2) {
      const floorLimit = plungerY - BALL_R;
      if (ball.y > floorLimit && ball.y < SHOOTER_FLOOR_Y + 20) {
        ball.y = floorLimit;
        if (ball.vy > 0) {
          ball.vy = -ball.vy * (state.input.launch ? 0.05 : 0.2);
          if (Math.abs(ball.vy) < 12) ball.vy = 0;
        }
        // Gently center ball in shooter lane when resting on plunger
        ball.vx += (SHOOTER_CX - ball.x) * 8 * subDt;
        ball.vx *= 0.92;
      }
      if (ball.y > SHOOTER_FLOOR_Y - BALL_R) {
        ball.y = SHOOTER_FLOOR_Y - BALL_R;
        if (ball.vy > 0) ball.vy = 0;
      }
    }

    // 6. Pop bumpers
    for (const b of state.bumpers) {
      const dx = ball.x - b.x;
      const dy = ball.y - b.y;
      const distSq = dx * dx + dy * dy;
      const minDist = BALL_R + b.r;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-6 ? dx / dist : 0;
        const ny = dist > 1e-6 ? dy / dist : -1;
        ball.x = b.x + nx * (minDist + 0.5);
        ball.y = b.y + ny * (minDist + 0.5);

        const currentSpeed = Math.hypot(ball.vx, ball.vy);
        const kickMin = b.kickSpeed ?? table.bumperKickMin;
        const kickSpeed = clamp(Math.max(currentSpeed * 1.08, kickMin), kickMin, table.bumperKickMax);
        // Preserve a sliver of tangential deflection for lively variety
        const tx = -ny;
        const ty = nx;
        const vt = (ball.vx * tx + ball.vy * ty) * 0.25;
        ball.vx = nx * kickSpeed + tx * vt;
        ball.vy = ny * kickSpeed + ty * vt;

        if (!bumperHitThisFrame) {
          bumperHitThisFrame = true;
          b.pulse = 1;
          state.shake = Math.max(state.shake, 1.8);
          const pts = table.bumperPoints * state.multiplier;
          addScore(state, pts);
          spawnSparks(state, b.x + nx * b.r, b.y + ny * b.r, b.color, 14, 90, 320);
          spawnRing(state, b.x, b.y, b.r, b.r + 28, b.color);
          spawnPopup(state, b.x, b.y - b.r - 6, `+${pts}`, b.color, 1);
          playSound("chip", soundEnabled);
        }
      }
    }

    // 6b. Special table kick-posts (Cosmic mid-field posts, Royal Parlor center save post)
    for (const post of state.posts) {
      const dx = ball.x - post.x;
      const dy = ball.y - post.y;
      const distSq = dx * dx + dy * dy;
      const minDist = BALL_R + post.r;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-6 ? dx / dist : 0;
        const ny = dist > 1e-6 ? dy / dist : -1;
        ball.x = post.x + nx * (minDist + 0.5);
        ball.y = post.y + ny * (minDist + 0.5);
        const kick = Math.max(Math.hypot(ball.vx, ball.vy) * 0.95, post.kickSpeed);
        ball.vx = nx * kick + (Math.random() - 0.5) * 45;
        ball.vy = ny * kick;
        if (!postHitThisFrame) {
          postHitThisFrame = true;
          post.pulse = 1;
          state.shake = Math.max(state.shake, 1.8);
          const pts = post.points * state.multiplier;
          addScore(state, pts);
          spawnSparks(state, post.x + nx * post.r, post.y + ny * post.r, post.color, 10, 70, 230);
          spawnRing(state, post.x, post.y, post.r, post.r + 20, post.color);
          spawnPopup(
            state,
            post.x,
            post.y - post.r - 8,
            post.label ?? `+${pts}`,
            post.color,
            post.label ? 1.15 : 0.9
          );
          playSound(post.label ? "win" : "tile", soundEnabled);
        }
      }
    }

    // 7. Triangular slingshots
    for (const s of state.slingshots) {
      // Passive edges: A -> B (outer vertical) and B -> C (bottom)
      collideSegment(ball, s.ax, s.ay, s.bx, s.by, 4.5, 0.55);
      collideSegment(ball, s.bx, s.by, s.cx, s.cy, 4.5, 0.55);

      // Active kicker edge: A -> C
      const abx = s.cx - s.ax;
      const aby = s.cy - s.ay;
      const lenSq = abx * abx + aby * aby;
      const t = clamp(((ball.x - s.ax) * abx + (ball.y - s.ay) * aby) / lenSq, 0, 1);
      const px = s.ax + t * abx;
      const py = s.ay + t * aby;
      const dx = ball.x - px;
      const dy = ball.y - py;
      const distSq = dx * dx + dy * dy;
      const minDist = BALL_R + 4.5;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-6 ? dx / dist : s.kickNx;
        const ny = dist > 1e-6 ? dy / dist : s.kickNy;
        ball.x += nx * (minDist - dist + 0.4);
        ball.y += ny * (minDist - dist + 0.4);

        const dotOut = nx * s.kickNx + ny * s.kickNy;
        const vn = ball.vx * nx + ball.vy * ny;
        if (dotOut > 0.35 && t > 0.08 && t < 0.92) {
          // Brisk diagonal slingshot kick!
          const kick = table.slingKick;
          ball.vx = s.kickNx * kick + (Math.random() - 0.5) * 40;
          ball.vy = s.kickNy * kick + (Math.random() - 0.5) * 40;
          if (!slingHitThisFrame) {
            slingHitThisFrame = true;
            s.flash = 1;
            state.shake = Math.max(state.shake, 1.5);
            const pts = table.slingPoints * state.multiplier;
            addScore(state, pts);
            spawnSparks(state, px, py, s.color, 11, 80, 260);
            spawnPopup(state, px + s.kickNx * 22, py - 8, `+${pts}`, s.color, 0.92);
            playSound("tile", soundEnabled);
          }
        } else if (vn < 0) {
          const impulse = -1.6 * vn;
          ball.vx += nx * impulse;
          ball.vy += ny * impulse;
        }
      }
    }

    // 8. Flippers
    for (const f of state.flippers) {
      const strongHit = collideFlipper(ball, f);
      if (strongHit && !flipperHitThisFrame) {
        flipperHitThisFrame = true;
        spawnSparks(state, ball.x, ball.y + BALL_R * 0.6, f.side === "left" ? pal.leftAccent : pal.rightAccent, 5, 40, 140);
      }
    }

    // 10. Top rollover lanes
    for (const lane of state.rollovers) {
      const dist = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      const inside = dist < lane.r + BALL_R * 0.6;
      if (inside && !lane.wasInside && state.rolloverResetTimer <= 0) {
        lane.wasInside = true;
        lane.pulse = 1;
        if (!lane.lit) {
          lane.lit = true;
          const pts = table.rolloverPoints * state.multiplier;
          addScore(state, pts);
          spawnSparks(state, lane.x, lane.y, lane.color, 8, 50, 170);
          spawnPopup(state, lane.x, lane.y - 18, `+${pts}`, lane.color, 0.9);
          playSound("tick", soundEnabled);

          if (state.rollovers.every((r) => r.lit)) {
            const bonus = table.rolloverClearBonus * state.multiplier;
            addScore(state, bonus);
            state.rolloverResetTimer = 0.65;
            state.shake = Math.max(state.shake, 2.8);
            for (const r of state.rollovers) {
              r.pulse = 1.4;
              spawnSparks(state, r.x, r.y, r.color, 10, 70, 240);
            }
            const word = table.rolloverLabels.join("-");
            spawnPopup(state, PLAY_CX, 74, `${word} +${bonus}!`, pal.hudAccent, 1.25);
            playSound("win", soundEnabled);
          }
        }
      } else if (!inside) {
        lane.wasInside = false;
      }
    }

    // Hard left/right safety bounds
    if (ball.x < LEFT_WALL + BALL_R) {
      ball.x = LEFT_WALL + BALL_R;
      if (ball.vx < 0) ball.vx = -ball.vx * 0.4;
    }
    if (ball.x > RIGHT_WALL - BALL_R) {
      ball.x = RIGHT_WALL - BALL_R;
      if (ball.vx > 0) ball.vx = -ball.vx * 0.3;
    }

    // Post-step speed cap
    const postSq = ball.vx * ball.vx + ball.vy * ball.vy;
    if (postSq > maxSpeed * maxSpeed) {
      const s = maxSpeed / Math.sqrt(postSq);
      ball.vx *= s;
      ball.vy *= s;
    }
  }

  // Motion trail (1 sample per frame)
  ball.trail.unshift({ x: ball.x, y: ball.y });
  if (ball.trail.length > 9) ball.trail.pop();

  // Automatic anti-stuck nudge outside the shooter lane
  if (state.inPlayfield && ball.y < 690) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < STUCK_SPEED_THRESHOLD) {
      state.stuckTimer += dt;
      if (state.stuckTimer >= STUCK_TIME_THRESHOLD) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        ball.vx += dir * 135;
        ball.vy -= 210;
        state.stuckTimer = 0;
        state.shake = Math.max(state.shake, 2.5);
        spawnPopup(state, ball.x, ball.y - 16, "FREE BALL!", "#c084fc", 0.9);
      }
    } else {
      state.stuckTimer = 0;
    }
  } else {
    state.stuckTimer = 0;
  }

  // Drain detection
  if (ball.y > DRAIN_Y) {
    state.multiplier = 1;
    state.tilted = false;
    state.nudgeWarnings = 0;
    state.nudgeDecayTimer = 0;
    if (state.ballNum >= table.totalBalls) {
      state.gameOver = true;
      state.banner = {
        title: "GAME OVER",
        subtitle: `SCORE ${state.score.toLocaleString()}`,
        life: 999,
        maxLife: 999,
        color: pal.hudAccent,
      };
      playSound("piece", soundEnabled);
      onGameOver(state.score);
    } else {
      state.ballNum += 1;
      resetBallToShooter(state);
      state.banner = {
        title: `BALL ${state.ballNum}`,
        subtitle: state.ballNum === table.totalBalls ? "FINAL BALL!" : "HOLD SPACE TO LAUNCH",
        life: 2.0,
        maxLife: 2.0,
        color: state.ballNum === table.totalBalls ? "#fbbf24" : pal.rightAccent,
      };
      playSound("piece", soundEnabled);
    }
  }

  // Update particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 180 * dt;
    p.vx *= 0.96;
  }

  // Update shockwave rings
  for (let i = state.rings.length - 1; i >= 0; i--) {
    const r = state.rings[i];
    r.life -= dt;
    if (r.life <= 0) {
      state.rings.splice(i, 1);
      continue;
    }
    const progress = 1 - r.life / r.maxLife;
    r.r = r.r + (r.maxR - r.r) * Math.min(1, progress * 0.45 + 0.15);
  }

  // Update floating popups
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.life -= dt;
    if (pop.life <= 0) {
      state.popups.splice(i, 1);
      continue;
    }
    pop.y += pop.vy * dt;
    pop.vy *= 0.94;
  }

  // Update transient banner
  if (state.banner && state.banner.maxLife < 500) {
    state.banner.life -= dt;
    if (state.banner.life <= 0) {
      state.banner = null;
    }
  }
}

// ============================================================================
// Canvas Rendering
// ============================================================================

function drawRoundedSegment(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  color: string,
  glowColor?: string,
  glowBlur = 8
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  if (glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.restore();
}

function drawFlipper(ctx: CanvasRenderingContext2D, f: Flipper, table: PinballTableDef): void {
  const pal = table.palette;
  const accent = f.side === "left" ? pal.leftAccent : pal.rightAccent;
  const accentSoft = f.side === "left" ? pal.leftSoft : pal.rightSoft;

  ctx.save();
  ctx.translate(f.px, f.py);
  ctx.rotate(f.angle);

  // Outer neon glow & tapered body
  ctx.shadowColor = accent;
  ctx.shadowBlur = Math.abs(f.omega) > 2 ? 16 : 9;

  ctx.beginPath();
  ctx.arc(0, 0, f.rPivot, Math.PI * 0.5, Math.PI * 1.5);
  ctx.lineTo(f.length, -f.rTip);
  ctx.arc(f.length, 0, f.rTip, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -f.rPivot, 0, f.rPivot);
  grad.addColorStop(0, accentSoft);
  grad.addColorStop(0.45, accent);
  grad.addColorStop(1, pal.flipperDark);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // Inner metallic spine highlight
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(6, -1.2);
  ctx.lineTo(f.length - 5, -0.6);
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.stroke();

  // Pivot brass/chrome cap
  ctx.beginPath();
  ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#1e1033";
  ctx.stroke();

  ctx.restore();
}

function renderPlayfield(ctx: CanvasRenderingContext2D, state: PinballState): void {
  ctx.save();

  // Subtle screen shake
  if (state.shake > 0.1) {
    const sx = (Math.random() - 0.5) * state.shake * 2;
    const sy = (Math.random() - 0.5) * state.shake * 2;
    ctx.translate(sx, sy);
  }

  // 1. Cabinet deck background
  const table = state.table;
  const pal = table.palette;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(0.45, pal.bgMid);
  bg.addColorStop(1, pal.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial underglow
  const glow = ctx.createRadialGradient(PLAY_CX, 280, 20, PLAY_CX, 300, 240);
  glow.addColorStop(0, pal.glowInner);
  glow.addColorStop(0.55, pal.glowMid);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Shooter lane subtle tint
  ctx.fillStyle = pal.gridColor;
  ctx.fillRect(DIVIDER_X, DIVIDER_TOP_Y, RIGHT_WALL - DIVIDER_X, SHOOTER_FLOOR_Y - DIVIDER_TOP_Y);

  // Table-specific decorative playfield motif
  ctx.save();
  ctx.strokeStyle = pal.gridColor;
  ctx.lineWidth = 1;
  if (pal.gridStyle === "grid") {
    for (let y = 120; y < 600; y += 36) {
      ctx.beginPath();
      ctx.moveTo(LEFT_WALL + 4, y);
      ctx.lineTo(DIVIDER_X - 4, y);
      ctx.stroke();
    }
    for (let x = 50; x < DIVIDER_X; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, 590);
      ctx.stroke();
    }
  } else if (pal.gridStyle === "horizon") {
    // Synthwave sun disc + horizontal retro-perspective lines
    const sunGrad = ctx.createLinearGradient(0, 210, 0, 390);
    sunGrad.addColorStop(0, "rgba(253, 224, 71, 0.16)");
    sunGrad.addColorStop(0.55, "rgba(251, 146, 60, 0.14)");
    sunGrad.addColorStop(1, "rgba(244, 63, 94, 0.04)");
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(PLAY_CX, 300, 92, 0, Math.PI * 2);
    ctx.fill();
    for (let y = 390; y < 600; y += 22) {
      ctx.beginPath();
      ctx.moveTo(LEFT_WALL + 4, y);
      ctx.lineTo(DIVIDER_X - 4, y);
      ctx.stroke();
    }
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(PLAY_CX + i * 24, 390);
      ctx.lineTo(PLAY_CX + i * 78, 600);
      ctx.stroke();
    }
  } else if (pal.gridStyle === "stars") {
    for (const st of COSMIC_STARS) {
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(state.time * 2.2 + st.phase));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = st.r > 1.5 ? "#a7f3d0" : "#e0f2fe";
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = "#2dd4bf";
    ctx.beginPath();
    ctx.arc(PLAY_CX, 290, 128, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pal.gridStyle === "embers") {
    for (let y = 110; y < 580; y += 44) {
      for (let x = 44; x < DIVIDER_X - 16; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, y - 10);
        ctx.lineTo(x + 12, y);
        ctx.lineTo(x, y + 10);
        ctx.lineTo(x - 12, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (pal.gridStyle === "velvet") {
    for (let y = 90; y < 590; y += 40) {
      for (let x = 38; x < DIVIDER_X - 10; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, y - 18);
        ctx.lineTo(x + 18, y);
        ctx.lineTo(x, y + 18);
        ctx.lineTo(x - 18, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (pal.gridStyle === "frost") {
    // Crisp crystalline hexagonal / snowflake rings
    for (const cy of [200, 340, 480]) {
      for (const cx of [100, PLAY_CX, 286]) {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          const px = cx + Math.cos(a) * 28;
          const py = cy + Math.sin(a) * 28;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (pal.gridStyle === "matrix") {
    // Vertical circuit traces with staggered node dots
    for (let x = 44; x < DIVIDER_X - 12; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 80);
      ctx.lineTo(x, 560);
      ctx.stroke();
    }
    ctx.fillStyle = pal.gridColor;
    for (let y = 120; y < 560; y += 52) {
      for (let x = 44; x < DIVIDER_X - 12; x += 56) {
        ctx.beginPath();
        ctx.arc(x, y + ((x / 56) % 2) * 22, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pal.gridStyle === "void") {
    // Concentric gravity-well rings
    for (let r = 46; r <= 186; r += 35) {
      ctx.beginPath();
      ctx.arc(PLAY_CX, 305, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (pal.gridStyle === "clockwork") {
    // Interlocking brass gear rings
    for (const [gx, gy, gr, spd] of [
      [120, 250, 52, 0.25],
      [258, 305, 62, -0.2],
      [158, 410, 44, 0.32],
    ] as const) {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(state.time * spd);
      ctx.beginPath();
      ctx.arc(0, 0, gr, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (gr - 6), Math.sin(a) * (gr - 6));
        ctx.lineTo(Math.cos(a) * (gr + 6), Math.sin(a) * (gr + 6));
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (pal.gridStyle === "apex") {
    // Precision diagonal chevron grid
    for (let y = 100; y < 600; y += 38) {
      ctx.beginPath();
      ctx.moveTo(LEFT_WALL + 8, y + 26);
      ctx.lineTo(PLAY_CX, y - 14);
      ctx.lineTo(DIVIDER_X - 8, y + 26);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Centerpiece multiplier emblem inset
  ctx.save();
  const emblemY = 442;
  const mIdx = Math.min(4, Math.floor(((state.multiplier - 1) / Math.max(1, table.maxMultiplier - 1)) * 4));
  const mColor = pal.multiColors[mIdx];
  const pulse = 0.5 + 0.5 * Math.sin(state.time * (state.multiplier > 1 ? 4.5 : 2));

  // Decorative diamond
  ctx.translate(PLAY_CX, emblemY);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = state.multiplier > 1 ? mColor : "rgba(167, 139, 250, 0.25)";
  ctx.globalAlpha = state.multiplier > 1 ? 0.45 + pulse * 0.25 : 0.4;
  ctx.lineWidth = 2;
  ctx.strokeRect(-34, -34, 68, 68);
  ctx.fillStyle = state.multiplier > 1 ? `${mColor}18` : "rgba(139, 92, 246, 0.05)";
  ctx.fillRect(-34, -34, 68, 68);
  ctx.rotate(-Math.PI / 4);

  // Inner circle
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.strokeStyle = mColor;
  ctx.globalAlpha = state.multiplier > 1 ? 0.65 : 0.28;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.globalAlpha = state.multiplier > 1 ? 0.9 : 0.38;
  ctx.fillStyle = mColor;
  ctx.font = "800 20px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${state.multiplier}×`, 0, -2);
  ctx.font = "600 8px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("MULTI", 0, 14);
  ctx.restore();

  // Directional chevrons pointing toward drop targets & rollovers
  ctx.save();
  ctx.strokeStyle = "rgba(251, 191, 36, 0.22)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 2; i++) {
    const cx = 78 - i * 12;
    const cy = 326;
    ctx.beginPath();
    ctx.moveTo(cx + 6, cy - 8);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + 6, cy + 8);
    ctx.stroke();
  }
  ctx.restore();

  // Lower apron dark filler triangles (behind flipper pivot zone)
  ctx.save();
  ctx.fillStyle = pal.apronFill;
  if (table.hasOutlanes) {
    // Open side drain chutes — only mask outside the steep outer drain slopes
    ctx.beginPath();
    ctx.moveTo(0, 618);
    ctx.lineTo(LEFT_WALL, 618);
    ctx.lineTo(98, H + 12);
    ctx.lineTo(0, H + 12);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(DIVIDER_X, 618);
    ctx.lineTo(288, H + 12);
    ctx.lineTo(DIVIDER_X, H + 12);
    ctx.closePath();
    ctx.fill();

    // Subtle red hazard glow in both open outlane chutes
    const olLeft = ctx.createLinearGradient(0, 515, 0, 635);
    olLeft.addColorStop(0, "rgba(239, 68, 68, 0)");
    olLeft.addColorStop(1, "rgba(239, 68, 68, 0.28)");
    ctx.fillStyle = olLeft;
    ctx.fillRect(LEFT_WALL, 515, 32, 115);
    ctx.fillRect(338, 515, 32, 115);

    // Rubber divider bumper caps at top of each inlane rail
    for (const [px, col] of [
      [48, pal.leftAccent],
      [338, pal.rightAccent],
    ] as const) {
      ctx.beginPath();
      ctx.arc(px, 512, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = col;
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(0, 553);
    ctx.lineTo(LEFT_WALL, 553);
    ctx.lineTo(107, 607);
    ctx.lineTo(107, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(DIVIDER_X, 553);
    ctx.lineTo(279, 607);
    ctx.lineTo(279, H);
    ctx.lineTo(DIVIDER_X, H);
    ctx.closePath();
    ctx.fill();
  }

  // Outer arch mask corners (dark cabinet bezel outside semicircle)
  ctx.fillStyle = pal.bezelFill;
  ctx.beginPath();
  ctx.rect(0, 0, W, ARCH_CY + 2);
  ctx.arc(ARCH_CX, ARCH_CY, ARCH_R + 2, Math.PI, 0, false);
  ctx.fill("evenodd");
  ctx.restore();

  // 2. Top rollover lane inserts (P, A, R)
  for (const lane of state.rollovers) {
    ctx.save();
    const active = lane.lit || lane.pulse > 0.05;
    if (active) {
      ctx.shadowColor = lane.color;
      ctx.shadowBlur = 14 + lane.pulse * 10;
    }
    ctx.beginPath();
    ctx.roundRect(lane.x - 13, lane.y - 19, 26, 38, 12);
    ctx.fillStyle = lane.lit ? `${lane.color}cc` : "rgba(30, 16, 56, 0.85)";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = lane.lit ? "#ffffff" : "rgba(192, 132, 252, 0.35)";
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.font = "800 15px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = lane.lit ? "#0b0614" : "rgba(216, 180, 254, 0.65)";
    ctx.fillText(lane.label, lane.x, lane.y + 1);
    ctx.restore();
  }

  // 3. Upper semicircular arch neon rail
  ctx.save();
  ctx.shadowColor = pal.archGlow;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = pal.archOuter;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ARCH_CX, ARCH_CY, ARCH_R, Math.PI, 0, false);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = pal.archInner;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ARCH_CX, ARCH_CY, ARCH_R, Math.PI, 0, false);
  ctx.stroke();
  ctx.restore();

  // 4. One-way shooter-lane gate
  ctx.save();
  const gateOpenAngle = -0.78 * (1 - state.gateAnim);
  ctx.translate(DIVIDER_X, GATE_TOP_Y);
  ctx.rotate(gateOpenAngle);
  const gateLen = DIVIDER_TOP_Y - GATE_TOP_Y;
  ctx.shadowColor = state.inPlayfield ? "#22d3ee" : "#a855f7";
  ctx.shadowBlur = state.inPlayfield ? 10 : 4;
  ctx.strokeStyle = state.inPlayfield ? "#67e8f9" : "rgba(192, 132, 252, 0.45)";
  ctx.lineWidth = state.inPlayfield ? 4 : 2.5;
  ctx.setLineDash(state.inPlayfield ? [] : [6, 5]);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, gateLen);
  ctx.stroke();
  ctx.setLineDash([]);
  // Hinge pin
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  ctx.restore();

  // 5. Static walls & rails
  for (const w of state.walls) {
    drawRoundedSegment(ctx, w.ax, w.ay, w.bx, w.by, w.radius * 2, w.color, w.glow ?? w.color, 7);
    drawRoundedSegment(ctx, w.ax, w.ay, w.bx, w.by, 1.4, "rgba(255,255,255,0.45)");
  }

  // Right-wall neon deflector chevron (when no right drop bank)
  if (state.chevron) {
    ctx.save();
    ctx.fillStyle = state.chevronFlash > 0.05 ? `${pal.chevronColor}55` : `${pal.chevronColor}1a`;
    ctx.beginPath();
    ctx.moveTo(DIVIDER_X, 288);
    ctx.lineTo(352, 326);
    ctx.lineTo(DIVIDER_X, 364);
    ctx.closePath();
    ctx.fill();
    for (const seg of state.chevron) {
      drawRoundedSegment(
        ctx,
        seg.ax,
        seg.ay,
        seg.bx,
        seg.by,
        seg.radius * 2,
        state.chevronFlash > 0.1 ? pal.chevronSoft : pal.chevronColor,
        pal.chevronColor,
        8 + state.chevronFlash * 12
      );
    }
    ctx.restore();
  }

  // 6. Drop target backing & glowing bars (left bank + optional right bank)
  ctx.save();
  ctx.fillStyle = `${pal.targetBackDim}33`;
  ctx.beginPath();
  ctx.moveTo(LEFT_WALL, 244);
  ctx.lineTo(25, 262);
  ctx.lineTo(35, 374);
  ctx.lineTo(LEFT_WALL, 398);
  ctx.closePath();
  ctx.fill();

  for (const t of state.dropTargets) {
    if (t.up) {
      drawRoundedSegment(
        ctx,
        t.ax,
        t.ay,
        t.bx,
        t.by,
        7.5,
        t.flash > 0.1 ? pal.targetSoft : pal.targetColor,
        pal.targetGlow,
        11 + t.flash * 10
      );
      drawRoundedSegment(ctx, t.ax, t.ay, t.bx, t.by, 2.2, pal.targetSoft);
    } else {
      drawRoundedSegment(ctx, t.ax - 2, t.ay, t.bx - 2, t.by, 4, `${pal.targetBackDim}66`);
    }
  }

  if (state.rightDropTargets.length > 0) {
    ctx.fillStyle = `${pal.targetBackDim}33`;
    ctx.beginPath();
    ctx.moveTo(DIVIDER_X, 274);
    ctx.lineTo(357, 290);
    ctx.lineTo(357, 362);
    ctx.lineTo(DIVIDER_X, 378);
    ctx.closePath();
    ctx.fill();

    for (const t of state.rightDropTargets) {
      if (t.up) {
        drawRoundedSegment(
          ctx,
          t.ax,
          t.ay,
          t.bx,
          t.by,
          7.5,
          t.flash > 0.1 ? pal.targetSoft : pal.targetColor,
          pal.targetGlow,
          11 + t.flash * 10
        );
        drawRoundedSegment(ctx, t.ax, t.ay, t.bx, t.by, 2.2, pal.targetSoft);
      } else {
        drawRoundedSegment(ctx, t.ax + 2, t.ay, t.bx + 2, t.by, 4, `${pal.targetBackDim}66`);
      }
    }
  }
  ctx.restore();

  // 7. Triangular slingshots
  for (const s of state.slingshots) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.ax, s.ay);
    ctx.lineTo(s.bx, s.by);
    ctx.lineTo(s.cx, s.cy);
    ctx.closePath();

    ctx.fillStyle = s.flash > 0.05 ? `${s.color}55` : "rgba(28, 14, 52, 0.88)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(167, 139, 250, 0.45)";
    ctx.stroke();

    // Glowing active kicker band (A -> C)
    drawRoundedSegment(
      ctx,
      s.ax,
      s.ay,
      s.cx,
      s.cy,
      6.5,
      s.flash > 0.1 ? "#ffffff" : s.color,
      s.color,
      10 + s.flash * 14
    );

    // Metallic corner posts
    for (const [px, py] of [
      [s.ax, s.ay],
      [s.bx, s.by],
      [s.cx, s.cy],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#e9d5ff";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#1e1033";
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. Shockwave rings
  for (const r of state.rings) {
    const alpha = clamp(r.life / r.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5 * alpha + 0.8;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 8b. Optional gravity vortex (rotating accretion field)
  if (table.vortex) {
    const v = table.vortex;
    ctx.save();
    ctx.translate(v.x, v.y);
    const vGrad = ctx.createRadialGradient(0, 0, v.coreR * 0.5, 0, 0, v.radius);
    vGrad.addColorStop(0, "rgba(0, 0, 0, 0.92)");
    vGrad.addColorStop(0.28, `${v.color}55`);
    vGrad.addColorStop(0.68, `${v.color}18`);
    vGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = vGrad;
    ctx.beginPath();
    ctx.arc(0, 0, v.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(state.time * 2.4);
    ctx.strokeStyle = `${v.color}88`;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.arc(0, 0, v.radius * 0.52, 0.1, 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, v.radius * 0.82, 0.5, 1.55);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, v.coreR, 0, Math.PI * 2);
    ctx.fillStyle = "#030008";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = v.color;
    ctx.stroke();
    ctx.restore();
  }

  // 8c. Faint dashed orbit tracks for moving bumpers
  for (const b of state.bumpers) {
    if (!b.orbit) continue;
    ctx.save();
    ctx.strokeStyle = `${b.color}44`;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.ellipse(b.orbit.cx, b.orbit.cy, b.orbit.rx, Math.max(0.5, b.orbit.ry), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 9. Pop bumpers
  for (const b of state.bumpers) {
    const scale = 1 + b.pulse * 0.18;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(scale, scale);

    // Outer neon halo
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 14 + b.pulse * 18;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fillStyle = "#180a2e";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = b.color;
    ctx.stroke();

    // Inner bright cap
    ctx.shadowBlur = 0;
    const capGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, b.r - 6);
    capGrad.addColorStop(0, "#ffffff");
    capGrad.addColorStop(0.45, b.pulse > 0.2 ? b.coreColor : b.color);
    capGrad.addColorStop(1, "#2e1065");
    ctx.beginPath();
    ctx.arc(0, 0, b.r - 6, 0, Math.PI * 2);
    ctx.fillStyle = capGrad;
    ctx.fill();

    // Center decorative ring
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.restore();
  }

  // 9b. Special kick-posts (Cosmic mid-field posts, Royal Parlor center save post)
  for (const post of state.posts) {
    const scale = 1 + post.pulse * 0.28;
    ctx.save();
    ctx.translate(post.x, post.y);
    ctx.scale(scale, scale);
    ctx.shadowColor = post.color;
    ctx.shadowBlur = 12 + post.pulse * 14;
    ctx.beginPath();
    ctx.arc(0, 0, post.r, 0, Math.PI * 2);
    ctx.fillStyle = post.pulse > 0.2 ? "#ffffff" : post.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, post.r * 0.4), 0, Math.PI * 2);
    ctx.fillStyle = pal.bgTop;
    ctx.fill();
    ctx.restore();
  }
  const plungerY =
    PLUNGER_REST_Y + state.plungerCharge * PLUNGER_MAX_PULL - Math.sin(state.plungerKick * Math.PI) * 5;
  ctx.save();
  // Charge meter bar along the right edge inside shooter lane
  if (state.plungerCharge > 0.01) {
    const meterH = 84;
    const meterY = PLUNGER_REST_Y - 12 - meterH;
    const fillH = meterH * state.plungerCharge;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(RIGHT_WALL - 8, meterY, 4, meterH);
    const mGrad = ctx.createLinearGradient(0, meterY + meterH, 0, meterY);
    mGrad.addColorStop(0, "#34d399");
    mGrad.addColorStop(0.55, "#fbbf24");
    mGrad.addColorStop(1, "#f43f5e");
    ctx.fillStyle = mGrad;
    ctx.fillRect(RIGHT_WALL - 8, meterY + meterH - fillH, 4, fillH);
  }

  // Coiled spring
  const coils = 7;
  const springTop = plungerY + 6;
  const springBottom = H - 2;
  const coilStep = (springBottom - springTop) / coils;
  ctx.strokeStyle = state.plungerCharge > 0.7 ? "#fb7185" : state.plungerCharge > 0.25 ? "#fbbf24" : "#cbd5e1";
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(SHOOTER_CX, springBottom);
  for (let i = 0; i < coils; i++) {
    const yMid = springBottom - (i + 0.5) * coilStep;
    const yTop = springBottom - (i + 1) * coilStep;
    const xOff = i % 2 === 0 ? -8 : 8;
    ctx.lineTo(SHOOTER_CX + xOff, yMid);
    ctx.lineTo(SHOOTER_CX, yTop);
  }
  ctx.stroke();

  // Plunger brass/neon striker head
  ctx.shadowColor = state.plungerCharge > 0.05 ? "#fbbf24" : "#a855f7";
  ctx.shadowBlur = 8 + state.plungerCharge * 10;
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.roundRect(SHOOTER_CX - 11, plungerY, 22, 8, 3);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#92400e";
  ctx.stroke();

  // Gentle "HOLD" cue chevron in shooter lane when ball is waiting
  if (isBallInShooter(state) && state.plungerCharge < 0.05 && !state.gameOver) {
    const bob = Math.sin(state.time * 5) * 3;
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(251, 191, 36, 0.7)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(SHOOTER_CX - 5, PLUNGER_REST_Y - 34 + bob);
    ctx.lineTo(SHOOTER_CX, PLUNGER_REST_Y - 40 + bob);
    ctx.lineTo(SHOOTER_CX + 5, PLUNGER_REST_Y - 34 + bob);
    ctx.stroke();
  }
  ctx.restore();

  // 11. Flippers
  drawFlipper(ctx, state.flippers[0], table);
  drawFlipper(ctx, state.flippers[1], table);

  // 12. Ball & motion trail (themed per table)
  const ball = state.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (ball.y < DRAIN_Y + 20) {
    // Motion trail
    if (speed > 220) {
      for (let i = ball.trail.length - 1; i >= 1; i--) {
        const pt = ball.trail[i];
        const frac = 1 - i / ball.trail.length;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, BALL_R * frac * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${pal.ballTrailRgba}, ${frac * 0.25})`;
        ctx.fill();
      }
    }

    // Drop shadow
    ctx.beginPath();
    ctx.arc(ball.x + 2, ball.y + 3, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fill();

    // Styled metallic sphere
    ctx.save();
    ctx.shadowColor =
      pal.ballStyle === "gold"
        ? "rgba(253, 224, 71, 0.75)"
        : pal.ballStyle === "plasma"
          ? "rgba(52, 211, 153, 0.75)"
          : pal.ballStyle === "ember"
            ? "rgba(251, 146, 60, 0.75)"
            : pal.ballStyle === "ice"
              ? "rgba(125, 211, 252, 0.8)"
              : pal.ballStyle === "obsidian"
                ? "rgba(244, 63, 94, 0.85)"
                : "rgba(255, 255, 255, 0.55)";
    ctx.shadowBlur = 7;
    const bGrad = ctx.createRadialGradient(
      ball.x - BALL_R * 0.35,
      ball.y - BALL_R * 0.38,
      1.2,
      ball.x,
      ball.y,
      BALL_R
    );
    if (pal.ballStyle === "gold") {
      bGrad.addColorStop(0, "#ffffff");
      bGrad.addColorStop(0.35, "#fef08a");
      bGrad.addColorStop(0.72, "#d97706");
      bGrad.addColorStop(1, "#451a03");
    } else if (pal.ballStyle === "plasma") {
      bGrad.addColorStop(0, "#ffffff");
      bGrad.addColorStop(0.35, "#a7f3d0");
      bGrad.addColorStop(0.72, "#10b981");
      bGrad.addColorStop(1, "#064e3b");
    } else if (pal.ballStyle === "ember") {
      bGrad.addColorStop(0, "#ffffff");
      bGrad.addColorStop(0.35, "#fed7aa");
      bGrad.addColorStop(0.72, "#ea580c");
      bGrad.addColorStop(1, "#431407");
    } else if (pal.ballStyle === "ice") {
      bGrad.addColorStop(0, "#ffffff");
      bGrad.addColorStop(0.35, "#bae6fd");
      bGrad.addColorStop(0.72, "#0284c7");
      bGrad.addColorStop(1, "#082f49");
    } else if (pal.ballStyle === "obsidian") {
      bGrad.addColorStop(0, "#fda4af");
      bGrad.addColorStop(0.32, "#4c0519");
      bGrad.addColorStop(0.75, "#09090b");
      bGrad.addColorStop(1, "#000000");
    } else {
      bGrad.addColorStop(0, "#ffffff");
      bGrad.addColorStop(0.35, "#e2e8f0");
      bGrad.addColorStop(0.72, "#94a3b8");
      bGrad.addColorStop(1, "#3b2761");
    }
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.restore();
  }

  // 13. Spark particles
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * alpha + 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 14. Floating score popups
  for (const pop of state.popups) {
    const alpha = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.round(14 * pop.scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(8, 4, 18, 0.9)";
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  // 15. Drain zone subtle warning glow at bottom center
  const drainGrad = ctx.createLinearGradient(0, H - 30, 0, H);
  drainGrad.addColorStop(0, "rgba(244, 63, 94, 0)");
  drainGrad.addColorStop(1, "rgba(244, 63, 94, 0.25)");
  ctx.fillStyle = drainGrad;
  ctx.fillRect(108, H - 30, 170, 30);

  // 16. Transient banner (BALL 1/2/3, GAME OVER), TILT alert, or PAUSED overlay
  if (state.tilted && !state.gameOver && !state.paused) {
    ctx.save();
    ctx.fillStyle = "rgba(127, 29, 29, 0.22)";
    ctx.fillRect(0, 0, W, H);
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 18;
    ctx.font = "900 32px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fca5a5";
    ctx.fillText("TILT!", PLAY_CX, H * 0.44);
    ctx.shadowBlur = 0;
    ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#fecaca";
    ctx.fillText("FLIPPERS LOCKED", PLAY_CX, H * 0.485);
    ctx.restore();
  }
  if (state.paused && !state.gameOver) {
    ctx.fillStyle = "rgba(7, 3, 15, 0.62)";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = "#c084fc";
    ctx.shadowBlur = 16;
    ctx.font = "900 30px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f5f3ff";
    ctx.fillText("PAUSED", PLAY_CX, H * 0.48);
    ctx.shadowBlur = 0;
    ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#c4b5fd";
    ctx.fillText("PRESS P OR CLICK RESUME", PLAY_CX, H * 0.53);
    ctx.restore();
  } else if (state.banner) {
    const b = state.banner;
    const alpha =
      b.maxLife > 500
        ? 1
        : b.life < 0.45
          ? clamp(b.life / 0.45, 0, 1)
          : clamp((b.maxLife - b.life) / 0.18, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(9, 4, 20, 0.72)";
    ctx.beginPath();
    ctx.roundRect(PLAY_CX - 115, 348, 230, b.subtitle ? 64 : 46, 14);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = b.color;
    ctx.stroke();

    ctx.shadowColor = b.color;
    ctx.shadowBlur = 12;
    ctx.font = "900 24px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(b.title, PLAY_CX, b.subtitle ? 372 : 371);

    if (b.subtitle) {
      ctx.shadowBlur = 0;
      ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = b.color;
      ctx.fillText(b.subtitle, PLAY_CX, 396);
    }
    ctx.restore();
  }

  ctx.restore();
}

// ============================================================================
// React Board Component
// ============================================================================

export default function Board(props: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const { view, onAction, events, settings } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [progress, setProgress] = useState<PinballProgress>(() => createDefaultProgress(0));
  const progressRef = useRef<PinballProgress>(progress);
  const [activeTableId, setActiveTableId] = useState<PinballTableId>(DEFAULT_TABLE_ID);
  const activeTable = getPinballTable(activeTableId);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const tableModalOpenRef = useRef(false);
  useEffect(() => {
    tableModalOpenRef.current = tableModalOpen;
  }, [tableModalOpen]);
  const [unlockToast, setUnlockToast] = useState<PinballTableDef | null>(null);
  const unlockToastTimerRef = useRef<number | null>(null);
  const pausedBeforeModalRef = useRef(false);
  const runCommitRef = useRef(false);

  const stateRef = useRef<PinballState>(createInitialState(0, getPinballTable(DEFAULT_TABLE_ID)));

  // Keep latest callback/settings refs for the long-lived RAF loop
  const onActionRef = useRef(onAction);
  const soundEnabledRef = useRef(settings.soundEnabled);
  const viewPhaseRef = useRef(view.phase);

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);

  useEffect(() => {
    viewPhaseRef.current = view.phase;
  }, [view.phase]);

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    best: 0,
    ballNum: 1,
    multiplier: 1,
    paused: false,
    gameOver: false,
    inShooter: true,
    nudgeReady: true,
    nudgeWarnings: 0,
    tilted: false,
  });
  const hudRef = useRef<HudSnapshot>(hud);

  const syncHud = useCallback(() => {
    const s = stateRef.current;
    const prev = hudRef.current;
    const inShooter = isBallInShooter(s);
    const nudgeReady = s.inPlayfield && s.nudgeCooldown <= 0 && !s.paused && !s.gameOver && !s.tilted;
    if (
      prev.score !== s.score ||
      prev.best !== s.best ||
      prev.ballNum !== s.ballNum ||
      prev.multiplier !== s.multiplier ||
      prev.paused !== s.paused ||
      prev.gameOver !== s.gameOver ||
      prev.inShooter !== inShooter ||
      prev.nudgeReady !== nudgeReady ||
      prev.nudgeWarnings !== s.nudgeWarnings ||
      prev.tilted !== s.tilted
    ) {
      const next: HudSnapshot = {
        score: s.score,
        best: s.best,
        ballNum: s.ballNum,
        multiplier: s.multiplier,
        paused: s.paused,
        gameOver: s.gameOver,
        inShooter,
        nudgeReady,
        nudgeWarnings: s.nudgeWarnings,
        tilted: s.tilted,
      };
      hudRef.current = next;
      setHud(next);
    }
  }, []);

  const showUnlockToast = useCallback((table: PinballTableDef) => {
    setUnlockToast(table);
    if (unlockToastTimerRef.current !== null) {
      window.clearTimeout(unlockToastTimerRef.current);
    }
    unlockToastTimerRef.current = window.setTimeout(() => {
      setUnlockToast(null);
      unlockToastTimerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (unlockToastTimerRef.current !== null) {
        window.clearTimeout(unlockToastTimerRef.current);
      }
    };
  }, []);

  const resetRun = useCallback(
    (tableOverride?: PinballTableDef) => {
      const tbl = tableOverride ?? stateRef.current.table;
      const p = progressRef.current;
      const tableBest = Math.max(
        p.bestByTable[tbl.id] ?? 0,
        tbl.id === DEFAULT_TABLE_ID ? getArcadeHighScore("pinball") : 0
      );
      runCommitRef.current = false;
      stateRef.current = createInitialState(tableBest, tbl);
      syncHud();
    },
    [syncHud]
  );

  const handleSelectTable = useCallback(
    (id: PinballTableId) => {
      const p = progressRef.current;
      if (!p.unlockedIds.includes(id)) return;
      const nextTable = getPinballTable(id);
      const updated: PinballProgress = { ...p, selectedId: id };
      progressRef.current = updated;
      setProgress(updated);
      savePinballProgress(updated);
      setActiveTableId(id);
      setUnlockToast(null);
      pausedBeforeModalRef.current = false;
      resetRun(nextTable);
      playSound("chip", soundEnabledRef.current);
    },
    [resetRun]
  );

  const openTableModal = useCallback(() => {
    const s = stateRef.current;
    pausedBeforeModalRef.current = s.paused;
    if (!s.gameOver && !s.paused) {
      s.paused = true;
      s.input.left = false;
      s.input.right = false;
      s.input.launch = false;
      syncHud();
    }
    setTableModalOpen(true);
  }, [syncHud]);

  const closeTableModal = useCallback(() => {
    setTableModalOpen(false);
    const s = stateRef.current;
    if (!s.gameOver && !pausedBeforeModalRef.current) {
      s.paused = false;
      syncHud();
    }
  }, [syncHud]);

  // Reset cleanly on Play Again, turnNumber reset, or mid-game restart (new game_start event)
  let latestStartEventId = "";
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "game_start") {
      latestStartEventId = events[i].id;
      break;
    }
  }
  const prevPhaseRef = useRef(view.phase);
  const prevTurnRef = useRef(view.turnNumber);
  const prevStartIdRef = useRef(latestStartEventId);

  useEffect(() => {
    const phaseRestarted = prevPhaseRef.current === "finished" && view.phase === "playing";
    const turnReset = view.phase === "playing" && view.turnNumber < prevTurnRef.current;
    const newStartEvent =
      view.phase === "playing" &&
      latestStartEventId !== "" &&
      latestStartEventId !== prevStartIdRef.current &&
      prevStartIdRef.current !== "";

    prevPhaseRef.current = view.phase;
    prevTurnRef.current = view.turnNumber;
    if (latestStartEventId !== "") {
      prevStartIdRef.current = latestStartEventId;
    }

    if (phaseRestarted || turnReset || newStartEvent) {
      resetRun();
    }
  }, [view.phase, view.turnNumber, latestStartEventId, resetRun]);

  // Hydrate saved pinball progress & selected table on mount (SSR-safe)
  useEffect(() => {
    const legacyBest = getArcadeHighScore("pinball");
    const loaded = loadPinballProgress(legacyBest);
    progressRef.current = loaded;
    setProgress(loaded);
    const tbl = getPinballTable(loaded.selectedId);
    setActiveTableId(tbl.id);
    const tableBest = Math.max(
      loaded.bestByTable[tbl.id] ?? 0,
      tbl.id === DEFAULT_TABLE_ID ? legacyBest : 0
    );
    stateRef.current = createInitialState(tableBest, tbl);
    syncHud();
  }, [syncHud]);

  // Responsive HiDPI canvas sizing that fits cleanly inside available height/width
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      const rect = stage.getBoundingClientRect();
      // Account for the 3px cabinet bezel border on each side
      const availW = rect.width - 8;
      const availH = rect.height - 8;
      if (availW <= 0 || availH <= 0) return;
      const aspect = W / H;
      let cssH = availH;
      let cssW = cssH * aspect;
      if (cssW > availW) {
        cssW = availW;
        cssH = cssW / aspect;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelW = Math.max(1, Math.round(cssW * dpr));
      const pixelH = Math.max(1, Math.round(cssH * dpr));

      canvas.style.width = `${Math.floor(cssW)}px`;
      canvas.style.height = `${Math.floor(cssH)}px`;
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(stage);
    window.addEventListener("resize", updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  const triggerNudge = useCallback(() => {
    const s = stateRef.current;
    if (!s.inPlayfield || s.paused || s.gameOver || s.tilted || s.nudgeCooldown > 0) return;
    s.nudgeCooldown = NUDGE_COOLDOWN;
    s.nudgeDecayTimer = 0;
    s.nudgeWarnings += 1;

    if (s.nudgeWarnings >= 3) {
      s.tilted = true;
      s.input.left = false;
      s.input.right = false;
      s.shake = Math.max(s.shake, 11);
      spawnPopup(s, PLAY_CX, 320, "TILT!", "#ef4444", 1.35);
      playSound("piece", soundEnabledRef.current);
    } else {
      s.ball.vx += (Math.random() - 0.5) * 145;
      s.ball.vy -= 105;
      s.shake = Math.max(s.shake, 5.2);
      const msg = s.nudgeWarnings === 2 ? "DANGER!" : "WARN 1/3";
      spawnPopup(s, s.ball.x, s.ball.y - 18, msg, s.nudgeWarnings === 2 ? "#f97316" : "#fbbf24", 0.95);
      playSound("piece", soundEnabledRef.current);
    }
    syncHud();
  }, [syncHud]);

  const togglePause = useCallback(() => {
    const s = stateRef.current;
    if (s.gameOver) return;
    s.paused = !s.paused;
    if (s.paused) {
      s.input.left = false;
      s.input.right = false;
      s.input.launch = false;
    }
    syncHud();
  }, [syncHud]);

  // Keyboard controls + blur safety
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || tableModalOpenRef.current) return;
      const s = stateRef.current;
      const key = e.key;
      const code = e.code;

      if (code === "KeyA" || key === "ArrowLeft" || code === "KeyZ") {
        e.preventDefault();
        if (!s.input.left && !s.paused && !s.gameOver) {
          playSound("tick", soundEnabledRef.current);
        }
        s.input.left = true;
      } else if (code === "KeyD" || key === "ArrowRight" || key === "/") {
        e.preventDefault();
        if (!s.input.right && !s.paused && !s.gameOver) {
          playSound("tick", soundEnabledRef.current);
        }
        s.input.right = true;
      } else if (code === "Space" || key === "ArrowDown") {
        e.preventDefault();
        s.input.launch = true;
      } else if ((key === "ArrowUp" || key === "Shift") && !e.repeat) {
        e.preventDefault();
        triggerNudge();
      } else if (code === "KeyP" && !e.repeat) {
        e.preventDefault();
        togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const s = stateRef.current;
      const key = e.key;
      const code = e.code;

      if (code === "KeyA" || key === "ArrowLeft" || code === "KeyZ") {
        s.input.left = false;
      } else if (code === "KeyD" || key === "ArrowRight" || key === "/") {
        s.input.right = false;
      } else if (code === "Space" || key === "ArrowDown") {
        s.input.launch = false;
      }
    };

    const onBlur = () => {
      const s = stateRef.current;
      s.input.left = false;
      s.input.right = false;
      s.input.launch = false;
    };

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [triggerNudge, togglePause]);

  // Main 60fps requestAnimationFrame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const handleGameOver = (finalScore: number) => {
      const s = stateRef.current;
      saveArcadeHighScore("pinball", finalScore);

      if (!runCommitRef.current) {
        runCommitRef.current = true;
        const prev = progressRef.current;
        const tblId = s.table.id;
        const candidate: PinballProgress = {
          ...prev,
          bestScore: Math.max(prev.bestScore, finalScore),
          bestByTable: {
            ...prev.bestByTable,
            [tblId]: Math.max(prev.bestByTable[tblId] ?? 0, finalScore),
          },
          totalScore: prev.totalScore + finalScore,
          highestMultiplier: Math.max(prev.highestMultiplier, s.maxMultiplierReached),
          gamesPlayed: prev.gamesPlayed + 1,
        };
        const { progress: nextProg, newlyUnlocked } = evaluatePinballUnlocks(candidate);
        progressRef.current = nextProg;
        setProgress(nextProg);
        savePinballProgress(nextProg);
        s.best = Math.max(s.best, nextProg.bestByTable[tblId] ?? 0);
        if (newlyUnlocked.length > 0) {
          showUnlockToast(newlyUnlocked[0]);
          playSound("win", soundEnabledRef.current);
        }
      }

      if (!s.finishedDispatched && viewPhaseRef.current === "playing") {
        s.finishedDispatched = true;
        onActionRef.current({
          type: "finish",
          score: finalScore,
          summary: `${s.table.name} • Final score: ${finalScore.toLocaleString()}`,
        });
      }
    };

    const checkLiveUnlocks = (s: PinballState) => {
      const prev = progressRef.current;
      if (prev.unlockedIds.length >= PINBALL_TABLES.length) return;
      const liveBest = Math.max(prev.bestScore, s.score);
      const liveTotal = prev.totalScore + s.score;
      const liveMulti = Math.max(prev.highestMultiplier, s.maxMultiplierReached);
      const needsCheck =
        liveBest > prev.bestScore ||
        liveMulti > prev.highestMultiplier ||
        liveTotal >= 9000;
      if (!needsCheck) return;

      const { progress: evaluated, newlyUnlocked } = evaluatePinballUnlocks({
        ...prev,
        bestScore: liveBest,
        totalScore: liveTotal,
        highestMultiplier: liveMulti,
      });
      if (newlyUnlocked.length > 0) {
        // Persist newly unlocked IDs & live bests without double-adding totalScore
        const updated: PinballProgress = {
          ...prev,
          unlockedIds: evaluated.unlockedIds,
          bestScore: liveBest,
          highestMultiplier: liveMulti,
        };
        progressRef.current = updated;
        setProgress(updated);
        savePinballProgress(updated);
        showUnlockToast(newlyUnlocked[0]);
        playSound("win", soundEnabledRef.current);
      }
    };

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), MAX_DT);

      const s = stateRef.current;
      const prevScore = s.score;
      const prevMulti = s.maxMultiplierReached;
      stepSimulation(s, dt, soundEnabledRef.current, handleGameOver);
      if (!s.gameOver && (s.score !== prevScore || s.maxMultiplierReached !== prevMulti)) {
        checkLiveUnlocks(s);
      }

      const scaleX = canvas.width / W;
      const scaleY = canvas.height / H;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      renderPlayfield(ctx, s);

      syncHud();
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [syncHud, showUnlockToast]);

  // Pointer control helpers for on-screen buttons
  const setLeft = (active: boolean) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const s = stateRef.current;
    if (active && !s.input.left && !s.paused && !s.gameOver) {
      playSound("tick", soundEnabledRef.current);
    }
    s.input.left = active;
  };

  const setRight = (active: boolean) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const s = stateRef.current;
    if (active && !s.input.right && !s.paused && !s.gameOver) {
      playSound("tick", soundEnabledRef.current);
    }
    s.input.right = active;
  };

  const setLaunch = (active: boolean) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    stateRef.current.input.launch = active;
  };

  const pal = activeTable.palette;
  const rolloverWord = activeTable.rolloverLabels.join("-");
  const unlockedCount = progress.unlockedIds.length;

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col lg:flex-row items-center justify-center gap-2.5 lg:gap-6 px-3 py-2 sm:py-3 overflow-hidden select-none">
      {/* Live Unlock Toast */}
      {unlockToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#12131a]/95 border border-[#d9ab4e]/60 shadow-[0_12px_36px_rgba(0,0,0,0.7),0_0_24px_rgba(217,171,78,0.25)] backdrop-blur-md">
          <div className="w-8 h-8 rounded-xl bg-[#d9ab4e]/20 border border-[#d9ab4e]/40 text-[#f0c975] flex items-center justify-center shrink-0">
            <Unlock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#f0c975]">
              Table Unlocked!
            </div>
            <div className="text-sm font-semibold text-[#f5f0e6] truncate">
              {unlockToast.name} — {unlockToast.subtitle}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSelectTable(unlockToast.id)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#d9ab4e] text-[#14110b] hover:bg-[#e6bc67] transition-colors shrink-0 cursor-pointer"
          >
            Play Now
          </button>
        </div>
      )}

      {/* Mobile / Tablet Compact Top HUD */}
      <div
        className="w-full max-w-[440px] lg:hidden shrink-0 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl border shadow-lg backdrop-blur-md"
        style={{ background: pal.hudBg, borderColor: pal.hudBorder }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <div className="text-[9px] uppercase tracking-widest text-white/60 font-semibold">
              Score
            </div>
            <div
              className="text-base font-black font-mono tabular-nums leading-tight"
              style={{ color: pal.hudAccent }}
            >
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div className="h-6 w-px bg-white/10" />
          <div>
            <div className="text-[9px] uppercase tracking-widest text-amber-300/75 font-semibold">
              Best
            </div>
            <div className="text-sm font-bold font-mono text-amber-200 tabular-nums leading-tight">
              {hud.best.toLocaleString()}
            </div>
          </div>
          <div className="h-6 w-px bg-white/10" />
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-cyan-200 tabular-nums">
              {hud.ballNum}/{activeTable.totalBalls}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-white/10 border border-white/20 text-white">
              {hud.multiplier}×
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={openTableModal}
            className="h-8 px-2 bg-amber-400/15 border-amber-300/35 text-amber-200 hover:bg-amber-400/25 text-[11px] gap-1"
            title="Switch or unlock pinball tables"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {unlockedCount}/{PINBALL_TABLES.length}
            </span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={triggerNudge}
            disabled={!hud.nudgeReady}
            className="h-8 px-2 bg-white/10 border-white/15 text-white hover:bg-white/20"
            title="Nudge table (Shift / ↑)"
          >
            <Zap className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={togglePause}
            disabled={hud.gameOver}
            className="h-8 px-2 bg-white/10 border-white/15 text-white hover:bg-white/20"
            title={hud.paused ? "Resume (P)" : "Pause (P)"}
          >
            {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>

      {/* Desktop Left HUD */}
      <aside
        className="hidden lg:flex w-52 shrink-0 flex-col gap-3 p-4 rounded-2xl border shadow-xl backdrop-blur-md"
        style={{ background: pal.hudBg, borderColor: pal.hudBorder }}
      >
        <div className="flex items-center gap-2 pb-2 border-b border-white/10">
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: pal.hudAccent }} />
          <div className="min-w-0">
            <div className="text-xs font-extrabold uppercase tracking-[0.16em] text-white truncate">
              {activeTable.name}
            </div>
            <div className="text-[10px] text-white/55 truncate flex items-center gap-1.5">
              <span className="text-amber-300/90 font-bold">Lv. {activeTable.level}</span>
              <span>•</span>
              <span className="truncate">{activeTable.subtitle}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openTableModal}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-400/12 hover:bg-amber-400/20 border border-amber-300/35 text-xs font-semibold text-amber-200 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            Levels
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-black/35 font-mono text-[10px] text-amber-100">
            {unlockedCount}/{PINBALL_TABLES.length}
          </span>
        </button>

        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-black/40 border border-white/12">
            <div className="text-[10px] uppercase tracking-widest text-white/60 font-semibold">
              Score
            </div>
            <div
              className="text-2xl font-black font-mono tabular-nums tracking-tight"
              style={{ color: pal.hudAccent }}
            >
              {hud.score.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black/40 border border-amber-500/20">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-amber-300/80 font-semibold">
              <Trophy className="w-3 h-3" />
              Table Best
            </div>
            <div className="text-lg font-bold font-mono text-amber-200 tabular-nums">
              {hud.best.toLocaleString()}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-black/40 border border-cyan-500/20">
              <div className="text-[10px] uppercase tracking-widest text-cyan-300/80 font-semibold">
                Ball
              </div>
              <div className="text-lg font-extrabold font-mono text-cyan-200 tabular-nums">
                {hud.ballNum}/{activeTable.totalBalls}
              </div>
              <div className="flex gap-1 mt-1">
                {Array.from({ length: activeTable.totalBalls }).map((_, idx) => {
                  const remaining = idx >= hud.ballNum - 1 && !hud.gameOver;
                  const active = idx === hud.ballNum - 1 && !hud.gameOver;
                  return (
                    <span
                      key={idx}
                      className={`w-2 h-2 rounded-full transition-all ${
                        active
                          ? "bg-cyan-300 shadow-[0_0_6px_#22d3ee]"
                          : remaining
                            ? "bg-slate-400/70"
                            : "bg-white/10"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-black/40 border border-white/15">
              <div className="text-[10px] uppercase tracking-widest text-white/65 font-semibold">
                Multi
              </div>
              <div className="text-lg font-black font-mono text-white tabular-nums">
                {hud.multiplier}×
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 mt-1.5 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.round((hud.multiplier / activeTable.maxMultiplier) * 100)}%`,
                    background: pal.hudAccent,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
          <Button
            variant="secondary"
            size="sm"
            onClick={togglePause}
            disabled={hud.gameOver}
            className="w-full h-9 bg-white/10 border-white/15 text-white hover:bg-white/18"
          >
            {hud.paused ? (
              <>
                <Play className="w-3.5 h-3.5" /> Resume
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" /> Pause
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={triggerNudge}
            disabled={!hud.nudgeReady}
            className={`w-full h-9 border ${
              hud.tilted
                ? "bg-red-500/25 border-red-400/50 text-red-200"
                : hud.nudgeWarnings > 0
                  ? "bg-amber-500/20 border-amber-400/45 text-amber-200 hover:bg-amber-500/30"
                  : "bg-white/10 border-white/15 text-white hover:bg-white/18"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />{" "}
            {hud.tilted
              ? "TILTED!"
              : hud.nudgeWarnings > 0
                ? `Nudge (${hud.nudgeWarnings}/3)`
                : "Nudge"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => resetRun()}
            disabled={view.phase !== "playing"}
            className="w-full h-8 text-xs text-white/70 hover:text-white"
          >
            <RotateCcw className="w-3 h-3" /> Restart
          </Button>
        </div>
      </aside>

      {/* Center Pinball Cabinet + On-Screen Controls */}
      <div className="flex-1 min-h-0 h-full w-full max-w-[460px] flex flex-col items-center justify-center gap-2">
        <div
          ref={stageRef}
          className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
        >
          <div
            className="relative rounded-[22px] p-[3px]"
            style={{ background: pal.frameGradient, boxShadow: pal.frameShadow }}
          >
            <canvas
              ref={canvasRef}
              className="block rounded-[19px] touch-none"
              style={{ background: pal.bezelFill }}
              aria-label={`${activeTable.name} pinball playfield`}
            />
          </div>
        </div>

        {/* Crisp On-Screen Touch / Mouse Controls */}
        <div className="w-full max-w-[420px] shrink-0 grid grid-cols-3 gap-2">
          <button
            type="button"
            onPointerDown={setLeft(true)}
            onPointerUp={setLeft(false)}
            onPointerLeave={setLeft(false)}
            onPointerCancel={setLeft(false)}
            className="h-11 sm:h-12 rounded-xl font-extrabold text-xs sm:text-sm tracking-wide text-pink-100 bg-gradient-to-b from-pink-500/35 to-fuchsia-900/60 border border-pink-400/50 shadow-md shadow-pink-950/50 active:scale-95 active:from-pink-400/60 active:border-pink-200 transition-all cursor-pointer touch-none"
          >
            ◀ LEFT FLIP
          </button>
          <button
            type="button"
            onPointerDown={setLaunch(true)}
            onPointerUp={setLaunch(false)}
            onPointerLeave={setLaunch(false)}
            onPointerCancel={setLaunch(false)}
            className={`h-11 sm:h-12 rounded-xl font-black text-xs sm:text-sm tracking-wider border shadow-md active:scale-95 transition-all cursor-pointer touch-none ${
              hud.inShooter && !hud.gameOver
                ? "text-amber-950 bg-gradient-to-b from-amber-300 to-amber-500 border-amber-200 shadow-amber-500/35"
                : "text-amber-100/80 bg-gradient-to-b from-amber-500/20 to-amber-950/50 border-amber-400/30"
            }`}
          >
            LAUNCH
          </button>
          <button
            type="button"
            onPointerDown={setRight(true)}
            onPointerUp={setRight(false)}
            onPointerLeave={setRight(false)}
            onPointerCancel={setRight(false)}
            className="h-11 sm:h-12 rounded-xl font-extrabold text-xs sm:text-sm tracking-wide text-cyan-100 bg-gradient-to-b from-cyan-500/35 to-indigo-900/60 border border-cyan-400/50 shadow-md shadow-cyan-950/50 active:scale-95 active:from-cyan-400/60 active:border-cyan-200 transition-all cursor-pointer touch-none"
          >
            RIGHT FLIP ▶
          </button>
        </div>
      </div>

      {/* Wide Desktop Right Scoring & Controls Card (balances cabinet visually) */}
      <aside
        className="hidden xl:flex w-52 shrink-0 flex-col gap-3 p-4 rounded-2xl border backdrop-blur-md text-xs text-white/80"
        style={{ background: pal.hudBg, borderColor: pal.hudBorder }}
      >
        <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-cyan-300/85 pb-1.5 border-b border-white/10">
          Scoring (Max {activeTable.maxMultiplier}×)
        </div>
        <ul className="space-y-1.5 text-[11px]">
          <li className="flex justify-between">
            <span style={{ color: pal.leftAccent }}>Pop Bumpers ({activeTable.bumpers.length})</span>
            <span className="font-mono font-bold">{activeTable.bumperPoints} × M</span>
          </li>
          <li className="flex justify-between">
            <span style={{ color: pal.rightAccent }}>Slingshots</span>
            <span className="font-mono font-bold">{activeTable.slingPoints} × M</span>
          </li>
          <li className="flex justify-between">
            <span className="text-white/80">{rolloverWord} Lane</span>
            <span className="font-mono font-bold">{activeTable.rolloverPoints} × M</span>
          </li>
          <li className="flex justify-between">
            <span className="text-white/80">{rolloverWord} Clear</span>
            <span className="font-mono font-bold">{activeTable.rolloverClearBonus} × M</span>
          </li>
          <li className="flex justify-between">
            <span style={{ color: pal.targetColor }}>
              Drop Target{activeTable.hasRightDropBank ? "s (2×)" : ""}
            </span>
            <span className="font-mono font-bold">{activeTable.dropTargetPoints} × M</span>
          </li>
          <li className="flex justify-between">
            <span className="text-yellow-300">Bank Clear</span>
            <span className="font-mono font-bold">+1× &amp; 400</span>
          </li>
          {activeTable.posts.length > 0 && (
            <li className="flex justify-between">
              <span className="text-emerald-300">
                {activeTable.posts[0].label ? "Save Post" : `Kick Posts (${activeTable.posts.length})`}
              </span>
              <span className="font-mono font-bold">{activeTable.posts[0].points} × M</span>
            </li>
          )}
        </ul>

        <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-white/70 pt-2 pb-1.5 border-t border-b border-white/10">
          Controls
        </div>
        <div className="space-y-1.5 text-[11px] text-white/75">
          <div className="flex justify-between gap-2">
            <span>Launch</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">Space / ↓</kbd>
          </div>
          <div className="flex justify-between gap-2">
            <span>Left Flip</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">A / ← / Z</kbd>
          </div>
          <div className="flex justify-between gap-2">
            <span>Right Flip</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">D / → / /</kbd>
          </div>
          <div className="flex justify-between gap-2">
            <span>Nudge</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">Shift / ↑</kbd>
          </div>
          <div className="flex justify-between gap-2">
            <span>Pause</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">P</kbd>
          </div>
        </div>
      </aside>

      <TableSelectModal
        open={tableModalOpen}
        onClose={closeTableModal}
        progress={progress}
        activeTableId={activeTableId}
        onSelectTable={handleSelectTable}
      />
    </div>
  );
}
