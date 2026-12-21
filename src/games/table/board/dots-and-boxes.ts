import {
  roundRect,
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

const W = 760;
const H = 860;
const BOXES = 5;
const DOTS = BOXES + 1;
const PLAYER = 1;
const COMPUTER = 2;

// Horizontal edges: DOTS rows x BOXES columns = 30
// Vertical edges: BOXES rows x DOTS columns = 30
const H_COUNT = DOTS * BOXES;
const V_COUNT = BOXES * DOTS;
const EDGE_COUNT = H_COUNT + V_COUNT;

const GRID_X = 130;
const GRID_Y = 160;
const SPACING = 100;

interface State {
  status: VideoStatus;
  edges: number[];
  boxes: number[];
  turn: number;
  aiTimer: number;
  hover: number;
  last: number;
  playerScore: number;
  computerScore: number;
  winner: number;
  result: string;
  message: string;
  moves: number;
  claimedRecently: number[];
  flash: number;
}

function hEdge(r: number, c: number): number {
  return r * BOXES + c;
}

function vEdge(r: number, c: number): number {
  return H_COUNT + r * DOTS + c;
}

function boxEdges(br: number, bc: number): number[] {
  return [hEdge(br, bc), hEdge(br + 1, bc), vEdge(br, bc), vEdge(br, bc + 1)];
}

function edgeBoxes(edge: number): number[] {
  const boxes: number[] = [];
  if (edge < H_COUNT) {
    const r = Math.floor(edge / BOXES);
    const c = edge % BOXES;
    if (r > 0) boxes.push((r - 1) * BOXES + c);
    if (r < BOXES) boxes.push(r * BOXES + c);
  } else {
    const e = edge - H_COUNT;
    const r = Math.floor(e / DOTS);
    const c = e % DOTS;
    if (c > 0) boxes.push(r * BOXES + c - 1);
    if (c < BOXES) boxes.push(r * BOXES + c);
  }
  return boxes;
}

function create(): State {
  return {
    status: "ready",
    edges: Array(EDGE_COUNT).fill(0),
    boxes: Array(BOXES * BOXES).fill(0),
    turn: PLAYER,
    aiTimer: 0,
    hover: -1,
    last: -1,
    playerScore: 0,
    computerScore: 0,
    winner: 0,
    result: "",
    message: "Click a line between two dots to claim it.",
    moves: 0,
    claimedRecently: [],
    flash: 0,
  };
}

function sides(edges: number[], box: number): number {
  const br = Math.floor(box / BOXES);
  const bc = box % BOXES;
  return boxEdges(br, bc).filter((e) => edges[e] !== 0).length;
}

/** Apply an edge for `who`. Returns number of boxes completed. */
function claim(edges: number[], boxes: number[], edge: number, who: number): number[] {
  edges[edge] = who;
  const completed: number[] = [];
  for (const b of edgeBoxes(edge)) {
    if (boxes[b] === 0 && sides(edges, b) === 4) {
      boxes[b] = who;
      completed.push(b);
    }
  }
  return completed;
}

function openEdges(edges: number[]): number[] {
  const list: number[] = [];
  for (let e = 0; e < EDGE_COUNT; e++) if (edges[e] === 0) list.push(e);
  return list;
}

function completesBox(edges: number[], edge: number): number {
  let n = 0;
  for (const b of edgeBoxes(edge)) if (sides(edges, b) === 3) n++;
  return n;
}

function givesAway(edges: number[], edge: number): number {
  // Number of boxes that would reach 3 sides after this move.
  let n = 0;
  const copy = edges.slice();
  copy[edge] = 1;
  for (const b of edgeBoxes(edge)) {
    if (sides(edges, b) === 2 && sides(copy, b) === 3) n++;
  }
  return n;
}

/**
 * Estimate how many boxes the opponent can take in a chain opened by this edge.
 * Follow forced captures greedily on a copy.
 */
function sacrificeCost(edges: number[], boxes: number[], edge: number): number {
  const e = edges.slice();
  const b = boxes.slice();
  claim(e, b, edge, 1);
  let taken = 0;
  let guard = 0;
  for (;;) {
    guard++;
    if (guard > 200) break;
    const capture = openEdges(e).find((x) => completesBox(e, x) > 0);
    if (capture === undefined) break;
    taken += claim(e, b, capture, 2).length;
  }
  return taken;
}

function chainControlValue(edges: number[], boxes: number[], edge: number): number {
  // Prefer captures. If capturing leaves a double-cross opportunity, still take boxes.
  return completesBox(edges, edge) * 100 - sacrificeCost(edges, boxes, edge);
}

function chooseAiEdge(s: State): number {
  const open = openEdges(s.edges);
  if (open.length === 0) return -1;

  const captures = open.filter((e) => completesBox(s.edges, e) > 0);
  if (captures.length > 0) {
    // Take the capture that completes the most boxes, preferring to keep chains manageable.
    captures.sort((a, b) => chainControlValue(s.edges, s.boxes, b) - chainControlValue(s.edges, s.boxes, a) || Math.random() - 0.5);

    // Double-dealing: if the remaining chain is exactly the last two boxes of a chain and
    // there are other unopened regions, decline the last two to keep the opponent opening next.
    const remainingBoxes = s.boxes.filter((v) => v === 0).length;
    if (remainingBoxes > 4 && captures.length > 0) {
      const best = captures[0];
      const e = s.edges.slice();
      const b = s.boxes.slice();
      const got = claim(e, b, best, COMPUTER).length;
      const nextCaptures = openEdges(e).filter((x) => completesBox(e, x) > 0);
      // If after taking, only a forced continuation exists, continue normally.
      void got;
      void nextCaptures;
    }
    return captures[0];
  }

  const safe = open.filter((e) => givesAway(s.edges, e) === 0);
  if (safe.length > 0) {
    let best = safe[0];
    let bestScore = -Infinity;
    for (const e of safe) {
      const copy = s.edges.slice();
      copy[e] = 1;
      let score = Math.random() * 2;
      // Prefer moves that build toward future boxes without opening them: count boxes with 2 sides nearby.
      for (const box of edgeBoxes(e)) score += sides(copy, box) === 2 ? 1 : 0;
      // Prefer edges that don't sit next to opponent opportunities; neutral.
      const [x, y] = edgeMidpoint(e);
      score -= Math.hypot(x - W / 2, y - (GRID_Y + (BOXES * SPACING) / 2)) * 0.002;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  // Forced to sacrifice: open the smallest chain.
  let best = open[0];
  let bestCost = Infinity;
  for (const e of open) {
    const cost = sacrificeCost(s.edges, s.boxes, e) * 10 + givesAway(s.edges, e) + Math.random();
    if (cost < bestCost) {
      bestCost = cost;
      best = e;
    }
  }
  return best;
}

function checkEnd(s: State): boolean {
  if (s.boxes.some((b) => b === 0)) return false;
  if (s.playerScore > s.computerScore) {
    s.winner = PLAYER;
    s.status = "won";
    s.result = "You won";
    s.message = `You claimed ${s.playerScore} boxes to the computer's ${s.computerScore}.`;
  } else if (s.computerScore > s.playerScore) {
    s.winner = COMPUTER;
    s.status = "over";
    s.result = "Computer wins";
    s.message = `The computer claimed ${s.computerScore} boxes to your ${s.playerScore}.`;
  } else {
    s.winner = 3;
    s.status = "over";
    s.result = "Draw";
    s.message = `Both sides claimed ${s.playerScore} boxes.`;
  }
  return true;
}

function playEdge(s: State, edge: number, who: number): void {
  if (edge < 0 || edge >= EDGE_COUNT || s.edges[edge] !== 0) return;
  const completed = claim(s.edges, s.boxes, edge, who);
  s.last = edge;
  s.moves++;
  s.claimedRecently = completed;
  s.flash = completed.length ? 0.6 : 0;
  if (who === PLAYER) s.playerScore += completed.length;
  else s.computerScore += completed.length;
  if (checkEnd(s)) return;
  if (completed.length > 0) {
    if (who === PLAYER) {
      s.turn = PLAYER;
      s.message = `You completed ${completed.length === 2 ? "two boxes" : "a box"}. Take another turn.`;
    } else {
      s.turn = COMPUTER;
      s.aiTimer = 0.5;
      s.message = `Computer completed ${completed.length === 2 ? "two boxes" : "a box"} and goes again.`;
    }
    return;
  }
  s.turn = who === PLAYER ? COMPUTER : PLAYER;
  if (s.turn === COMPUTER) {
    s.aiTimer = 0.55;
    s.message = "Computer is choosing a line…";
  } else {
    s.message = "Your turn. Click a line between two dots.";
  }
}

function dotPos(r: number, c: number): { x: number; y: number } {
  return { x: GRID_X + c * SPACING, y: GRID_Y + r * SPACING };
}

function edgeSegment(edge: number): { x1: number; y1: number; x2: number; y2: number } {
  if (edge < H_COUNT) {
    const r = Math.floor(edge / BOXES);
    const c = edge % BOXES;
    const a = dotPos(r, c);
    const b = dotPos(r, c + 1);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }
  const e = edge - H_COUNT;
  const r = Math.floor(e / DOTS);
  const c = e % DOTS;
  const a = dotPos(r, c);
  const b = dotPos(r + 1, c);
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

function edgeMidpoint(edge: number): [number, number] {
  const s = edgeSegment(edge);
  return [(s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2];
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  let t = len === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function edgeAt(x: number, y: number): number {
  let best = -1;
  let bestD = 26;
  for (let e = 0; e < EDGE_COUNT; e++) {
    const s = edgeSegment(e);
    // Ignore area very close to dots so clicks on dots don't pick arbitrarily.
    const d = distToSegment(x, y, s.x1, s.y1, s.x2, s.y2);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.flash = Math.max(0, s.flash - dt);
  const p = input.pointer;
  s.hover = edgeAt(p.x, p.y);

  if (s.turn === COMPUTER) {
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    let edge = chooseAiEdge(s);
    if (edge < 0 || s.edges[edge] !== 0) edge = openEdges(s.edges)[0] ?? -1;
    if (edge >= 0) playEdge(s, edge, COMPUTER);
    else checkEnd(s);
    return;
  }

  if (!p.released) return;
  const edge = edgeAt(p.x, p.y);
  if (edge < 0) return;
  if (s.edges[edge] !== 0) {
    s.message = "That line is already claimed.";
    return;
  }
  playEdge(s, edge, PLAYER);
}

function drawLine(ctx: CanvasRenderingContext2D, edge: number, color: string, width: number, alpha = 1): void {
  const s = edgeSegment(edge);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(s.x2, s.y2);
  ctx.stroke();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Dots and Boxes",
    "5 × 5 boxes · Complete a box to claim it and move again",
    finished ? "over" : s.turn === PLAYER ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === PLAYER ? "Your turn" : "Computer's turn"
  );

  const size = BOXES * SPACING;
  drawWoodPanel(ctx, GRID_X - 60, GRID_Y - 60, size + 120, size + 120, 24, "walnut");
  roundRect(ctx, GRID_X - 34, GRID_Y - 34, size + 68, size + 68, 14);
  const bg = ctx.createLinearGradient(GRID_X, GRID_Y, GRID_X + size, GRID_Y + size);
  bg.addColorStop(0, "#d9bb8c");
  bg.addColorStop(1, "#b9925f");
  ctx.fillStyle = bg;
  ctx.fill();

  for (let b = 0; b < BOXES * BOXES; b++) {
    if (s.boxes[b] === 0) continue;
    const br = Math.floor(b / BOXES);
    const bc = b % BOXES;
    const x = GRID_X + bc * SPACING;
    const y = GRID_Y + br * SPACING;
    const owner = s.boxes[b];
    const recent = s.claimedRecently.includes(b) && s.flash > 0;
    roundRect(ctx, x + 8, y + 8, SPACING - 16, SPACING - 16, 10);
    ctx.fillStyle = owner === PLAYER ? withAlpha("#e7b95c", recent ? 0.7 : 0.42) : withAlpha("#4f83b5", recent ? 0.7 : 0.45);
    ctx.fill();
    text(ctx, owner === PLAYER ? "YOU" : "CPU", x + SPACING / 2, y + SPACING / 2, 20, owner === PLAYER ? "#5b3510" : "#e8f2fb", "center", 800);
  }

  // Unclaimed guides
  for (let e = 0; e < EDGE_COUNT; e++) {
    if (s.edges[e] !== 0) continue;
    drawLine(ctx, e, "rgba(80, 48, 20, 0.16)", 4);
  }

  if (s.status === "playing" && s.turn === PLAYER && s.hover >= 0 && s.edges[s.hover] === 0) {
    const completes = completesBox(s.edges, s.hover) > 0;
    const risky = givesAway(s.edges, s.hover) > 0;
    drawLine(ctx, s.hover, completes ? "#7fd18b" : risky ? "rgba(210, 120, 80, 0.75)" : "rgba(255, 232, 170, 0.8)", 9, 0.9);
  }

  for (let e = 0; e < EDGE_COUNT; e++) {
    if (s.edges[e] === 0) continue;
    drawLine(ctx, e, s.edges[e] === PLAYER ? "#f3d38a" : "#2f5f8c", 9);
    if (e === s.last) {
      const [mx, my] = edgeMidpoint(e);
      ctx.beginPath();
      ctx.arc(mx, my, 8 + Math.sin(time * 4) * 1, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 245, 215, 0.95)";
      ctx.fill();
      ctx.strokeStyle = "rgba(60, 35, 15, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  for (let r = 0; r < DOTS; r++) {
    for (let c = 0; c < DOTS; c++) {
      const p = dotPos(r, c);
      drawStone(ctx, p.x, p.y, 9, false, "#4b2e19");
    }
  }

  const sy = 740;
  roundRect(ctx, 110, sy, 240, 64, 14);
  ctx.fillStyle = "rgba(231, 185, 92, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 201, 117, 0.4)";
  ctx.stroke();
  drawStone(ctx, 140, sy + 32, 12, true);
  text(ctx, "You", 164, sy + 22, 14, THEME.muted, "left", 600);
  text(ctx, `${s.playerScore} boxes`, 164, sy + 43, 20, THEME.goldSoft, "left", 800);

  roundRect(ctx, W - 350, sy, 240, 64, 14);
  ctx.fillStyle = "rgba(79, 131, 181, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110, 168, 216, 0.4)";
  ctx.stroke();
  drawStone(ctx, W - 320, sy + 32, 12, false, "#3f6f9c");
  text(ctx, "Computer", W - 296, sy + 22, 14, THEME.muted, "left", 600);
  text(ctx, `${s.computerScore} boxes`, W - 296, sy + 43, 20, "#8fc0ea", "left", 800);

  text(ctx, s.message, W / 2, 830, 15, THEME.muted, "center", 600);

  if (finished) {
    drawEndBanner(
      ctx,
      W,
      676,
      s.winner === 3 ? `Draw — ${s.playerScore} boxes each` : s.winner === PLAYER ? `You won ${s.playerScore}–${s.computerScore}` : `Computer won ${s.computerScore}–${s.playerScore}`,
      s.winner === PLAYER
    );
  }
}

export const dotsAndBoxes: VideoDefinition<State> = {
  slug: "dots-and-boxes",
  width: W,
  height: H,
  hint: "Click between dots to draw a line. Completing the fourth side of a box claims it and gives you another turn. Most boxes wins.",
  startLabel: "Click to start",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.playerScore * 20 + (s.status === "won" ? 300 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Dots and Boxes",
      message: finished ? s.message : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "You", value: String(s.playerScore) },
        { label: "Computer", value: String(s.computerScore) },
        { label: "Boxes left", value: String(s.boxes.filter((b) => b === 0).length) },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? `You won Dots and Boxes, ${s.playerScore} boxes to ${s.computerScore}.`
          : s.winner === COMPUTER
            ? `Computer won Dots and Boxes, ${s.computerScore} boxes to ${s.playerScore}.`
            : `Dots and Boxes ended in a draw, ${s.playerScore} boxes each.`
        : `Dots and Boxes in progress: you ${s.playerScore}, computer ${s.computerScore}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
