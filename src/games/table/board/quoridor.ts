import {
  roundRect,
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawButton,
  drawEndBanner,
  drawHeader,
  drawStone,
  drawWoodPanel,
  inside,
  text,
  type ButtonSpec,
} from "./shared";

const W = 760;
const H = 880;
const N = 9;
const PLAYER = 1;
const COMPUTER = 2;

const BOARD_X = 92;
const BOARD_Y = 118;
const CELL = 58;
const GAP = 8;
const STEP = CELL + GAP;
const BOARD_PX = N * CELL + (N - 1) * GAP;

type Mode = "move" | "h" | "v";

interface Pos {
  x: number;
  y: number;
}

interface Wall {
  x: number;
  y: number;
  o: "h" | "v";
  owner: number;
}

interface State {
  status: VideoStatus;
  player: Pos;
  computer: Pos;
  walls: Wall[];
  playerWalls: number;
  computerWalls: number;
  turn: number;
  mode: Mode;
  aiTimer: number;
  hoverWall: Wall | null;
  hoverMove: Pos | null;
  lastMove: { from: Pos; to: Pos; who: number } | null;
  lastWall: Wall | null;
  winner: number;
  message: string;
  result: string;
  moves: number;
  history: string[];
  anim: { who: number; from: Pos; to: Pos; t: number } | null;
}

const BUTTONS: ButtonSpec[] = [
  { id: "move", label: "Move pawn", x: 92, y: 756, w: 180, h: 46 },
  { id: "h", label: "Horizontal wall", x: 290, y: 756, w: 190, h: 46 },
  { id: "v", label: "Vertical wall", x: 498, y: 756, w: 170, h: 46 },
];

function create(): State {
  return {
    status: "ready",
    player: { x: 4, y: 8 },
    computer: { x: 4, y: 0 },
    walls: [],
    playerWalls: 10,
    computerWalls: 10,
    turn: PLAYER,
    mode: "move",
    aiTimer: 0,
    hoverWall: null,
    hoverMove: null,
    lastMove: null,
    lastWall: null,
    winner: 0,
    message: "Move your ivory pawn to the top edge. You have 10 walls.",
    result: "",
    moves: 0,
    history: [],
    anim: null,
  };
}

function blocked(walls: Wall[], ax: number, ay: number, bx: number, by: number): boolean {
  if (ax === bx && Math.abs(ay - by) === 1) {
    const top = Math.min(ay, by);
    for (const w of walls) {
      if (w.o === "h" && w.y === top && (w.x === ax || w.x === ax - 1)) return true;
    }
    return false;
  }
  if (ay === by && Math.abs(ax - bx) === 1) {
    const left = Math.min(ax, bx);
    for (const w of walls) {
      if (w.o === "v" && w.x === left && (w.y === ay || w.y === ay - 1)) return true;
    }
    return false;
  }
  return true;
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < N && y >= 0 && y < N;
}

function wallConflicts(walls: Wall[], wall: Wall): boolean {
  if (wall.x < 0 || wall.y < 0 || wall.x > N - 2 || wall.y > N - 2) return true;
  for (const w of walls) {
    if (w.o === wall.o) {
      if (wall.o === "h" && w.y === wall.y && Math.abs(w.x - wall.x) <= 1) return true;
      if (wall.o === "v" && w.x === wall.x && Math.abs(w.y - wall.y) <= 1) return true;
    } else if (w.x === wall.x && w.y === wall.y) {
      return true;
    }
  }
  return false;
}

function distanceToGoal(walls: Wall[], start: Pos, goalRow: number): number {
  const dist = Array<number>(N * N).fill(-1);
  const queue: Pos[] = [start];
  dist[start.y * N + start.x] = 0;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const d = dist[cur.y * N + cur.x];
    if (cur.y === goalRow) return d;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      if (blocked(walls, cur.x, cur.y, nx, ny)) continue;
      const i = ny * N + nx;
      if (dist[i] !== -1) continue;
      dist[i] = d + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return Infinity;
}

function wallLegal(s: Pick<State, "walls" | "player" | "computer">, wall: Wall): boolean {
  if (wallConflicts(s.walls, wall)) return false;
  const next = s.walls.concat([wall]);
  return distanceToGoal(next, s.player, 0) < Infinity && distanceToGoal(next, s.computer, N - 1) < Infinity;
}

function legalPawnMoves(walls: Wall[], me: Pos, opp: Pos): Pos[] {
  const moves: Pos[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const nx = me.x + dx;
    const ny = me.y + dy;
    if (!inBounds(nx, ny)) continue;
    if (blocked(walls, me.x, me.y, nx, ny)) continue;
    if (nx !== opp.x || ny !== opp.y) {
      moves.push({ x: nx, y: ny });
      continue;
    }
    const bx = opp.x + dx;
    const by = opp.y + dy;
    const straightOk = inBounds(bx, by) && !blocked(walls, opp.x, opp.y, bx, by);
    if (straightOk) {
      moves.push({ x: bx, y: by });
      continue;
    }
    const sides = dx === 0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
    for (const [sx, sy] of sides) {
      const jx = opp.x + sx;
      const jy = opp.y + sy;
      if (!inBounds(jx, jy)) continue;
      if (blocked(walls, opp.x, opp.y, jx, jy)) continue;
      moves.push({ x: jx, y: jy });
    }
  }
  return moves;
}

function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}

function allWalls(): Wall[] {
  const list: Wall[] = [];
  for (let y = 0; y < N - 1; y++) {
    for (let x = 0; x < N - 1; x++) {
      list.push({ x, y, o: "h", owner: 0 });
      list.push({ x, y, o: "v", owner: 0 });
    }
  }
  return list;
}

function positionKey(s: State): string {
  return `${s.player.x},${s.player.y}|${s.computer.x},${s.computer.y}|${s.walls.length}`;
}

function chooseAi(s: State): { move?: Pos; wall?: Wall } {
  const myDist = distanceToGoal(s.walls, s.computer, N - 1);
  const oppDist = distanceToGoal(s.walls, s.player, 0);
  const moves = legalPawnMoves(s.walls, s.computer, s.player);

  let bestMove: Pos | undefined;
  let bestMoveScore = -Infinity;
  for (const m of moves) {
    const d = distanceToGoal(s.walls, m, N - 1);
    let score = -d * 10;
    if (m.y === N - 1) score += 10000;
    const seen = s.history.filter((h) => h === `${s.player.x},${s.player.y}|${m.x},${m.y}|${s.walls.length}`).length;
    score -= seen * 6;
    if (m.y > s.computer.y) score += 1;
    score += Math.random() * 0.4;
    if (score > bestMoveScore) {
      bestMoveScore = score;
      bestMove = m;
    }
  }

  if (bestMove && bestMove.y === N - 1) return { move: bestMove };

  let bestWall: Wall | undefined;
  let bestWallScore = -Infinity;
  if (s.computerWalls > 0) {
    for (const candidate of allWalls()) {
      const wall = { ...candidate, owner: COMPUTER };
      if (!wallLegal(s, wall)) continue;
      const ndOpp = distanceToGoal(s.walls.concat([wall]), s.player, 0);
      const ndMe = distanceToGoal(s.walls.concat([wall]), s.computer, N - 1);
      const gain = ndOpp - oppDist;
      const cost = ndMe - myDist;
      if (gain <= 0) continue;
      let score = gain * 3 - cost * 3.4;
      const nearOpp = Math.abs(wall.x - s.player.x) + Math.abs(wall.y - s.player.y);
      if (nearOpp <= 3) score += 0.8;
      if (oppDist <= 4) score += gain * 1.5;
      score += Math.random() * 0.3;
      if (score > bestWallScore) {
        bestWallScore = score;
        bestWall = wall;
      }
    }
  }

  const behind = myDist > oppDist + 1;
  const wantWall =
    bestWall !== undefined &&
    bestWallScore > 1.2 &&
    (behind || oppDist <= myDist + 1 || Math.random() < 0.28) &&
    (s.computerWalls >= 10 - Math.floor(s.moves / 3) || behind || oppDist <= 5);

  if (wantWall && bestWall && !(bestMove && distanceToGoal(s.walls, bestMove, N - 1) <= 1 && myDist <= oppDist)) {
    if (myDist - 1 <= oppDist - (distanceToGoal(s.walls.concat([bestWall]), s.player, 0) - oppDist) || behind || oppDist <= 4 || Math.random() < 0.35) {
      return { wall: bestWall };
    }
  }
  if (bestMove) return { move: bestMove };
  if (bestWall) return { wall: bestWall };
  return {};
}

function cellCenter(x: number, y: number): Pos {
  return {
    x: BOARD_X + x * STEP + CELL / 2,
    y: BOARD_Y + y * STEP + CELL / 2,
  };
}

function cellAt(px: number, py: number): Pos | null {
  const lx = px - BOARD_X;
  const ly = py - BOARD_Y;
  if (lx < 0 || ly < 0 || lx > BOARD_PX || ly > BOARD_PX) return null;
  const x = Math.floor(lx / STEP);
  const y = Math.floor(ly / STEP);
  if (!inBounds(x, y)) return null;
  const ox = lx - x * STEP;
  const oy = ly - y * STEP;
  if (ox > CELL || oy > CELL) return null;
  return { x, y };
}

function wallAt(px: number, py: number, o: "h" | "v"): Wall | null {
  let best: Wall | null = null;
  let bestD = Infinity;
  for (let y = 0; y < N - 1; y++) {
    for (let x = 0; x < N - 1; x++) {
      let cx: number;
      let cy: number;
      if (o === "h") {
        cx = BOARD_X + x * STEP + CELL + GAP / 2;
        cy = BOARD_Y + y * STEP + CELL + GAP / 2;
      } else {
        cx = BOARD_X + x * STEP + CELL + GAP / 2;
        cy = BOARD_Y + y * STEP + CELL + GAP / 2;
      }
      const d = Math.hypot(px - cx, py - cy);
      const limit = o === "h" ? 34 : 34;
      if (d < bestD && d < limit) {
        bestD = d;
        best = { x, y, o, owner: PLAYER };
      }
    }
  }
  if (px < BOARD_X - 10 || py < BOARD_Y - 10 || px > BOARD_X + BOARD_PX + 10 || py > BOARD_Y + BOARD_PX + 10) return null;
  return best;
}

function wallRect(w: Wall): { x: number; y: number; w: number; h: number } {
  if (w.o === "h") {
    return {
      x: BOARD_X + w.x * STEP + 2,
      y: BOARD_Y + w.y * STEP + CELL + 1,
      w: CELL * 2 + GAP - 4,
      h: GAP - 2,
    };
  }
  return {
    x: BOARD_X + w.x * STEP + CELL + 1,
    y: BOARD_Y + w.y * STEP + 2,
    w: GAP - 2,
    h: CELL * 2 + GAP - 4,
  };
}

function setWinner(s: State, who: number): void {
  s.winner = who;
  if (who === PLAYER) {
    s.status = "won";
    s.result = "You won";
    s.message = "Your pawn reached the top edge.";
  } else {
    s.status = "over";
    s.result = "Computer wins";
    s.message = "The computer's pawn reached the bottom edge.";
  }
  s.anim = null;
}

function endTurn(s: State, who: number): void {
  s.moves++;
  s.history.push(positionKey(s));
  if (s.history.length > 40) s.history.shift();
  if (who === PLAYER && s.player.y === 0) {
    setWinner(s, PLAYER);
    return;
  }
  if (who === COMPUTER && s.computer.y === N - 1) {
    setWinner(s, COMPUTER);
    return;
  }
  s.turn = who === PLAYER ? COMPUTER : PLAYER;
  if (s.turn === COMPUTER) {
    s.aiTimer = 0.6;
    s.message = "Computer is planning its move…";
  } else {
    s.message =
      s.mode === "move"
        ? "Click a highlighted square to move, or switch to a wall mode."
        : "Click a groove to place a wall. Illegal walls are shown in red.";
  }
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function setMode(s: State, mode: Mode): void {
  if (mode !== "move" && s.playerWalls <= 0) {
    s.mode = "move";
    s.message = "You have no walls left. Move your pawn.";
    return;
  }
  s.mode = mode;
  s.message =
    mode === "move"
      ? "Click a highlighted square to move your pawn."
      : `Click between squares to place a ${mode === "h" ? "horizontal" : "vertical"} wall.`;
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  if (s.anim) {
    s.anim.t += dt / 0.22;
    if (s.anim.t >= 1) s.anim = null;
  }

  const p = input.pointer;
  if (input.pressed("m") || input.pressed("1")) setMode(s, "move");
  if (input.pressed("h") || input.pressed("2")) setMode(s, "h");
  if (input.pressed("v") || input.pressed("3")) setMode(s, "v");

  s.hoverMove = null;
  s.hoverWall = null;
  if (s.turn === PLAYER && !s.anim) {
    if (s.mode === "move") s.hoverMove = cellAt(p.x, p.y);
    else s.hoverWall = wallAt(p.x, p.y, s.mode);
  }

  if (s.turn === COMPUTER) {
    if (s.anim) return;
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    const action = chooseAi(s);
    if (action.wall && s.computerWalls > 0 && wallLegal(s, action.wall)) {
      s.walls.push({ ...action.wall, owner: COMPUTER });
      s.computerWalls--;
      s.lastWall = { ...action.wall, owner: COMPUTER };
      s.lastMove = null;
      endTurn(s, COMPUTER);
      return;
    }
    const moves = legalPawnMoves(s.walls, s.computer, s.player);
    let target = action.move && moves.some((m) => samePos(m, action.move!)) ? action.move : undefined;
    if (!target) {
      target = moves
        .slice()
        .sort((a, b) => distanceToGoal(s.walls, a, N - 1) - distanceToGoal(s.walls, b, N - 1))[0];
    }
    if (target) {
      const from = { ...s.computer };
      s.computer = { ...target };
      s.lastMove = { from, to: { ...target }, who: COMPUTER };
      s.lastWall = null;
      s.anim = { who: COMPUTER, from, to: { ...target }, t: 0 };
      endTurn(s, COMPUTER);
    } else {
      endTurn(s, COMPUTER);
    }
    return;
  }

  if (s.anim) return;
  if (!p.released) return;

  for (const b of BUTTONS) {
    if (inside(b, p.x, p.y)) {
      setMode(s, b.id as Mode);
      return;
    }
  }

  if (s.mode === "move") {
    const cell = cellAt(p.x, p.y);
    if (!cell) return;
    const moves = legalPawnMoves(s.walls, s.player, s.computer);
    if (!moves.some((m) => samePos(m, cell))) {
      s.message = "Choose one of the highlighted squares.";
      return;
    }
    const from = { ...s.player };
    s.player = { ...cell };
    s.lastMove = { from, to: { ...cell }, who: PLAYER };
    s.lastWall = null;
    s.anim = { who: PLAYER, from, to: { ...cell }, t: 0 };
    endTurn(s, PLAYER);
    return;
  }

  if (s.playerWalls <= 0) {
    s.mode = "move";
    s.message = "You have no walls left.";
    return;
  }
  const wall = wallAt(p.x, p.y, s.mode);
  if (!wall) return;
  if (!wallLegal(s, wall)) {
    s.message = "That wall overlaps, crosses another wall, or would block a path to the goal.";
    return;
  }
  s.walls.push({ ...wall, owner: PLAYER });
  s.playerWalls--;
  s.lastWall = { ...wall, owner: PLAYER };
  s.lastMove = null;
  if (s.playerWalls === 0) s.mode = "move";
  endTurn(s, PLAYER);
}

function pawnPosition(s: State, who: number): Pos {
  const pos = who === PLAYER ? s.player : s.computer;
  if (s.anim && s.anim.who === who) {
    const t = Math.min(1, s.anim.t);
    const e = t * t * (3 - 2 * t);
    const a = cellCenter(s.anim.from.x, s.anim.from.y);
    const b = cellCenter(s.anim.to.x, s.anim.to.y);
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
  }
  return cellCenter(pos.x, pos.y);
}

function drawWall(ctx: CanvasRenderingContext2D, wall: Wall, color: string, alpha = 1, glow = false): void {
  const r = wallRect(wall);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (glow) {
    ctx.shadowColor = "rgba(240, 201, 117, 0.9)";
    ctx.shadowBlur = 12;
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
  }
  roundRect(ctx, r.x, r.y, r.w, r.h, 3);
  const g =
    wall.o === "h"
      ? ctx.createLinearGradient(0, r.y, 0, r.y + r.h)
      : ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(40, 24, 12, 0.95)");
  ctx.fillStyle = wall.o === "h" || wall.o === "v" ? g : color;
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Quoridor",
    "Race to the opposite edge and fence your rival",
    finished ? "over" : s.turn === PLAYER ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === PLAYER ? "Your turn" : "Computer's turn"
  );

  drawWoodPanel(ctx, BOARD_X - 36, BOARD_Y - 36, BOARD_PX + 72, BOARD_PX + 72, 22, "walnut");

  // Goal edges
  ctx.fillStyle = "rgba(240, 201, 117, 0.55)";
  ctx.fillRect(BOARD_X, BOARD_Y - 22, BOARD_PX, 6);
  ctx.fillStyle = "rgba(110, 168, 216, 0.6)";
  ctx.fillRect(BOARD_X, BOARD_Y + BOARD_PX + 16, BOARD_PX, 6);
  text(ctx, "Your goal", BOARD_X - 8, BOARD_Y - 19, 12, THEME.goldSoft, "left", 700);
  text(ctx, "Computer goal", BOARD_X + BOARD_PX + 8, BOARD_Y + BOARD_PX + 19, 12, "#8fc0ea", "right", 700);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = BOARD_X + x * STEP;
      const cy = BOARD_Y + y * STEP;
      roundRect(ctx, cx, cy, CELL, CELL, 6);
      const g = ctx.createLinearGradient(cx, cy, cx + CELL, cy + CELL);
      if (y === 0) {
        g.addColorStop(0, "#d8bd86");
        g.addColorStop(1, "#b8955c");
      } else if (y === N - 1) {
        g.addColorStop(0, "#b9c6cf");
        g.addColorStop(1, "#8fa0ad");
      } else {
        g.addColorStop(0, (x + y) % 2 === 0 ? "#e3c89a" : "#d8bb8b");
        g.addColorStop(1, (x + y) % 2 === 0 ? "#c9a675" : "#bd9a68");
      }
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(60, 35, 16, 0.25)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  if (s.lastMove) {
    for (const pos of [s.lastMove.from, s.lastMove.to]) {
      roundRect(ctx, BOARD_X + pos.x * STEP + 3, BOARD_Y + pos.y * STEP + 3, CELL - 6, CELL - 6, 5);
      ctx.strokeStyle = "rgba(255, 220, 130, 0.85)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  if (s.status === "playing" && s.turn === PLAYER && s.mode === "move") {
    const moves = legalPawnMoves(s.walls, s.player, s.computer);
    for (const m of moves) {
      const c = cellCenter(m.x, m.y);
      const hovered = s.hoverMove && samePos(s.hoverMove, m);
      ctx.beginPath();
      ctx.arc(c.x, c.y, hovered ? 15 : 10, 0, Math.PI * 2);
      ctx.fillStyle = hovered ? "rgba(120, 78, 20, 0.7)" : "rgba(90, 58, 20, 0.38)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 236, 190, 0.7)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  for (const wall of s.walls) {
    const last = s.lastWall && s.lastWall.x === wall.x && s.lastWall.y === wall.y && s.lastWall.o === wall.o;
    drawWall(ctx, wall, wall.owner === PLAYER ? "#f0d49a" : "#6d8eae", 1, !!last);
  }

  if (s.hoverWall && s.status === "playing" && s.turn === PLAYER && s.mode !== "move") {
    const legal = s.playerWalls > 0 && wallLegal(s, s.hoverWall);
    drawWall(ctx, s.hoverWall, legal ? "#f5e3b5" : "#d9534f", 0.35 + Math.sin(time * 5) * 0.08 + 0.35, false);
    if (!legal) {
      const r = wallRect(s.hoverWall);
      ctx.strokeStyle = "rgba(230, 80, 70, 0.95)";
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
    }
  }

  const pp = pawnPosition(s, PLAYER);
  const cp = pawnPosition(s, COMPUTER);
  drawStone(ctx, cp.x, cp.y + 2, 21, false, "#3f6f9c");
  drawStone(ctx, pp.x, pp.y + 2, 21, true);

  for (const b of BUTTONS) {
    const disabled = b.id !== "move" && s.playerWalls <= 0;
    drawButton(
      ctx,
      { ...b, active: s.mode === b.id, disabled },
      inside(b, s.hoverMove ? -1 : 0, -1) && false
    );
  }
  // hover state for buttons is visual only; redraw with pointer unavailable, so keep default.

  text(ctx, `Your walls: ${s.playerWalls}`, 92, 830, 16, THEME.goldSoft, "left", 700);
  text(ctx, `Computer walls: ${s.computerWalls}`, W - 92, 830, 16, "#8fc0ea", "right", 700);
  text(ctx, s.message, W / 2, 852, 14, THEME.muted, "center", 600);

  if (finished) {
    drawEndBanner(ctx, W, 690, s.winner === PLAYER ? "You reached the far side and won" : "Computer reached the far side and won", s.winner === PLAYER);
  }
}

export const quoridor: VideoDefinition<State> = {
  slug: "quoridor",
  width: W,
  height: H,
  hint: "Move to the top edge. Use the buttons to place horizontal or vertical walls, but leave both pawns a path to their goal.",
  startLabel: "Click to start",
  touchButtons: [
    { label: "Move", key: "m" },
    { label: "Horizontal wall", key: "h" },
    { label: "Vertical wall", key: "v" },
  ],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    const pd = distanceToGoal(s.walls, s.player, 0);
    const cd = distanceToGoal(s.walls, s.computer, N - 1);
    return {
      score: Math.max(0, 20 - pd) * 10 + s.playerWalls + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Quoridor",
      message: finished ? s.message : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "Your walls", value: String(s.playerWalls) },
        { label: "CPU walls", value: String(s.computerWalls) },
        { label: "Distance", value: `${pd} / ${cd}` },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? "You won Quoridor by reaching the top edge first."
          : "Computer won Quoridor by reaching the bottom edge first."
        : `Quoridor in progress. You are ${pd} steps from your goal; the computer is ${cd} steps away.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
