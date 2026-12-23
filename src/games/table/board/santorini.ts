import { type FrameInput, type VideoDefinition, type VideoStatus } from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawFooter,
  drawHeader,
  drawWoodPanel,
  text,
} from "./shared";

const W = 760;
const H = 760;
const N = 5;
const CELL = 92;
const OX = 150;
const OY = 150;
const PLAYER = 1;
const COMPUTER = 2;

interface Worker {
  x: number;
  y: number;
}

interface State {
  status: VideoStatus;
  heights: number[][];
  player: Worker[];
  computer: Worker[];
  turn: number;
  phase: "select" | "move" | "build";
  selected: number;
  movedFrom: Worker | null;
  think: number;
  message: string;
  hover: { x: number; y: number } | null;
}

function create(): State {
  return {
    status: "ready",
    heights: Array.from({ length: N }, () => Array(N).fill(0)),
    player: [
      { x: 1, y: 4 },
      { x: 3, y: 4 },
    ],
    computer: [
      { x: 1, y: 0 },
      { x: 3, y: 0 },
    ],
    turn: PLAYER,
    phase: "select",
    selected: -1,
    movedFrom: null,
    think: 0,
    message: "Select a worker.",
    hover: null,
  };
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function occupied(s: State, x: number, y: number): boolean {
  return s.player.some((w) => w.x === x && w.y === y) || s.computer.some((w) => w.x === x && w.y === y);
}

function neighbors(x: number, y: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < N && ny < N) out.push({ x: nx, y: ny });
    }
  }
  return out;
}

function canMove(s: State, worker: Worker, x: number, y: number): boolean {
  if (occupied(s, x, y)) return false;
  if (s.heights[y][x] >= 4) return false;
  if (Math.abs(worker.x - x) > 1 || Math.abs(worker.y - y) > 1) return false;
  return s.heights[y][x] - s.heights[worker.y][worker.x] <= 1;
}

function movesFor(s: State, worker: Worker): { x: number; y: number }[] {
  return neighbors(worker.x, worker.y).filter((n) => canMove(s, worker, n.x, n.y));
}

function buildsFor(s: State, worker: Worker): { x: number; y: number }[] {
  return neighbors(worker.x, worker.y).filter((n) => !occupied(s, n.x, n.y) && s.heights[n.y][n.x] < 4);
}

function hasAnyMove(s: State, who: number): boolean {
  const workers = who === PLAYER ? s.player : s.computer;
  return workers.some((w) => movesFor(s, w).length > 0);
}

function finishTurn(s: State): void {
  s.phase = "select";
  s.selected = -1;
  s.movedFrom = null;
  s.turn = s.turn === PLAYER ? COMPUTER : PLAYER;
  if (!hasAnyMove(s, s.turn)) {
    s.status = s.turn === PLAYER ? "over" : "won";
    s.message = s.turn === PLAYER ? "You have no legal move." : "The computer has no legal move.";
    return;
  }
  s.message = s.turn === PLAYER ? "Select a worker." : "Computer is thinking…";
  if (s.turn === COMPUTER) s.think = 0.45;
}

function cellAt(px: number, py: number): { x: number; y: number } | null {
  const x = Math.floor((px - OX) / CELL);
  const y = Math.floor((py - OY) / CELL);
  if (x < 0 || y < 0 || x >= N || y >= N) return null;
  return { x, y };
}

function playComputer(s: State): void {
  type Plan = { wi: number; mx: number; my: number; bx: number; by: number; score: number };
  const plans: Plan[] = [];
  s.computer.forEach((worker, wi) => {
    for (const move of movesFor(s, worker)) {
      const clone: State = {
        ...s,
        heights: s.heights.map((row) => row.slice()),
        player: s.player.map((w) => ({ ...w })),
        computer: s.computer.map((w) => ({ ...w })),
      };
      const heightBefore = clone.heights[worker.y][worker.x];
      clone.computer[wi] = { x: move.x, y: move.y };
      const wins = clone.heights[move.y][move.x] === 3 && heightBefore < 3;
      for (const build of buildsFor(clone, clone.computer[wi])) {
        let score = clone.heights[move.y][move.x] * 8 + Math.random();
        if (wins) score += 1000;
        const nextHeight = clone.heights[build.y][build.x] + 1;
        if (nextHeight === 3) score += 6;
        for (const foe of clone.player) {
          if (Math.abs(foe.x - build.x) <= 1 && Math.abs(foe.y - build.y) <= 1 && clone.heights[foe.y][foe.x] === 2 && nextHeight === 3) score += 40;
        }
        plans.push({ wi, mx: move.x, my: move.y, bx: build.x, by: build.y, score });
      }
    }
  });
  if (plans.length === 0) {
    s.status = "won";
    s.message = "The computer has no legal move.";
    return;
  }
  plans.sort((a, b) => b.score - a.score);
  const plan = plans[0];
  const worker = s.computer[plan.wi];
  const climbed = s.heights[plan.my][plan.mx] === 3 && s.heights[worker.y][worker.x] < 3;
  worker.x = plan.mx;
  worker.y = plan.my;
  if (climbed) {
    s.status = "over";
    s.message = "The computer climbed to the third level.";
    return;
  }
  s.heights[plan.by][plan.bx] += 1;
  finishTurn(s);
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.hover = cellAt(input.pointer.x, input.pointer.y);
  if (s.turn === COMPUTER) {
    s.think -= dt;
    if (s.think <= 0) playComputer(s);
    return;
  }
  if (!input.pointer.released || !s.hover) return;
  const { x, y } = s.hover;
  if (s.phase === "select" || s.phase === "move") {
    const wi = s.player.findIndex((w) => w.x === x && w.y === y);
    if (wi >= 0) {
      s.selected = wi;
      s.phase = "move";
      s.message = "Move to a neighboring space, climbing at most one level.";
      return;
    }
  }
  if (s.phase === "move" && s.selected >= 0) {
    const worker = s.player[s.selected];
    if (!canMove(s, worker, x, y)) return;
    const climbed = s.heights[y][x] === 3 && s.heights[worker.y][worker.x] < 3;
    s.movedFrom = { ...worker };
    worker.x = x;
    worker.y = y;
    if (climbed) {
      s.status = "won";
      s.message = "You climbed to the third level.";
      return;
    }
    s.phase = "build";
    s.message = "Build on a neighboring space.";
    return;
  }
  if (s.phase === "build" && s.selected >= 0) {
    const worker = s.player[s.selected];
    if (!buildsFor(s, worker).some((b) => b.x === x && b.y === y)) return;
    s.heights[y][x] += 1;
    finishTurn(s);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, W, H);
  drawWoodPanel(ctx, 120, 120, 520, 520, 20, "maple");
  drawHeader(ctx, W, "Santorini", "Move, then build. Reach the third level to win.", s.turn === PLAYER ? "player" : "computer", s.phase === "build" ? "Build" : s.turn === PLAYER ? "Your turn" : "Computer");

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const px = OX + x * CELL;
      const py = OY + y * CELL;
      const h = s.heights[y][x];
      ctx.fillStyle = h >= 4 ? "#1e3a5f" : "#e7d3a1";
      ctx.fillRect(px + 4, py + 4, CELL - 8, CELL - 8);
      for (let level = 1; level <= Math.min(h, 3); level++) {
        ctx.fillStyle = level === 3 ? "#f8fafc" : "#d6d3d1";
        const inset = 10 + level * 6;
        ctx.fillRect(px + inset, py + inset - level * 4, CELL - inset * 2, CELL - inset * 2);
      }
      if (h >= 4) {
        ctx.fillStyle = "#1d4ed8";
        ctx.beginPath();
        ctx.arc(px + CELL / 2, py + CELL / 2 - 8, 16, Math.PI, 0);
        ctx.fill();
      }
      const worker = s.player.find((w) => w.x === x && w.y === y) ? PLAYER : s.computer.find((w) => w.x === x && w.y === y) ? COMPUTER : 0;
      if (worker) {
        ctx.fillStyle = worker === PLAYER ? "#f8fafc" : "#1e3a5f";
        ctx.beginPath();
        ctx.arc(px + CELL / 2, py + CELL / 2 - h * 4, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = worker === PLAYER ? "#d9ab4e" : "#93c5fd";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (s.hover && s.hover.x === x && s.hover.y === y) {
        ctx.strokeStyle = THEME.goldSoft;
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 4, py + 4, CELL - 8, CELL - 8);
      }
    }
  }
  drawFooter(ctx, W, H, s.message);
  if (s.status === "won" || s.status === "over") drawEndBanner(ctx, W, 660, s.message, s.status === "won");
  text(ctx, "Level 3 wins. A dome blocks the space.", W / 2, 700, 13, THEME.dim);
}

export const santorini: VideoDefinition<State> = {
  slug: "santorini",
  width: W,
  height: H,
  hint: "Select a worker and move it to a neighboring space, climbing at most one level. Then build beside that worker. Moving onto the third level wins. A fourth build places a dome.",
  startLabel: "Click to start Santorini",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    return {
      score: s.status === "won" ? 500 : 40,
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Santorini",
      message: s.message,
      stats: [
        { label: "Phase", value: s.phase },
        { label: "Turn", value: s.turn === PLAYER ? "You" : "CPU" },
      ],
      summary: s.message,
    };
  },
};
