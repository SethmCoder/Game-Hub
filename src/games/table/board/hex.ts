import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawHeader,
  drawStone,
  drawWoodPanel,
  text,
  withAlpha,
} from "./shared";

const W = 780;
const H = 860;
const N = 11;
const PLAYER = 1;
const COMPUTER = 2;
const SIZE = 27;

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

interface State {
  status: VideoStatus;
  board: number[];
  turn: number;
  aiTimer: number;
  last: number;
  hover: number;
  moves: number;
  winner: number;
  winPath: number[];
  /** 0: undecided, 1: player keeps top-bottom, 2: sides swapped */
  pie: number;
  piePending: boolean;
  playerColor: number;
  message: string;
  result: string;
  playerStones: number;
  computerStones: number;
}

// Screen layout: pointy-top hexes, rows shifted right.
const HEX_W = Math.sqrt(3) * SIZE;
const ORIGIN_X = W / 2 - ((N - 1) * HEX_W + ((N - 1) * HEX_W) / 2) / 2 + 0;
const ORIGIN_Y = 190;

function center(q: number, r: number): { x: number; y: number } {
  return {
    x: ORIGIN_X + HEX_W * (q + r / 2),
    y: ORIGIN_Y + SIZE * 1.5 * r,
  };
}

function id(q: number, r: number): number {
  return r * N + q;
}

function create(): State {
  return {
    status: "ready",
    board: Array(N * N).fill(0),
    turn: PLAYER,
    aiTimer: 0,
    last: -1,
    hover: -1,
    moves: 0,
    winner: 0,
    winPath: [],
    pie: 0,
    piePending: false,
    playerColor: PLAYER,
    message: "You connect the top and bottom edges. Click a hexagon to place a stone.",
    result: "",
    playerStones: 0,
    computerStones: 0,
  };
}

function neighbors(i: number): number[] {
  const q = i % N;
  const r = Math.floor(i / N);
  const out: number[] = [];
  for (const [dq, dr] of DIRS) {
    const nq = q + dq;
    const nr = r + dr;
    if (nq >= 0 && nr >= 0 && nq < N && nr < N) out.push(id(nq, nr));
  }
  return out;
}

/** Which edge pair a stone color connects. If pie swapped, colors trade goals. */
function connectsTopBottom(s: State, color: number): boolean {
  if (s.pie === 2) return color === COMPUTER;
  return color === PLAYER;
}

function onStartEdge(i: number, topBottom: boolean): boolean {
  const q = i % N;
  const r = Math.floor(i / N);
  return topBottom ? r === 0 : q === 0;
}

function onEndEdge(i: number, topBottom: boolean): boolean {
  const q = i % N;
  const r = Math.floor(i / N);
  return topBottom ? r === N - 1 : q === N - 1;
}

function winningPath(board: number[], color: number, topBottom: boolean): number[] | null {
  const prev = Array<number>(N * N).fill(-1);
  const seen = Array<boolean>(N * N).fill(false);
  const queue: number[] = [];
  for (let i = 0; i < N * N; i++) {
    if (board[i] === color && onStartEdge(i, topBottom)) {
      seen[i] = true;
      queue.push(i);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (onEndEdge(cur, topBottom)) {
      const path: number[] = [];
      let c = cur;
      while (c !== -1) {
        path.push(c);
        c = prev[c];
      }
      return path;
    }
    for (const n of neighbors(cur)) {
      if (!seen[n] && board[n] === color) {
        seen[n] = true;
        prev[n] = cur;
        queue.push(n);
      }
    }
  }
  return null;
}

/**
 * Shortest connection cost. Own stones cost 0, empty cells cost 1, opponent stones blocked.
 * Returns distance and the cells on one shortest path for move hints.
 */
function connection(board: number[], color: number, topBottom: boolean): { dist: number; path: number[] } {
  const opp = color === PLAYER ? COMPUTER : PLAYER;
  const dist = Array<number>(N * N).fill(Infinity);
  const prev = Array<number>(N * N).fill(-1);
  // Dijkstra with small costs via bucket-like repeated scan is fine for 121 cells.
  const visited = Array<boolean>(N * N).fill(false);
  for (let i = 0; i < N * N; i++) {
    if (!onStartEdge(i, topBottom) || board[i] === opp) continue;
    dist[i] = board[i] === color ? 0 : 1;
  }
  for (;;) {
    let cur = -1;
    let best = Infinity;
    for (let i = 0; i < N * N; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        cur = i;
      }
    }
    if (cur === -1) break;
    visited[cur] = true;
    for (const n of neighbors(cur)) {
      if (board[n] === opp || visited[n]) continue;
      const cost = board[n] === color ? 0 : 1;
      if (dist[cur] + cost < dist[n]) {
        dist[n] = dist[cur] + cost;
        prev[n] = cur;
      }
    }
  }
  let end = -1;
  let best = Infinity;
  for (let i = 0; i < N * N; i++) {
    if (onEndEdge(i, topBottom) && dist[i] < best) {
      best = dist[i];
      end = i;
    }
  }
  const path: number[] = [];
  let c = end;
  while (c !== -1 && best < Infinity) {
    path.push(c);
    c = prev[c];
  }
  return { dist: best, path };
}

function bridgeBonus(board: number[], cell: number, color: number): number {
  // Count friendly stones two steps away that share two empty common neighbors: a bridge.
  const q = cell % N;
  const r = Math.floor(cell / N);
  const bridgeOffsets: [number, number][] = [
    [2, -1],
    [1, 1],
    [-1, 2],
    [-2, 1],
    [-1, -1],
    [1, -2],
  ];
  let bonus = 0;
  for (const [dq, dr] of bridgeOffsets) {
    const nq = q + dq;
    const nr = r + dr;
    if (nq < 0 || nr < 0 || nq >= N || nr >= N) continue;
    const other = id(nq, nr);
    if (board[other] !== color) continue;
    const common = neighbors(cell).filter((n) => neighbors(other).includes(n));
    if (common.length >= 2 && common.every((n) => board[n] === 0)) bonus += 1;
  }
  return bonus;
}

function chooseAiMove(s: State): number {
  const board = s.board;
  const me = COMPUTER;
  const opp = PLAYER;
  const myTB = connectsTopBottom(s, me);
  const oppTB = connectsTopBottom(s, opp);
  const empties: number[] = [];
  for (let i = 0; i < N * N; i++) if (board[i] === 0) empties.push(i);
  if (empties.length === 0) return -1;

  for (const i of empties) {
    board[i] = me;
    const win = winningPath(board, me, myTB);
    board[i] = 0;
    if (win) return i;
  }
  const threats: number[] = [];
  for (const i of empties) {
    board[i] = opp;
    const win = winningPath(board, opp, oppTB);
    board[i] = 0;
    if (win) threats.push(i);
  }
  if (threats.length === 1) return threats[0];

  const myPath = new Set(connection(board, me, myTB).path);
  const oppPath = new Set(connection(board, opp, oppTB).path);
  const candidates = threats.length > 1 ? threats : empties;

  let best = candidates[0];
  let bestScore = -Infinity;
  const centerQ = (N - 1) / 2;
  for (const i of candidates) {
    board[i] = me;
    const mine = connection(board, me, myTB).dist;
    const theirs = connection(board, opp, oppTB).dist;
    board[i] = 0;
    let score = -mine * 12 + theirs * 10;
    if (myPath.has(i)) score += 6;
    if (oppPath.has(i)) score += 7;
    score += bridgeBonus(board, i, me) * 5;
    score += bridgeBonus(board, i, opp) * 2;
    const q = i % N;
    const r = Math.floor(i / N);
    const centrality = Math.abs(q - centerQ) + Math.abs(r - centerQ);
    score -= centrality * 0.35;
    let adj = 0;
    for (const n of neighbors(i)) if (board[n] !== 0) adj++;
    if (s.moves > 2) score += Math.min(adj, 3) * 0.6;
    if (threats.includes(i)) score += 100;
    score += Math.random() * 1.2;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function shouldSwap(first: number): boolean {
  const q = first % N;
  const r = Math.floor(first / N);
  const c = (N - 1) / 2;
  const d = Math.abs(q - c) + Math.abs(r - c);
  return d <= 3;
}

function recount(s: State): void {
  s.playerStones = s.board.filter((v) => v === s.playerColor).length;
  s.computerStones = s.board.filter((v) => v !== 0 && v !== s.playerColor).length;
}

function checkEnd(s: State): boolean {
  for (const color of [PLAYER, COMPUTER]) {
    const path = winningPath(s.board, color, connectsTopBottom(s, color));
    if (path) {
      s.winPath = path;
      const playerWon = color === s.playerColor;
      s.winner = playerWon ? PLAYER : COMPUTER;
      if (playerWon) {
        s.status = "won";
        s.result = "You won";
        s.message = connectsTopBottom(s, color)
          ? "You connected the top and bottom edges."
          : "You connected the left and right edges.";
      } else {
        s.status = "over";
        s.result = "Computer wins";
        s.message = connectsTopBottom(s, color)
          ? "The computer connected the top and bottom edges."
          : "The computer connected the left and right edges.";
      }
      return true;
    }
  }
  if (s.board.every((v) => v !== 0)) {
    // Hex cannot end in a draw; if no connection was detected, award by path distance.
    const pd = connection(s.board, s.playerColor, connectsTopBottom(s, s.playerColor)).dist;
    s.winner = pd === 0 ? PLAYER : COMPUTER;
    s.status = s.winner === PLAYER ? "won" : "over";
    s.result = s.winner === PLAYER ? "You won" : "Computer wins";
    s.message = s.winner === PLAYER ? "You completed a connection." : "The computer completed a connection.";
    return true;
  }
  return false;
}

function place(s: State, cell: number, color: number): void {
  s.board[cell] = color;
  s.last = cell;
  s.moves++;
  recount(s);
}

function playerSideText(s: State): string {
  return connectsTopBottom(s, s.playerColor) ? "top to bottom" : "left to right";
}

function computerSideText(s: State): string {
  const computerColor = s.playerColor === PLAYER ? COMPUTER : PLAYER;
  return connectsTopBottom(s, computerColor) ? "top to bottom" : "left to right";
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.hover = hexAt(input.pointer.x, input.pointer.y);

  if (s.turn === COMPUTER) {
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    if (s.piePending) {
      s.piePending = false;
      if (shouldSwap(s.last)) {
        // Pie rule: the computer takes the opening stone and the top-bottom goal.
        // The player keeps ivory stones and switches to connecting left to right.
        s.board[s.last] = COMPUTER;
        s.playerColor = PLAYER;
        s.pie = 2;
        recount(s);
        s.turn = PLAYER;
        s.message = "Computer used the pie rule and swapped. You now connect left to right.";
        return;
      }
      s.pie = 1;
    }
    const move = chooseAiMove(s);
    const color = s.playerColor === PLAYER ? COMPUTER : PLAYER;
    if (move >= 0 && s.board[move] === 0) place(s, move, color);
    if (checkEnd(s)) return;
    s.turn = PLAYER;
    s.message = `Your turn. Connect ${playerSideText(s)}.`;
    return;
  }

  if (!input.pointer.released) return;
  const cell = hexAt(input.pointer.x, input.pointer.y);
  if (cell < 0) return;
  if (s.board[cell] !== 0) {
    s.message = "That hexagon is occupied.";
    return;
  }
  place(s, cell, s.playerColor);
  if (checkEnd(s)) return;
  s.turn = COMPUTER;
  s.aiTimer = 0.55;
  if (s.moves === 1 && s.pie === 0) {
    s.piePending = true;
    s.message = "Computer is deciding whether to use the pie rule…";
  } else {
    s.message = "Computer is thinking…";
  }
}

function hexCorners(x: number, y: number, size: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: x + size * Math.cos(a), y: y + size * Math.sin(a) });
  }
  return pts;
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const pts = hexCorners(x, y, size);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function hexAt(px: number, py: number): number {
  let best = -1;
  let bestD = SIZE * 0.95;
  for (let r = 0; r < N; r++) {
    for (let q = 0; q < N; q++) {
      const c = center(q, r);
      const d = Math.hypot(px - c.x, py - c.y);
      if (d < bestD) {
        bestD = d;
        best = id(q, r);
      }
    }
  }
  return best;
}

function edgeMid(q: number, r: number, side: "top" | "bottom" | "left" | "right"): { x: number; y: number } {
  const c = center(q, r);
  const pts = hexCorners(c.x, c.y, SIZE + 7);
  // pointy top: corners at -30, 30, 90, 150, 210, 270
  if (side === "top") return { x: (pts[4].x + pts[5].x) / 2, y: (pts[4].y + pts[5].y) / 2 };
  if (side === "bottom") return { x: (pts[1].x + pts[2].x) / 2, y: (pts[1].y + pts[2].y) / 2 };
  if (side === "left") return { x: pts[3].x, y: pts[3].y };
  return { x: pts[0].x, y: pts[0].y };
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Hex",
    `You connect ${playerSideText(s)} · Computer connects ${computerSideText(s)}`,
    finished ? "over" : s.turn === PLAYER ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === PLAYER ? "Your turn" : "Computer's turn"
  );

  const minX = center(0, 0).x - SIZE * 2;
  const maxX = center(N - 1, N - 1).x + SIZE * 2;
  const minY = center(0, 0).y - SIZE * 2.2;
  const maxY = center(0, N - 1).y + SIZE * 2.2;
  drawWoodPanel(ctx, minX - 34, minY - 30, maxX - minX + 68, maxY - minY + 60, 24, "walnut");

  const playerTB = connectsTopBottom(s, s.playerColor);
  const topColor = playerTB ? "#e7c27a" : "#6ea8d8";
  const sideColor = playerTB ? "#6ea8d8" : "#e7c27a";

  // Colored borders along the four edges.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 9;
  const strokeEdge = (cells: [number, number][], side: "top" | "bottom" | "left" | "right", color: string) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    cells.forEach(([q, r], i) => {
      const p = edgeMid(q, r, side);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  };
  const topCells: [number, number][] = [];
  const bottomCells: [number, number][] = [];
  const leftCells: [number, number][] = [];
  const rightCells: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    topCells.push([i, 0]);
    bottomCells.push([i, N - 1]);
    leftCells.push([0, i]);
    rightCells.push([N - 1, i]);
  }
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 6;
  strokeEdge(topCells, "top", topColor);
  strokeEdge(bottomCells, "bottom", topColor);
  strokeEdge(leftCells, "left", sideColor);
  strokeEdge(rightCells, "right", sideColor);
  ctx.shadowBlur = 0;

  const winSet = new Set(s.winPath);
  for (let r = 0; r < N; r++) {
    for (let q = 0; q < N; q++) {
      const i = id(q, r);
      const c = center(q, r);
      hexPath(ctx, c.x, c.y, SIZE - 1.2);
      const g = ctx.createLinearGradient(c.x - SIZE, c.y - SIZE, c.x + SIZE, c.y + SIZE);
      if (winSet.has(i)) {
        g.addColorStop(0, "#f3d58e");
        g.addColorStop(1, "#b98a3c");
      } else {
        g.addColorStop(0, (q + r) % 2 === 0 ? "#dcc095" : "#d3b487");
        g.addColorStop(1, (q + r) % 2 === 0 ? "#bf9b6b" : "#b6905f");
      }
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(62, 36, 18, 0.7)";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (i === s.last) {
        hexPath(ctx, c.x, c.y, SIZE - 3);
        ctx.strokeStyle = "rgba(255, 230, 160, 0.95)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (s.board[i] === 0 && s.status === "playing" && s.turn === PLAYER && i === s.hover) {
        hexPath(ctx, c.x, c.y, SIZE - 2);
        ctx.fillStyle = withAlpha("#f0c975", 0.25 + Math.sin(time * 5) * 0.05);
        ctx.fill();
        const color = s.playerColor;
        ctx.globalAlpha = 0.45;
        drawStone(ctx, c.x, c.y, SIZE * 0.58, color === PLAYER, color === PLAYER ? undefined : "#3f6f9c");
        ctx.globalAlpha = 1;
      }
      if (s.board[i] !== 0) {
        const light = s.board[i] === PLAYER;
        ctx.save();
        if (s.hover === i) ctx.globalAlpha = 1;
        drawStone(ctx, c.x, c.y, SIZE * 0.62, light, light ? undefined : "#3f6f9c");
        ctx.restore();
        if (winSet.has(i)) {
          ctx.beginPath();
          ctx.arc(c.x, c.y, SIZE * 0.72, 0, Math.PI * 2);
          ctx.strokeStyle = "#fff1c4";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    }
  }

  // Edge labels
  const topMid = center((N - 1) / 2, 0);
  const bottomMid = center((N - 1) / 2, N - 1);
  const leftMid = center(0, (N - 1) / 2);
  const rightMid = center(N - 1, (N - 1) / 2);
  text(ctx, playerTB ? "You" : "Computer", topMid.x, topMid.y - SIZE - 22, 14, topColor, "center", 800);
  text(ctx, playerTB ? "You" : "Computer", bottomMid.x, bottomMid.y + SIZE + 22, 14, topColor, "center", 800);
  text(ctx, playerTB ? "Computer" : "You", leftMid.x - SIZE - 34, leftMid.y, 14, sideColor, "center", 800);
  text(ctx, playerTB ? "Computer" : "You", rightMid.x + SIZE + 36, rightMid.y, 14, sideColor, "center", 800);

  // Legend
  const ly = 760;
  drawStone(ctx, 150, ly, 12, s.playerColor === PLAYER, s.playerColor === PLAYER ? undefined : "#3f6f9c");
  text(ctx, `You · ${playerSideText(s)}`, 170, ly, 15, THEME.ivory, "left", 650);
  const cc = s.playerColor === PLAYER ? COMPUTER : PLAYER;
  drawStone(ctx, 430, ly, 12, cc === PLAYER, cc === PLAYER ? undefined : "#3f6f9c");
  text(ctx, `Computer · ${computerSideText(s)}`, 450, ly, 15, THEME.ivory, "left", 650);
  text(ctx, s.pie === 2 ? "Pie rule: sides were swapped after the opening move." : "Pie rule: the computer may swap after your first move.", W / 2, 794, 14, THEME.dim, "center", 500);
  text(ctx, s.message, W / 2, 826, 15, THEME.muted, "center", 600);

  if (finished) {
    drawEndBanner(ctx, W, 704, s.winner === PLAYER ? "You connected your edges and won" : "Computer connected its edges and won", s.winner === PLAYER);
  }
}

export const hex: VideoDefinition<State> = {
  slug: "hex",
  width: W,
  height: H,
  hint: "Click an empty hexagon to place a stone. Connect your two colored edges before the computer connects its own. Hex has no draws.",
  startLabel: "Click to start",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.playerStones * 5 + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Hex",
      message: finished ? s.message : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "Your stones", value: String(s.playerStones) },
        { label: "CPU stones", value: String(s.computerStones) },
        { label: "Your goal", value: playerSideText(s) },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? `You won Hex by connecting ${playerSideText(s)}.`
          : `Computer won Hex by connecting ${computerSideText(s)}.`
        : `Hex in progress. You connect ${playerSideText(s)}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
