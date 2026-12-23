import { type FrameInput, type VideoDefinition, type VideoStatus } from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawFooter,
  drawHeader,
  drawStone,
  drawWoodPanel,
  text,
} from "./shared";

const W = 820;
const H = 780;
const SIZE = 28;
const PLAYER = 1;
const COMPUTER = 2;
const DIRS: [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

interface Cell {
  q: number;
  r: number;
}

interface State {
  status: VideoStatus;
  board: number[];
  cells: Cell[];
  selected: number[];
  turn: number;
  playerOut: number;
  computerOut: number;
  think: number;
  message: string;
  winner: number;
  hover: number;
}

function key(q: number, r: number): string {
  return `${q},${r}`;
}

function buildCells(): Cell[] {
  const cells: Cell[] = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      if (Math.abs(q + r) <= 4) cells.push({ q, r });
    }
  }
  return cells;
}

const CELLS = buildCells();
const INDEX = new Map(CELLS.map((c, i) => [key(c.q, c.r), i]));

function idx(q: number, r: number): number {
  return INDEX.get(key(q, r)) ?? -1;
}

function center(i: number): { x: number; y: number } {
  const c = CELLS[i];
  return {
    x: W / 2 + SIZE * 1.7 * (c.q + c.r / 2),
    y: 390 + SIZE * 1.55 * c.r,
  };
}

function dirBetween(a: number, b: number): number {
  const dq = CELLS[b].q - CELLS[a].q;
  const dr = CELLS[b].r - CELLS[a].r;
  return DIRS.findIndex(([q, r]) => q === dq && r === dr);
}

function create(): State {
  const board = Array(CELLS.length).fill(0);
  for (let i = 0; i < CELLS.length; i++) {
    const { q, r } = CELLS[i];
    if (r <= -3 || (r === -2 && q >= -1 && q <= 1)) board[i] = COMPUTER;
    if (r >= 3 || (r === 2 && q >= -1 && q <= 1)) board[i] = PLAYER;
  }
  return {
    status: "ready",
    board,
    cells: CELLS,
    selected: [],
    turn: PLAYER,
    playerOut: 0,
    computerOut: 0,
    think: 0,
    message: "Select one to three marbles in a line.",
    winner: 0,
    hover: -1,
  };
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function lineFrom(board: number[], start: number, dir: number, owner: number): number[] {
  const line = [start];
  let q = CELLS[start].q;
  let r = CELLS[start].r;
  while (line.length < 3) {
    q += DIRS[dir][0];
    r += DIRS[dir][1];
    const next = idx(q, r);
    if (next < 0 || board[next] !== owner) break;
    line.push(next);
  }
  return line;
}

function canSelect(s: State, i: number): boolean {
  if (s.board[i] !== PLAYER) return false;
  if (s.selected.length === 0) return true;
  if (s.selected.includes(i)) return true;
  if (s.selected.length >= 3) return false;
  const trial = [...s.selected, i];
  return isLine(trial);
}

function isLine(ids: number[]): boolean {
  if (ids.length <= 1) return true;
  const dirs = new Set<number>();
  for (let a = 0; a < ids.length; a++) {
    for (let b = a + 1; b < ids.length; b++) {
      const d = dirBetween(ids[a], ids[b]);
      const d2 = dirBetween(ids[b], ids[a]);
      if (d < 0 && d2 < 0) {
        const dq = CELLS[ids[b]].q - CELLS[ids[a]].q;
        const dr = CELLS[ids[b]].r - CELLS[ids[a]].r;
        const steps = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
        if (steps > 2) return false;
        const unit = DIRS.findIndex(([q, r]) => q * steps === dq && r * steps === dr);
        if (unit < 0) return false;
        dirs.add(unit);
      } else dirs.add(d >= 0 ? d : d2);
    }
  }
  return dirs.size === 1;
}

interface Move {
  marbles: number[];
  dir: number;
}

function step(i: number, dir: number): number {
  return idx(CELLS[i].q + DIRS[dir][0], CELLS[i].r + DIRS[dir][1]);
}

function applyMove(board: number[], move: Move, owner: number): { board: number[]; ejected: number } | null {
  if (!move.marbles.length || move.marbles.some((id) => board[id] !== owner)) return null;
  if (!isLine(move.marbles)) return null;
  const inline =
    move.marbles.length === 1 ||
    move.marbles.every((id, n) => n === 0 || dirBetween(move.marbles[0], id) === move.dir || dirBetween(id, move.marbles[0]) === move.dir);
  const next = board.slice();

  if (!inline) {
    const dests = move.marbles.map((id) => step(id, move.dir));
    if (dests.some((dest) => dest < 0 || board[dest] !== 0)) return null;
    for (const id of move.marbles) next[id] = 0;
    for (const dest of dests) next[dest] = owner;
    return { board: next, ejected: 0 };
  }

  const ordered = move.marbles.slice().sort((a, b) => {
    const da = CELLS[a].q * DIRS[move.dir][0] + CELLS[a].r * DIRS[move.dir][1];
    const db = CELLS[b].q * DIRS[move.dir][0] + CELLS[b].r * DIRS[move.dir][1];
    return db - da;
  });
  const lead = step(ordered[0], move.dir);
  if (lead < 0) return null;
  if (board[lead] === 0) {
    for (const id of ordered) next[id] = 0;
    for (const id of ordered) next[step(id, move.dir)] = owner;
    return { board: next, ejected: 0 };
  }
  if (board[lead] === owner) return null;

  const push: number[] = [];
  let at = lead;
  while (at >= 0 && board[at] !== 0) {
    if (board[at] === owner) return null;
    push.push(at);
    at = step(at, move.dir);
  }
  if (!push.length || push.length >= ordered.length) return null;
  const beyond = at;
  if (beyond >= 0 && board[beyond] !== 0) return null;

  for (const id of push) next[id] = 0;
  for (const id of ordered) next[id] = 0;
  let ejected = 0;
  for (let i = push.length - 1; i >= 0; i--) {
    const dest = step(push[i], move.dir);
    if (dest < 0) ejected = 1;
    else next[dest] = board[push[i]];
  }
  for (const id of ordered) next[step(id, move.dir)] = owner;
  return { board: next, ejected };
}

function legalMoves(board: number[], owner: number): Move[] {
  const moves: Move[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== owner) continue;
    for (let dir = 0; dir < 6; dir++) {
      const line = lineFrom(board, i, dir, owner);
      for (let n = 1; n <= line.length; n++) {
        const marbles = line.slice(0, n);
        const id = `${marbles.slice().sort((a, b) => a - b).join("-")}:${dir}`;
        if (seen.has(id)) continue;
        seen.add(id);
        if (applyMove(board, { marbles, dir }, owner)) moves.push({ marbles, dir });
      }
      for (let side = 0; side < 6; side++) {
        if (side === dir) continue;
        const marbles = lineFrom(board, i, dir, owner);
        for (let n = 2; n <= marbles.length; n++) {
          const group = marbles.slice(0, n);
          const id = `${group.slice().sort((a, b) => a - b).join("-")}:${side}`;
          if (seen.has(id)) continue;
          seen.add(id);
          if (applyMove(board, { marbles: group, dir: side }, owner)) moves.push({ marbles: group, dir: side });
        }
      }
    }
  }
  return moves;
}

function scoreMove(board: number[], move: Move, owner: number): number {
  const result = applyMove(board, move, owner);
  if (!result) return -999;
  let score = result.ejected * 80;
  for (let i = 0; i < result.board.length; i++) {
    if (result.board[i] !== owner) continue;
    score += 4 - Math.max(Math.abs(CELLS[i].q), Math.abs(CELLS[i].r), Math.abs(CELLS[i].q + CELLS[i].r));
  }
  return score + Math.random() * 3;
}

function finishIfNeeded(s: State): void {
  if (s.playerOut >= 6) {
    s.winner = PLAYER;
    s.status = "won";
    s.message = "You pushed six marbles off the board.";
  } else if (s.computerOut >= 6) {
    s.winner = COMPUTER;
    s.status = "over";
    s.message = "The computer pushed six of your marbles off.";
  }
}

function playComputer(s: State): void {
  const moves = legalMoves(s.board, COMPUTER);
  if (moves.length === 0) {
    s.winner = PLAYER;
    s.status = "won";
    s.message = "The computer has no legal push.";
    return;
  }
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const value = scoreMove(s.board, move, COMPUTER);
    if (value > bestScore) {
      bestScore = value;
      best = move;
    }
  }
  const result = applyMove(s.board, best, COMPUTER);
  if (!result) return;
  s.board = result.board;
  s.computerOut += result.ejected;
  s.turn = PLAYER;
  s.message = result.ejected ? "The computer pushed a marble off." : "Your turn. Select a line of marbles.";
  finishIfNeeded(s);
}

function tryPlayerMove(s: State, dest: number): void {
  if (s.selected.length === 0) return;
  for (let dir = 0; dir < 6; dir++) {
    const touches = s.selected.some((id) => step(id, dir) === dest);
    if (!touches) continue;
    const result = applyMove(s.board, { marbles: s.selected, dir }, PLAYER);
    if (!result) continue;
    s.board = result.board;
    s.playerOut += result.ejected;
    s.selected = [];
    s.turn = COMPUTER;
    s.think = 0.45;
    s.message = result.ejected ? "You pushed a marble off." : "Computer is thinking…";
    finishIfNeeded(s);
    return;
  }
  s.message = "That push is not legal.";
}

function hit(px: number, py: number): number {
  let best = -1;
  let bestD = SIZE;
  for (let i = 0; i < CELLS.length; i++) {
    const c = center(i);
    const d = Math.hypot(px - c.x, py - c.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.hover = hit(input.pointer.x, input.pointer.y);
  if (s.turn === COMPUTER) {
    s.think -= dt;
    if (s.think <= 0) playComputer(s);
    return;
  }
  if (!input.pointer.released) return;
  const i = hit(input.pointer.x, input.pointer.y);
  if (i < 0) {
    s.selected = [];
    return;
  }
  if (s.board[i] === PLAYER && canSelect(s, i)) {
    if (s.selected.includes(i)) s.selected = s.selected.filter((id) => id !== i);
    else s.selected = [...s.selected, i];
    s.message = s.selected.length ? "Click a neighboring space to move or push." : "Select one to three marbles in a line.";
    return;
  }
  if (s.selected.length) tryPlayerMove(s, i);
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, W, H);
  drawWoodPanel(ctx, 150, 150, 520, 500, 28, "maple");
  drawHeader(ctx, W, "Abalone", "Push six opposing marbles off the hex board.", s.status === "playing" ? (s.turn === PLAYER ? "player" : "computer") : "over", s.status !== "playing" ? "Finished" : s.turn === PLAYER ? "Your turn" : "Computer");

  for (let i = 0; i < CELLS.length; i++) {
    const c = center(i);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = i === s.hover ? "rgba(255,255,255,0.16)" : "rgba(80, 48, 24, 0.35)";
    ctx.fill();
    if (s.board[i] === PLAYER) drawStone(ctx, c.x, c.y, 14, true);
    if (s.board[i] === COMPUTER) drawStone(ctx, c.x, c.y, 14, false, "#2f4f6f");
    if (s.selected.includes(i)) {
      ctx.strokeStyle = THEME.goldSoft;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 17, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  text(ctx, `You ejected ${s.playerOut}/6`, 40, 700, 15, THEME.ivory, "left", 700);
  text(ctx, `Computer ejected ${s.computerOut}/6`, W - 40, 700, 15, THEME.ivory, "right", 700);
  drawFooter(ctx, W, H, s.message);
  if (s.status === "won" || s.status === "over") drawEndBanner(ctx, W, 640, s.message, s.status === "won");
}

export const abalone: VideoDefinition<State> = {
  slug: "abalone",
  width: W,
  height: H,
  hint: "Click one to three of your marbles in a straight line, then click a neighboring space to move or push. A larger group can push a smaller group. Push six computer marbles off the board.",
  startLabel: "Click to start Abalone",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    return {
      score: s.playerOut * 100 + (s.status === "won" ? 400 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Abalone",
      message: s.message,
      stats: [
        { label: "You", value: `${s.playerOut}/6` },
        { label: "CPU", value: `${s.computerOut}/6` },
      ],
      summary: s.message,
    };
  },
};
