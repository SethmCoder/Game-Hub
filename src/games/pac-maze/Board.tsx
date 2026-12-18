"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Cherry,
  Pause,
  Play,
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

const COLS = 19;
const ROWS = 21;
const TILE = 30;
const LOGICAL_W = COLS * TILE; // 570
const LOGICAL_H = ROWS * TILE; // 630
const TUNNEL_ROW = 9;

// Symmetric 19x21 classic arcade maze
const MAZE_TEMPLATE: readonly string[] = [
  "###################",
  "#........#........#",
  "#o##.###.#.###.##o#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.###.#.###.####",
  "####.#       #.####",
  "####.# ##-## #.####",
  "T   .  #GGG#  .   T",
  "####.# ##### #.####",
  "####.#       #.####",
  "####.# ##### #.####",
  "#........#........#",
  "#.##.###.#.###.##.#",
  "#o.#.....P.....#.o#",
  "##.#.#.#####.#.#.##",
  "#....#...#...#....#",
  "#.######.#.######.#",
  "#.................#",
  "###################",
];

type Dir = "up" | "down" | "left" | "right";
type GhostName = "blinky" | "pinky" | "inky" | "clyde";
type GhostMode = "house" | "exiting" | "active" | "eaten" | "entering";
type SimPhase = "ready" | "playing" | "paused" | "dying" | "levelclear" | "gameover";

const ALL_DIRS: readonly Dir[] = ["up", "left", "down", "right"];
const DX: Record<Dir, number> = { up: 0, down: 0, left: -1, right: 1 };
const DY: Record<Dir, number> = { up: -1, down: 1, left: 0, right: 0 };
const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

const PELLET_PTS = 10;
const POWER_PTS = 50;
const FRUIT_PTS = 300;
const GHOST_COMBO_PTS = [200, 400, 800, 1600] as const;

const MODE_SCHEDULE: readonly { mode: "scatter" | "chase"; duration: number }[] = [
  { mode: "scatter", duration: 7 },
  { mode: "chase", duration: 20 },
  { mode: "scatter", duration: 7 },
  { mode: "chase", duration: 20 },
  { mode: "scatter", duration: 5 },
  { mode: "chase", duration: 20 },
  { mode: "scatter", duration: 5 },
  { mode: "chase", duration: Infinity },
];

const PAC_SPAWN = { x: 9, y: 15 };
const FRUIT_SPAWN = { x: 9, y: 11 };
const HOUSE_EXIT = { x: 9, y: 7 };
const HOUSE_CENTER = { x: 9, y: 9 };

interface GhostDef {
  name: GhostName;
  color: string;
  homeX: number;
  homeY: number;
  scatterX: number;
  scatterY: number;
  releaseDelay: number;
  startOutside?: boolean;
}

const GHOST_DEFS: readonly GhostDef[] = [
  {
    name: "blinky",
    color: "#ff3b5c",
    homeX: 9,
    homeY: 9,
    scatterX: COLS - 2,
    scatterY: 1,
    releaseDelay: 0,
    startOutside: true,
  },
  {
    name: "pinky",
    color: "#ff85d0",
    homeX: 9,
    homeY: 9,
    scatterX: 1,
    scatterY: 1,
    releaseDelay: 1.8,
  },
  {
    name: "inky",
    color: "#22e5ff",
    homeX: 8,
    homeY: 9,
    scatterX: COLS - 2,
    scatterY: ROWS - 2,
    releaseDelay: 4.5,
  },
  {
    name: "clyde",
    color: "#ff9f2e",
    homeX: 10,
    homeY: 9,
    scatterX: 1,
    scatterY: ROWS - 2,
    releaseDelay: 7.5,
  },
];

interface Ghost {
  def: GhostDef;
  x: number;
  y: number;
  dir: Dir;
  mode: GhostMode;
  releaseTimer: number;
  frightened: boolean;
  bobPhase: number;
}

interface PacState {
  x: number;
  y: number;
  dir: Dir | null;
  facing: Dir;
  queuedDir: Dir | null;
  mouthPhase: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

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

interface SimState {
  phase: SimPhase;
  phaseTimer: number;
  hitstopTimer: number;
  elapsed: number;

  score: number;
  level: number;
  lives: number;

  pellets: Uint8Array; // 0 = empty, 1 = dot, 2 = power
  totalPellets: number;
  pelletsRemaining: number;
  fruitThresholds: [number, number];
  fruitsSpawned: number;
  fruitTimer: number;
  fruitActive: boolean;

  modeIndex: number;
  modeTimer: number;
  frightTimer: number;
  ghostCombo: number;

  pac: PacState;
  ghosts: Ghost[];
  particles: Particle[];
  popups: FloatingText[];
}

interface HudState {
  score: number;
  highScore: number;
  level: number;
  lives: number;
  phase: SimPhase;
  fruitActive: boolean;
}

function wrapCol(c: number): number {
  return ((c % COLS) + COLS) % COLS;
}

function wrapX(x: number): number {
  if (x < -0.5) return x + COLS;
  if (x >= COLS - 0.5) return x - COLS;
  return x;
}

function isWall(c: number, r: number): boolean {
  if (r < 0 || r >= ROWS) return true;
  if (r === TUNNEL_ROW) {
    return MAZE_TEMPLATE[r][wrapCol(c)] === "#";
  }
  if (c < 0 || c >= COLS) return true;
  return MAZE_TEMPLATE[r][c] === "#";
}

function isWalkable(c: number, r: number, allowGate: boolean, allowHouse: boolean): boolean {
  if (r < 0 || r >= ROWS) return false;
  if (r !== TUNNEL_ROW && (c < 0 || c >= COLS)) return false;
  const ch = MAZE_TEMPLATE[r][wrapCol(c)];
  if (ch === "#") return false;
  if (ch === "-") return allowGate;
  if (ch === "G") return allowHouse;
  return true;
}

function buildPellets(): { pellets: Uint8Array; total: number } {
  const pellets = new Uint8Array(COLS * ROWS);
  let total = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = MAZE_TEMPLATE[r][c];
      if (ch === ".") {
        pellets[r * COLS + c] = 1;
        total++;
      } else if (ch === "o") {
        pellets[r * COLS + c] = 2;
        total++;
      }
    }
  }
  return { pellets, total };
}

function createGhosts(level: number): Ghost[] {
  const delayScale = Math.max(0.45, 1 - (level - 1) * 0.12);
  return GHOST_DEFS.map((def, i) => {
    if (def.startOutside) {
      return {
        def,
        x: HOUSE_EXIT.x,
        y: HOUSE_EXIT.y,
        dir: "left",
        mode: "active",
        releaseTimer: 0,
        frightened: false,
        bobPhase: i * 1.3,
      };
    }
    return {
      def,
      x: def.homeX,
      y: def.homeY,
      dir: "up",
      mode: "house",
      releaseTimer: def.releaseDelay * delayScale,
      frightened: false,
      bobPhase: i * 1.3,
    };
  });
}

function createPac(): PacState {
  return {
    x: PAC_SPAWN.x,
    y: PAC_SPAWN.y,
    dir: null,
    facing: "left",
    queuedDir: null,
    mouthPhase: 0,
  };
}

function createInitialSim(level = 1, score = 0, lives = 3): SimState {
  const { pellets, total } = buildPellets();
  return {
    phase: "ready",
    phaseTimer: 1.15,
    hitstopTimer: 0,
    elapsed: 0,
    score,
    level,
    lives,
    pellets,
    totalPellets: total,
    pelletsRemaining: total,
    fruitThresholds: [Math.round(total * 0.3), Math.round(total * 0.7)],
    fruitsSpawned: 0,
    fruitTimer: 0,
    fruitActive: false,
    modeIndex: 0,
    modeTimer: MODE_SCHEDULE[0].duration,
    frightTimer: 0,
    ghostCombo: 0,
    pac: createPac(),
    ghosts: createGhosts(level),
    particles: [],
    popups: [],
  };
}

function moveToward(
  x: number,
  y: number,
  tx: number,
  ty: number,
  maxDist: number
): { x: number; y: number; arrived: boolean } {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy);
  if (d <= maxDist) {
    return { x: tx, y: ty, arrived: true };
  }
  return {
    x: x + (dx / d) * maxDist,
    y: y + (dy / d) * maxDist,
    arrived: false,
  };
}

function distSqWrapped(ax: number, ay: number, bx: number, by: number): number {
  let dx = Math.abs(ax - bx);
  if (dx > COLS / 2) dx = COLS - dx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function spawnBurst(
  sim: SimState,
  tx: number,
  ty: number,
  color: string,
  count: number,
  speed = 130
) {
  const px = tx * TILE + TILE / 2;
  const py = ty * TILE + TILE / 2;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
    const spd = speed * (0.45 + Math.random() * 0.75);
    const maxLife = 0.28 + Math.random() * 0.25;
    sim.particles.push({
      x: px,
      y: py,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      color,
      size: 2.2 + Math.random() * 2.5,
      life: maxLife,
      maxLife,
    });
  }
}

function addPopup(sim: SimState, tx: number, ty: number, text: string, color: string) {
  sim.popups.push({
    x: tx * TILE + TILE / 2,
    y: ty * TILE + TILE / 2,
    text,
    color,
    life: 0.9,
    maxLife: 0.9,
  });
}

function getGhostTarget(sim: SimState, ghost: Ghost): { x: number; y: number } {
  if (ghost.mode === "eaten") {
    return HOUSE_EXIT;
  }
  const waveMode = MODE_SCHEDULE[sim.modeIndex]?.mode ?? "chase";
  if (waveMode === "scatter") {
    return { x: ghost.def.scatterX, y: ghost.def.scatterY };
  }

  const px = Math.round(sim.pac.x);
  const py = Math.round(sim.pac.y);
  const f = sim.pac.facing;

  switch (ghost.def.name) {
    case "blinky":
      return { x: px, y: py };
    case "pinky":
      return { x: px + DX[f] * 4, y: py + DY[f] * 4 };
    case "inky": {
      const pivotX = px + DX[f] * 2;
      const pivotY = py + DY[f] * 2;
      const blinky = sim.ghosts[0];
      const bx = blinky ? Math.round(blinky.x) : HOUSE_EXIT.x;
      const by = blinky ? Math.round(blinky.y) : HOUSE_EXIT.y;
      return {
        x: bx + (pivotX - bx) * 2,
        y: by + (pivotY - by) * 2,
      };
    }
    case "clyde": {
      const d2 = distSqWrapped(ghost.x, ghost.y, sim.pac.x, sim.pac.y);
      if (d2 > 36) return { x: px, y: py };
      return { x: 1, y: ROWS - 2 };
    }
  }
}

function chooseGhostDir(sim: SimState, ghost: Ghost, cx: number, cy: number): Dir {
  const reverse = OPPOSITE[ghost.dir];
  const allowGate = ghost.mode === "eaten";
  const allowHouse = false;

  const candidates: Dir[] = [];
  for (const d of ALL_DIRS) {
    if (d === reverse) continue;
    if (isWalkable(cx + DX[d], cy + DY[d], allowGate, allowHouse)) {
      candidates.push(d);
    }
  }

  if (candidates.length === 0) {
    if (isWalkable(cx + DX[reverse], cy + DY[reverse], allowGate, allowHouse)) {
      return reverse;
    }
    return ghost.dir;
  }

  if (candidates.length === 1) return candidates[0];

  if (ghost.frightened && ghost.mode === "active") {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  const target = getGhostTarget(sim, ghost);
  let bestDir = candidates[0];
  let bestDist = Infinity;
  for (const d of candidates) {
    const nx = cy === TUNNEL_ROW ? wrapCol(cx + DX[d]) : cx + DX[d];
    const ny = cy + DY[d];
    const d2 = (nx - target.x) ** 2 + (ny - target.y) ** 2;
    if (d2 < bestDist) {
      bestDist = d2;
      bestDir = d;
    }
  }
  return bestDir;
}

function stepPac(pac: PacState, dist: number): void {
  if (pac.queuedDir && pac.dir && pac.queuedDir === OPPOSITE[pac.dir]) {
    pac.dir = pac.queuedDir;
    pac.facing = pac.dir;
  }

  let remaining = dist;
  while (remaining > 1e-6) {
    if (!pac.dir) {
      const cx = wrapCol(Math.round(pac.x));
      const cy = Math.round(pac.y);
      if (pac.queuedDir && isWalkable(cx + DX[pac.queuedDir], cy + DY[pac.queuedDir], false, false)) {
        pac.x = cx;
        pac.y = cy;
        pac.dir = pac.queuedDir;
        pac.facing = pac.dir;
      } else {
        break;
      }
    }

    const dx = DX[pac.dir];
    const dy = DY[pac.dir];
    if (dx !== 0) pac.y = Math.round(pac.y);
    if (dy !== 0) pac.x = wrapX(Math.round(pac.x));

    const rx = Math.round(pac.x);
    const ry = Math.round(pac.y);
    const atCenter = Math.abs(pac.x - rx) < 1e-5 && Math.abs(pac.y - ry) < 1e-5;

    if (atCenter) {
      const cx = wrapCol(rx);
      const cy = ry;
      pac.x = cx;
      pac.y = cy;

      if (
        pac.queuedDir &&
        pac.queuedDir !== pac.dir &&
        isWalkable(cx + DX[pac.queuedDir], cy + DY[pac.queuedDir], false, false)
      ) {
        pac.dir = pac.queuedDir;
        pac.facing = pac.dir;
      }

      const ndx = DX[pac.dir];
      const ndy = DY[pac.dir];
      if (!isWalkable(cx + ndx, cy + ndy, false, false)) {
        pac.dir = null;
        break;
      }

      const step = Math.min(remaining, 1);
      pac.x = wrapX(pac.x + ndx * step);
      pac.y += ndy * step;
      remaining -= step;
    } else {
      let toCenter = 0;
      if (dx === 1) toCenter = Math.ceil(pac.x) - pac.x;
      else if (dx === -1) toCenter = pac.x - Math.floor(pac.x);
      else if (dy === 1) toCenter = Math.ceil(pac.y) - pac.y;
      else toCenter = pac.y - Math.floor(pac.y);

      if (remaining >= toCenter) {
        pac.x = wrapX(Math.round(pac.x + dx * toCenter));
        pac.y = Math.round(pac.y + dy * toCenter);
        remaining -= toCenter;
      } else {
        pac.x = wrapX(pac.x + dx * remaining);
        pac.y += dy * remaining;
        remaining = 0;
      }
    }
  }
}

function stepGhost(sim: SimState, ghost: Ghost, dt: number): void {
  ghost.bobPhase += dt * 7;

  const baseSpeed = Math.min(6.4, 4.45 + (sim.level - 1) * 0.28);
  const inTunnel = Math.round(ghost.y) === TUNNEL_ROW && (ghost.x < 3.5 || ghost.x > COLS - 4.5);

  if (ghost.mode === "house") {
    ghost.releaseTimer -= dt;
    ghost.y = ghost.def.homeY + Math.sin(ghost.bobPhase) * 0.14;
    if (ghost.releaseTimer <= 0) {
      ghost.mode = "exiting";
      ghost.dir = "up";
    }
    return;
  }

  if (ghost.mode === "exiting") {
    const exitSpeed = 3.2;
    if (Math.abs(ghost.x - HOUSE_CENTER.x) > 0.03) {
      const m = moveToward(ghost.x, ghost.y, HOUSE_CENTER.x, HOUSE_CENTER.y, exitSpeed * dt);
      ghost.x = m.x;
      ghost.y = m.y;
      ghost.dir = ghost.x < HOUSE_CENTER.x ? "right" : "left";
    } else {
      ghost.x = HOUSE_CENTER.x;
      ghost.dir = "up";
      const m = moveToward(ghost.x, ghost.y, HOUSE_EXIT.x, HOUSE_EXIT.y, exitSpeed * dt);
      ghost.x = m.x;
      ghost.y = m.y;
      if (m.arrived) {
        ghost.x = HOUSE_EXIT.x;
        ghost.y = HOUSE_EXIT.y;
        ghost.mode = "active";
        ghost.dir = chooseGhostDir(sim, ghost, HOUSE_EXIT.x, HOUSE_EXIT.y);
      }
    }
    return;
  }

  if (ghost.mode === "entering") {
    const enterSpeed = 5.5;
    ghost.dir = "down";
    const m = moveToward(ghost.x, ghost.y, HOUSE_CENTER.x, HOUSE_CENTER.y, enterSpeed * dt);
    ghost.x = m.x;
    ghost.y = m.y;
    if (m.arrived) {
      ghost.frightened = false;
      ghost.mode = "exiting";
      ghost.dir = "up";
    }
    return;
  }

  let speed = baseSpeed;
  if (ghost.mode === "eaten") {
    speed = 9.8;
  } else if (ghost.frightened) {
    speed = baseSpeed * 0.62;
  } else if (inTunnel) {
    speed = baseSpeed * 0.65;
  }

  let remaining = speed * dt;
  while (remaining > 1e-6) {
    const dx = DX[ghost.dir];
    const dy = DY[ghost.dir];
    if (dx !== 0) ghost.y = Math.round(ghost.y);
    if (dy !== 0) ghost.x = wrapX(Math.round(ghost.x));

    const rx = Math.round(ghost.x);
    const ry = Math.round(ghost.y);
    const atCenter = Math.abs(ghost.x - rx) < 1e-5 && Math.abs(ghost.y - ry) < 1e-5;

    if (atCenter) {
      const cx = wrapCol(rx);
      const cy = ry;
      ghost.x = cx;
      ghost.y = cy;

      if (ghost.mode === "eaten" && cx === HOUSE_EXIT.x && cy === HOUSE_EXIT.y) {
        ghost.mode = "entering";
        ghost.dir = "down";
        return;
      }

      ghost.dir = chooseGhostDir(sim, ghost, cx, cy);
      const ndx = DX[ghost.dir];
      const ndy = DY[ghost.dir];
      const step = Math.min(remaining, 1);
      ghost.x = wrapX(ghost.x + ndx * step);
      ghost.y += ndy * step;
      remaining -= step;
    } else {
      let toCenter = 0;
      if (dx === 1) toCenter = Math.ceil(ghost.x) - ghost.x;
      else if (dx === -1) toCenter = ghost.x - Math.floor(ghost.x);
      else if (dy === 1) toCenter = Math.ceil(ghost.y) - ghost.y;
      else toCenter = ghost.y - Math.floor(ghost.y);

      if (remaining >= toCenter) {
        ghost.x = wrapX(Math.round(ghost.x + dx * toCenter));
        ghost.y = Math.round(ghost.y + dy * toCenter);
        remaining -= toCenter;
      } else {
        ghost.x = wrapX(ghost.x + dx * remaining);
        ghost.y += dy * remaining;
        remaining = 0;
      }
    }
  }
}

function drawMaze(ctx: CanvasRenderingContext2D, sim: SimState) {
  const flashWhite =
    sim.phase === "levelclear" && Math.floor(sim.phaseTimer * 7) % 2 === 0;

  // Subtle floor grid sheen
  ctx.fillStyle = "#040611";
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Subtle filled wall interiors
  ctx.fillStyle = flashWhite ? "rgba(186, 230, 253, 0.16)" : "rgba(18, 42, 108, 0.34)";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (MAZE_TEMPLATE[r][c] === "#") {
        ctx.fillRect(c * TILE + 2, r * TILE + 2, TILE - 4, TILE - 4);
      }
    }
  }

  // Crisp neon-blue exposed wall borders
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const strokeEdges = (strokeStyle: string, lineWidth: number) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    const inset = 4;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (MAZE_TEMPLATE[r][c] !== "#") continue;
        const x0 = c * TILE;
        const y0 = r * TILE;
        const x1 = x0 + TILE;
        const y1 = y0 + TILE;
        if (!isWall(c, r - 1)) {
          ctx.moveTo(x0 + (isWall(c - 1, r) ? 0 : inset), y0 + inset);
          ctx.lineTo(x1 - (isWall(c + 1, r) ? 0 : inset), y0 + inset);
        }
        if (!isWall(c, r + 1)) {
          ctx.moveTo(x0 + (isWall(c - 1, r) ? 0 : inset), y1 - inset);
          ctx.lineTo(x1 - (isWall(c + 1, r) ? 0 : inset), y1 - inset);
        }
        if (!isWall(c - 1, r)) {
          ctx.moveTo(x0 + inset, y0 + (isWall(c, r - 1) ? 0 : inset));
          ctx.lineTo(x0 + inset, y1 - (isWall(c, r + 1) ? 0 : inset));
        }
        if (!isWall(c + 1, r)) {
          ctx.moveTo(x1 - inset, y0 + (isWall(c, r - 1) ? 0 : inset));
          ctx.lineTo(x1 - inset, y1 - (isWall(c, r + 1) ? 0 : inset));
        }
      }
    }
    ctx.stroke();
  };

  strokeEdges(flashWhite ? "rgba(255,255,255,0.45)" : "rgba(37, 99, 235, 0.35)", 7);
  strokeEdges(flashWhite ? "#e0f2fe" : "#3b82f6", 2.6);
  ctx.restore();

  // Ghost house gate
  ctx.save();
  ctx.strokeStyle = "#f9a8d4";
  ctx.shadowColor = "#f472b6";
  ctx.shadowBlur = 8;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(9 * TILE + 2, 8 * TILE + TILE / 2);
  ctx.lineTo(10 * TILE - 2, 8 * TILE + TILE / 2);
  ctx.stroke();
  ctx.restore();

  // Tunnel arrows
  ctx.save();
  ctx.fillStyle = "rgba(56, 189, 248, 0.32)";
  const ty = TUNNEL_ROW * TILE + TILE / 2;
  ctx.beginPath();
  ctx.moveTo(6, ty);
  ctx.lineTo(14, ty - 5);
  ctx.lineTo(14, ty + 5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(LOGICAL_W - 6, ty);
  ctx.lineTo(LOGICAL_W - 14, ty - 5);
  ctx.lineTo(LOGICAL_W - 14, ty + 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPellets(ctx: CanvasRenderingContext2D, sim: SimState) {
  const pulse = 0.78 + Math.sin(sim.elapsed * 6.5) * 0.22;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const val = sim.pellets[r * COLS + c];
      if (val === 0) continue;
      const cx = c * TILE + TILE / 2;
      const cy = r * TILE + TILE / 2;
      if (val === 1) {
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(cx, cy, 2.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.fillStyle = "#fef08a";
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = 12 * pulse;
        ctx.beginPath();
        ctx.arc(cx, cy, 6.2 + pulse * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}

function drawFruit(ctx: CanvasRenderingContext2D, sim: SimState) {
  if (!sim.fruitActive) return;
  const cx = FRUIT_SPAWN.x * TILE + TILE / 2;
  const cy = FRUIT_SPAWN.y * TILE + TILE / 2 + Math.sin(sim.elapsed * 5) * 1.8;

  ctx.save();
  // Stems
  ctx.strokeStyle = "#4ade80";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy + 2);
  ctx.quadraticCurveTo(cx - 2, cy - 8, cx + 2, cy - 10);
  ctx.quadraticCurveTo(cx + 5, cy - 5, cx + 5, cy + 3);
  ctx.stroke();

  // Cherries
  ctx.shadowColor = "#f43f5e";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#e11d48";
  ctx.beginPath();
  ctx.arc(cx - 4.5, cy + 4, 5.2, 0, Math.PI * 2);
  ctx.arc(cx + 4.5, cy + 5, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Specular highlights
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.arc(cx - 6, cy + 2.2, 1.5, 0, Math.PI * 2);
  ctx.arc(cx + 3, cy + 3.2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPac(ctx: CanvasRenderingContext2D, sim: SimState) {
  const { pac } = sim;
  const cx = pac.x * TILE + TILE / 2;
  const cy = pac.y * TILE + TILE / 2;
  const r = 12.2;

  ctx.save();
  ctx.translate(cx, cy);

  if (sim.phase === "dying") {
    const t = Math.min(1, 1 - sim.phaseTimer / 1.05);
    const angle = t * Math.PI;
    ctx.fillStyle = "#facc15";
    ctx.shadowColor = "#eab308";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * (1 - t * 0.25), -Math.PI / 2 + angle, (Math.PI * 3) / 2 - angle);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  let rot = 0;
  if (pac.facing === "right") rot = 0;
  else if (pac.facing === "down") rot = Math.PI / 2;
  else if (pac.facing === "left") rot = Math.PI;
  else rot = -Math.PI / 2;
  ctx.rotate(rot);

  const mouth = pac.dir ? (0.1 + Math.abs(Math.sin(pac.mouthPhase)) * 0.28) * Math.PI : 0.14 * Math.PI;

  ctx.fillStyle = "#facc15";
  ctx.shadowColor = "rgba(250, 204, 21, 0.7)";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGhost(ctx: CanvasRenderingContext2D, sim: SimState, ghost: Ghost) {
  const cx = ghost.x * TILE + TILE / 2;
  const cy = ghost.y * TILE + TILE / 2;
  const r = 11.8;

  const isEaten = ghost.mode === "eaten" || ghost.mode === "entering";
  const isFright = ghost.frightened && !isEaten;
  const blinking = isFright && sim.frightTimer <= 2 && Math.floor(sim.frightTimer * 8) % 2 === 0;

  ctx.save();
  ctx.translate(cx, cy);

  if (!isEaten) {
    const bodyColor = isFright ? (blinking ? "#f8fafc" : "#2563eb") : ghost.def.color;
    ctx.fillStyle = bodyColor;
    ctx.shadowColor = bodyColor;
    ctx.shadowBlur = 10;

    ctx.beginPath();
    ctx.arc(0, -2, r, Math.PI, 0, false);
    ctx.lineTo(r, r - 1);
    const wave = Math.sin(ghost.bobPhase * 1.4) * 1.8;
    const bumps = 3;
    const bw = (r * 2) / bumps;
    for (let i = bumps; i >= 1; i--) {
      const bx = -r + i * bw;
      const offset = i % 2 === 0 ? wave : -wave;
      ctx.quadraticCurveTo(bx - bw * 0.5, r - 5 + offset, bx - bw, r - 1);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Eyes
  const lookX = DX[ghost.dir] * 2.1;
  const lookY = DY[ghost.dir] * 2.1;

  if (isFright) {
    ctx.fillStyle = blinking ? "#ef4444" : "#fde68a";
    ctx.beginPath();
    ctx.arc(-4, -3, 2, 0, Math.PI * 2);
    ctx.arc(4, -3, 2, 0, Math.PI * 2);
    ctx.fill();

    // Wavy scared mouth
    ctx.strokeStyle = blinking ? "#ef4444" : "#fde68a";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(-3, 2);
    ctx.lineTo(0, 4);
    ctx.lineTo(3, 2);
    ctx.lineTo(6, 4);
    ctx.stroke();
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(-4.2, -3, 3.3, 4.1, 0, 0, Math.PI * 2);
    ctx.ellipse(4.2, -3, 3.3, 4.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(-4.2 + lookX, -3 + lookY, 1.85, 0, Math.PI * 2);
    ctx.arc(4.2 + lookX, -3 + lookY, 1.85, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export default function PacMazeBoard({
  view,
  onAction,
  events,
  settings,
}: GameBoardProps<ArcadeView, ArcadeAction & GameAction>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim());
  const finishedRef = useRef(false);
  const highScoreRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const propsRef = useRef({ viewPhase: view.phase, onAction, soundEnabled: settings.soundEnabled });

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
    level: 1,
    lives: 3,
    phase: "ready",
    fruitActive: false,
  });

  const syncHud = useCallback((overrideHigh?: number) => {
    const s = simRef.current;
    const hs = overrideHigh !== undefined ? overrideHigh : highScoreRef.current;
    setHud({
      score: s.score,
      highScore: hs,
      level: s.level,
      lives: s.lives,
      phase: s.phase,
      fruitActive: s.fruitActive,
    });
  }, []);

  // Hydrate high score on mount
  useEffect(() => {
    const saved = getArcadeHighScore("pac-maze");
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
    const restartedByEvent = startEventId !== null && startEventId !== lastStartIdRef.current;
    const restartedByPhase = prevPhaseRef.current === "finished" && view.phase === "playing";
    prevPhaseRef.current = view.phase;
    if (restartedByEvent) lastStartIdRef.current = startEventId;

    if (restartedByEvent || restartedByPhase) {
      simRef.current = createInitialSim();
      finishedRef.current = false;
      const saved = getArcadeHighScore("pac-maze");
      highScoreRef.current = saved;
      syncHud(saved);
    }
  }, [startEventId, view.phase, syncHud]);

  const queueDirection = useCallback((dir: Dir) => {
    const sim = simRef.current;
    if (sim.phase === "paused" || sim.phase === "gameover") return;
    sim.pac.queuedDir = dir;
    if (sim.phase === "ready") {
      sim.pac.facing = dir;
    }
  }, []);

  const togglePause = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === "playing") {
      sim.phase = "paused";
      playSound("tick", propsRef.current.soundEnabled);
      syncHud();
    } else if (sim.phase === "paused") {
      sim.phase = "playing";
      playSound("tick", propsRef.current.soundEnabled);
      syncHud();
    }
  }, [syncHud]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const key = e.key;
      if (
        key === "ArrowUp" ||
        key === "ArrowDown" ||
        key === "ArrowLeft" ||
        key === "ArrowRight" ||
        key === " "
      ) {
        e.preventDefault();
      }
      if (key === "ArrowUp" || key === "w" || key === "W") queueDirection("up");
      else if (key === "ArrowDown" || key === "s" || key === "S") queueDirection("down");
      else if (key === "ArrowLeft" || key === "a" || key === "A") queueDirection("left");
      else if (key === "ArrowRight" || key === "d" || key === "D") queueDirection("right");
      else if (key === "p" || key === "P" || key === " ") togglePause();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [queueDirection, togglePause]);

  // DPR Canvas sizing via ResizeObserver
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

      // Update particles & floating popups even during brief transitions
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) sim.particles.splice(i, 1);
      }
      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.y -= 26 * dt;
        pop.life -= dt;
        if (pop.life <= 0) sim.popups.splice(i, 1);
      }

      if (sim.phase === "paused" || sim.phase === "gameover") return;

      if (sim.hitstopTimer > 0) {
        sim.hitstopTimer -= dt;
        return;
      }

      if (sim.phase === "ready") {
        sim.phaseTimer -= dt;
        if (sim.phaseTimer <= 0) {
          sim.phase = "playing";
          if (!sim.pac.queuedDir) sim.pac.queuedDir = "left";
          syncHud();
        }
        return;
      }

      if (sim.phase === "dying") {
        sim.phaseTimer -= dt;
        if (sim.phaseTimer <= 0) {
          sim.lives -= 1;
          if (sim.lives <= 0) {
            sim.phase = "gameover";
            if (saveArcadeHighScore("pac-maze", sim.score)) {
              highScoreRef.current = sim.score;
            }
            syncHud();
            if (!finishedRef.current && viewPhase === "playing") {
              finishedRef.current = true;
              dispatch({
                type: "finish",
                score: sim.score,
                winnerIndex: 0,
                summary: `Scored ${sim.score.toLocaleString()} pts (Level ${sim.level})`,
              });
            }
          } else {
            sim.pac = createPac();
            sim.ghosts = createGhosts(sim.level);
            sim.frightTimer = 0;
            sim.phase = "ready";
            sim.phaseTimer = 1.05;
            syncHud();
          }
        }
        return;
      }

      if (sim.phase === "levelclear") {
        sim.phaseTimer -= dt;
        if (sim.phaseTimer <= 0) {
          const next = createInitialSim(sim.level + 1, sim.score, sim.lives);
          simRef.current = next;
          syncHud();
        }
        return;
      }

      // Playing phase
      if (sim.frightTimer > 0) {
        sim.frightTimer -= dt;
        if (sim.frightTimer <= 0) {
          sim.frightTimer = 0;
          sim.ghostCombo = 0;
          for (const g of sim.ghosts) g.frightened = false;
        }
      } else {
        sim.modeTimer -= dt;
        if (sim.modeTimer <= 0 && sim.modeIndex < MODE_SCHEDULE.length - 1) {
          sim.modeIndex++;
          sim.modeTimer = MODE_SCHEDULE[sim.modeIndex].duration;
          for (const g of sim.ghosts) {
            if (g.mode === "active") {
              const rev = OPPOSITE[g.dir];
              if (isWalkable(Math.round(g.x) + DX[rev], Math.round(g.y) + DY[rev], false, false)) {
                g.dir = rev;
              }
            }
          }
        }
      }

      // Fruit countdown
      if (sim.fruitActive) {
        sim.fruitTimer -= dt;
        if (sim.fruitTimer <= 0) {
          sim.fruitActive = false;
          syncHud();
        }
      }

      // Move Pac-Man
      const pacSpeed = 5.45;
      stepPac(sim.pac, pacSpeed * dt);
      if (sim.pac.dir) {
        sim.pac.mouthPhase += dt * 16;
      }

      // Eat pellet
      const pc = wrapCol(Math.round(sim.pac.x));
      const pr = Math.round(sim.pac.y);
      const pIdx = pr * COLS + pc;
      const pellet = sim.pellets[pIdx];
      let scoreChanged = false;

      if (pellet > 0 && Math.hypot(sim.pac.x - Math.round(sim.pac.x), sim.pac.y - pr) < 0.42) {
        sim.pellets[pIdx] = 0;
        sim.pelletsRemaining -= 1;
        if (pellet === 1) {
          sim.score += PELLET_PTS;
          playSound("tick", soundEnabled);
        } else {
          sim.score += POWER_PTS;
          sim.frightTimer = Math.max(4.5, 7 - (sim.level - 1) * 0.45);
          sim.ghostCombo = 0;
          playSound("chip", soundEnabled);
          spawnBurst(sim, pc, pr, "#fde047", 12, 110);
          for (const g of sim.ghosts) {
            if (g.mode === "active") {
              g.frightened = true;
              const rev = OPPOSITE[g.dir];
              if (isWalkable(Math.round(g.x) + DX[rev], Math.round(g.y) + DY[rev], false, false)) {
                g.dir = rev;
              }
            } else if (g.mode === "house" || g.mode === "exiting") {
              g.frightened = true;
            }
          }
        }
        scoreChanged = true;

        // Check fruit spawn (twice per level)
        const eaten = sim.totalPellets - sim.pelletsRemaining;
        if (
          sim.fruitsSpawned < 2 &&
          eaten >= sim.fruitThresholds[sim.fruitsSpawned]
        ) {
          sim.fruitsSpawned++;
          sim.fruitActive = true;
          sim.fruitTimer = 9;
          syncHud();
        }

        // Level clear
        if (sim.pelletsRemaining <= 0) {
          sim.phase = "levelclear";
          sim.phaseTimer = 1.45;
          sim.fruitActive = false;
          playSound("win", soundEnabled);
          if (sim.score > highScoreRef.current) {
            highScoreRef.current = sim.score;
            saveArcadeHighScore("pac-maze", sim.score);
          }
          syncHud();
          return;
        }
      }

      // Eat cherry
      if (
        sim.fruitActive &&
        Math.hypot(sim.pac.x - FRUIT_SPAWN.x, sim.pac.y - FRUIT_SPAWN.y) < 0.55
      ) {
        sim.fruitActive = false;
        sim.score += FRUIT_PTS;
        scoreChanged = true;
        playSound("win", soundEnabled);
        spawnBurst(sim, FRUIT_SPAWN.x, FRUIT_SPAWN.y, "#fb7185", 14, 130);
        addPopup(sim, FRUIT_SPAWN.x, FRUIT_SPAWN.y, `+${FRUIT_PTS}`, "#fda4af");
      }

      // Move ghosts & check collisions
      for (const g of sim.ghosts) {
        stepGhost(sim, g, dt);
        if (g.mode !== "active") continue;

        const d2 = distSqWrapped(sim.pac.x, sim.pac.y, g.x, g.y);
        if (d2 < 0.42) {
          if (g.frightened) {
            g.mode = "eaten";
            g.frightened = false;
            const pts = GHOST_COMBO_PTS[Math.min(sim.ghostCombo, GHOST_COMBO_PTS.length - 1)];
            sim.ghostCombo++;
            sim.score += pts;
            sim.hitstopTimer = 0.16;
            scoreChanged = true;
            playSound("capture", soundEnabled);
            spawnBurst(sim, g.x, g.y, "#67e8f9", 16, 150);
            addPopup(sim, g.x, g.y, `${pts}`, "#67e8f9");
          } else {
            sim.phase = "dying";
            sim.phaseTimer = 1.05;
            sim.pac.dir = null;
            playSound("capture", soundEnabled);
            spawnBurst(sim, sim.pac.x, sim.pac.y, "#facc15", 18, 120);
            syncHud();
            return;
          }
        }
      }

      if (scoreChanged) {
        if (sim.score > highScoreRef.current) {
          highScoreRef.current = sim.score;
        }
        syncHud();
      }
    };

    const render = () => {
      const sim = simRef.current;
      const scaleX = canvas.width / LOGICAL_W;
      const scaleY = canvas.height / LOGICAL_H;

      ctx.save();
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      drawMaze(ctx, sim);
      drawPellets(ctx, sim);
      drawFruit(ctx, sim);
      drawPac(ctx, sim);

      if (sim.phase !== "dying" && sim.phase !== "gameover") {
        for (const g of sim.ghosts) {
          drawGhost(ctx, sim, g);
        }
      }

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
      ctx.font = "bold 15px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (const pop of sim.popups) {
        ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      // Ready / Level Clear callout
      if (sim.phase === "ready") {
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.shadowColor = "rgba(250,204,21,0.7)";
        ctx.shadowBlur = 10;
        ctx.fillText("READY!", LOGICAL_W / 2, 11 * TILE + TILE / 2);
        ctx.shadowBlur = 0;
      } else if (sim.phase === "levelclear") {
        ctx.fillStyle = "#38bdf8";
        ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.shadowColor = "rgba(56,189,248,0.8)";
        ctx.shadowBlur = 12;
        ctx.fillText(`LEVEL ${sim.level} CLEAR!`, LOGICAL_W / 2, 11 * TILE + TILE / 2);
        ctx.shadowBlur = 0;
      }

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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = swipeStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      queueDirection(dx > 0 ? "right" : "left");
    } else {
      queueDirection(dy > 0 ? "down" : "up");
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = () => {
    swipeStartRef.current = null;
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-3 py-2.5 sm:px-5 sm:py-3 gap-2 select-none">
      {/* HUD */}
      <div className="w-full max-w-[570px] flex items-center justify-between gap-2 rounded-2xl border border-blue-400/25 bg-[#070d20]/85 backdrop-blur-md px-3.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3 sm:gap-5">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-blue-300/70">Score</div>
            <div className="font-mono text-lg sm:text-xl font-bold text-yellow-300 tabular-nums leading-tight">
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-blue-300/70 inline-flex items-center gap-1">
              <Trophy className="w-3 h-3 text-amber-400" />
              Best
            </div>
            <div className="font-mono text-lg sm:text-xl font-bold text-blue-100 tabular-nums leading-tight">
              {hud.highScore.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-blue-300/70">Lvl</div>
            <div className="font-mono text-lg sm:text-xl font-bold text-cyan-300 tabular-nums leading-tight">
              {hud.level}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {hud.fruitActive && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[11px] font-semibold animate-pulse">
              <Cherry className="w-3.5 h-3.5" />
              +300
            </span>
          )}
          <div className="flex items-center gap-1" aria-label={`${hud.lives} lives remaining`}>
            {Array.from({ length: Math.max(0, hud.lives) }).map((_, idx) => (
              <span
                key={idx}
                className="w-4 h-4 rounded-full bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.6)] inline-block"
                style={{
                  clipPath: "polygon(50% 50%, 100% 18%, 100% 0, 0 0, 0 100%, 100% 100%, 100% 82%)",
                }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              togglePause();
            }}
            aria-label={hud.phase === "paused" ? "Resume game" : "Pause game"}
            className="p-2 rounded-xl bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400/35 text-blue-100 transition-colors cursor-pointer"
          >
            {hud.phase === "paused" ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
      >
        <div className="relative rounded-2xl overflow-hidden border border-blue-500/40 shadow-[0_0_40px_rgba(37,99,235,0.3)] bg-[#040611]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Pac-Maze arcade board"
            className="block select-none touch-none"
          />

          {hud.phase === "paused" && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#030612]/70 backdrop-blur-xs">
              <div className="flex flex-col items-center gap-3 px-6 py-4 rounded-2xl bg-[#0a132c]/95 border border-blue-400/40 shadow-2xl">
                <span className="font-mono text-xl font-bold tracking-[0.25em] text-blue-100">
                  PAUSED
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    togglePause();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-blue-500/30 hover:bg-blue-500/45 border border-blue-300/50 text-sm font-semibold text-white cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Resume
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile D-Pad */}
      <div className="sm:hidden grid grid-cols-3 gap-1.5 pt-0.5">
        <div />
        <button
          type="button"
          onPointerDown={() => queueDirection("up")}
          aria-label="Move up"
          className="w-12 h-10 rounded-xl bg-blue-950/80 border border-blue-400/35 flex items-center justify-center text-blue-100 active:bg-blue-600/50 touch-none"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
        <div />
        <button
          type="button"
          onPointerDown={() => queueDirection("left")}
          aria-label="Move left"
          className="w-12 h-10 rounded-xl bg-blue-950/80 border border-blue-400/35 flex items-center justify-center text-blue-100 active:bg-blue-600/50 touch-none"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onPointerDown={() => queueDirection("down")}
          aria-label="Move down"
          className="w-12 h-10 rounded-xl bg-blue-950/80 border border-blue-400/35 flex items-center justify-center text-blue-100 active:bg-blue-600/50 touch-none"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
        <button
          type="button"
          onPointerDown={() => queueDirection("right")}
          aria-label="Move right"
          className="w-12 h-10 rounded-xl bg-blue-950/80 border border-blue-400/35 flex items-center justify-center text-blue-100 active:bg-blue-600/50 touch-none"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>

      {/* Desktop Controls Hint */}
      <div className="hidden sm:flex items-center justify-center gap-4 text-[11px] text-blue-200/70">
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-white mr-1">
            WASD
          </kbd>
          /
          <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-white mx-1">
            Arrows
          </kbd>
          Steer
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-white mr-1">
            P
          </kbd>
          Pause
        </span>
      </div>
    </div>
  );
}
