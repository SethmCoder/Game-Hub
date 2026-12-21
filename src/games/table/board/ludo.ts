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
  drawWoodPanel,
  inside,
  text,
  withAlpha,
  type ButtonSpec,
} from "./shared";

const W = 780;
const H = 900;
const PLAYERS = 4;
const TOKENS = 4;
const FINISH = 56;
const HOME_START = 51;

const NAMES = ["You", "Green", "Yellow", "Blue"];
const COLORS = ["#d6453d", "#3f9b55", "#e0b12f", "#3d78c5"];
const LIGHTS = ["#f08a84", "#86cf98", "#f3d576", "#86aee6"];

const BOARD_X = 90;
const BOARD_Y = 112;
const CELL = 40;
const BOARD_PX = CELL * 15;

const TRACK: [number, number][] = [
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14],
];

const STARTS = [0, 13, 26, 39];
const SAFE = new Set([0, 13, 26, 39, 8, 21, 34, 47]);

const HOME_COLUMNS: [number, number][][] = [
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
];

const BASE_ORIGINS: [number, number][] = [
  [0, 9],
  [0, 0],
  [9, 0],
  [9, 9],
];

const BASE_SPOTS: [number, number][] = [
  [1.5, 1.5],
  [3.5, 1.5],
  [1.5, 3.5],
  [3.5, 3.5],
];

const HOME_SPOTS: [number, number][] = [
  [7, 8.1],
  [6.1, 7],
  [7, 5.9],
  [7.9, 7],
];

type Phase = "roll" | "rolling" | "choose" | "moving" | "pause";

interface Anim {
  player: number;
  token: number;
  path: number[];
  index: number;
  t: number;
  fromX: number;
  fromY: number;
}

interface State {
  status: VideoStatus;
  tokens: number[][];
  turn: number;
  phase: Phase;
  die: number;
  dieFace: number;
  timer: number;
  sixes: number;
  anim: Anim | null;
  legal: number[];
  winner: number;
  message: string;
  result: string;
  lastMoved: { player: number; token: number } | null;
  captures: number[];
  rolls: number;
  pointerX: number;
  pointerY: number;
  log: string;
  extra: boolean;
}

const ROLL_BUTTON: ButtonSpec = { id: "roll", label: "Roll dice", x: 300, y: 826, w: 180, h: 46 };
const DIE = { x: 610, y: 806, w: 72, h: 72 };

function create(): State {
  return {
    status: "ready",
    tokens: Array.from({ length: PLAYERS }, () => Array(TOKENS).fill(-1)),
    turn: 0,
    phase: "roll",
    die: 0,
    dieFace: 1,
    timer: 0,
    sixes: 0,
    anim: null,
    legal: [],
    winner: -1,
    message: "Roll the dice. A 6 lets a token leave your base.",
    result: "",
    lastMoved: null,
    captures: [0, 0, 0, 0],
    rolls: 0,
    pointerX: -1,
    pointerY: -1,
    log: "",
    extra: false,
  };
}

function trackIndex(player: number, progress: number): number {
  return (STARTS[player] + progress) % 52;
}

function cellXY(col: number, row: number): { x: number; y: number } {
  return { x: BOARD_X + (col + 0.5) * CELL, y: BOARD_Y + (row + 0.5) * CELL };
}

function tokenXY(player: number, token: number, progress: number, tokens: number[][]): { x: number; y: number } {
  if (progress < 0) {
    const [ox, oy] = BASE_ORIGINS[player];
    const [sx, sy] = BASE_SPOTS[token];
    return cellXY(ox + sx - 0.5, oy + sy - 0.5);
  }
  if (progress >= FINISH) {
    const [hx, hy] = HOME_SPOTS[player];
    const base = cellXY(hx, hy);
    const angle = (token / TOKENS) * Math.PI * 2;
    return { x: base.x + Math.cos(angle) * 9, y: base.y + Math.sin(angle) * 9 };
  }
  let pos: { x: number; y: number };
  if (progress >= HOME_START) {
    const [c, r] = HOME_COLUMNS[player][progress - HOME_START];
    pos = cellXY(c, r);
  } else {
    const [c, r] = TRACK[trackIndex(player, progress)];
    pos = cellXY(c, r);
  }
  // Offset stacked tokens slightly.
  const occupants: [number, number][] = [];
  for (let p = 0; p < PLAYERS; p++) {
    for (let t = 0; t < TOKENS; t++) {
      if (tokens[p][t] === progress && sameSquare(p, tokens[p][t], player, progress) && tokens[p][t] >= 0 && tokens[p][t] < FINISH) {
        occupants.push([p, t]);
      }
    }
  }
  if (occupants.length > 1) {
    const k = occupants.findIndex(([p, t]) => p === player && t === token);
    if (k >= 0) {
      const angle = (k / occupants.length) * Math.PI * 2;
      pos = { x: pos.x + Math.cos(angle) * 7, y: pos.y + Math.sin(angle) * 7 };
    }
  }
  return pos;
}

function sameSquare(p1: number, prog1: number, p2: number, prog2: number): boolean {
  if (prog1 < 0 || prog2 < 0 || prog1 >= HOME_START || prog2 >= HOME_START) {
    return p1 === p2 && prog1 === prog2;
  }
  return trackIndex(p1, prog1) === trackIndex(p2, prog2);
}

function occupantsAtTrack(tokens: number[][], index: number): { player: number; token: number }[] {
  const list: { player: number; token: number }[] = [];
  for (let p = 0; p < PLAYERS; p++) {
    for (let t = 0; t < TOKENS; t++) {
      const prog = tokens[p][t];
      if (prog >= 0 && prog < HOME_START && trackIndex(p, prog) === index) list.push({ player: p, token: t });
    }
  }
  return list;
}

function isBlockade(tokens: number[][], index: number, mover: number): boolean {
  const occ = occupantsAtTrack(tokens, index).filter((o) => o.player !== mover);
  const counts = new Map<number, number>();
  for (const o of occ) counts.set(o.player, (counts.get(o.player) ?? 0) + 1);
  for (const c of counts.values()) if (c >= 2) return true;
  return false;
}

function destination(progress: number, roll: number): number {
  if (progress < 0) return roll === 6 ? 0 : -1;
  const next = progress + roll;
  if (next > FINISH) return -1;
  return next;
}

function canMove(tokens: number[][], player: number, token: number, roll: number): boolean {
  const progress = tokens[player][token];
  if (progress >= FINISH) return false;
  const dest = destination(progress, roll);
  if (dest < 0) return false;
  if (progress < 0) {
    return !isBlockade(tokens, STARTS[player], player);
  }
  // Cannot pass or land on an opponent blockade on the main track.
  for (let step = progress + 1; step <= Math.min(dest, HOME_START - 1); step++) {
    if (isBlockade(tokens, trackIndex(player, step), player)) return false;
  }
  return true;
}

function legalTokens(tokens: number[][], player: number, roll: number): number[] {
  const list: number[] = [];
  for (let t = 0; t < TOKENS; t++) if (canMove(tokens, player, t, roll)) list.push(t);
  return list;
}

function homeCount(tokens: number[][], player: number): number {
  return tokens[player].filter((p) => p >= FINISH).length;
}

function startRoll(s: State): void {
  if (s.phase !== "roll") return;
  s.phase = "rolling";
  s.timer = 0.55;
  s.rolls++;
  s.message = `${NAMES[s.turn]} ${s.turn === 0 ? "are" : "is"} rolling…`;
}

function resolveRoll(s: State): void {
  s.die = 1 + Math.floor(Math.random() * 6);
  s.dieFace = s.die;
  if (s.die === 6) s.sixes++;
  else s.sixes = 0;

  if (s.sixes >= 3) {
    s.message = `${NAMES[s.turn]} rolled a third six in a row and ${s.turn === 0 ? "lose" : "loses"} the turn.`;
    s.log = s.message;
    s.sixes = 0;
    s.phase = "pause";
    s.timer = 0.8;
    s.extra = false;
    return;
  }

  s.legal = legalTokens(s.tokens, s.turn, s.die);
  if (s.legal.length === 0) {
    s.message = `${NAMES[s.turn]} rolled ${s.die} and ${s.turn === 0 ? "have" : "has"} no legal move.`;
    s.log = s.message;
    s.phase = "pause";
    s.timer = 0.75;
    s.extra = s.die === 6;
    return;
  }

  if (s.turn === 0) {
    if (s.legal.length === 1) {
      s.phase = "pause";
      s.timer = 0.35;
      s.message = `You rolled ${s.die}. Moving your only available token.`;
      // mark auto move by choosing phase with single
      s.phase = "choose";
      s.timer = 0.4;
      return;
    }
    s.phase = "choose";
    s.message = `You rolled ${s.die}. Click a highlighted token to move it.`;
    return;
  }

  s.phase = "choose";
  s.timer = 0.55;
  s.message = `${NAMES[s.turn]} rolled ${s.die}.`;
}

function aiChoose(s: State): number {
  const player = s.turn;
  let best = s.legal[0];
  let bestScore = -Infinity;
  for (const t of s.legal) {
    const prog = s.tokens[player][t];
    const dest = destination(prog, s.die);
    let score = Math.random() * 3;
    if (dest >= FINISH) score += 120;
    else if (dest >= HOME_START) score += 60 + dest;
    if (prog < 0) score += 55;
    if (dest >= 0 && dest < HOME_START) {
      const idx = trackIndex(player, dest);
      const occ = occupantsAtTrack(s.tokens, idx).filter((o) => o.player !== player);
      if (occ.length > 0 && !SAFE.has(idx)) score += 90 + occ.length * 10;
      if (SAFE.has(idx)) score += 18;
      // danger: opponent behind within 6
      for (let p = 0; p < PLAYERS; p++) {
        if (p === player) continue;
        for (const op of s.tokens[p]) {
          if (op < 0 || op >= HOME_START) continue;
          const oi = trackIndex(p, op);
          const gap = (idx - oi + 52) % 52;
          if (gap >= 1 && gap <= 6 && !SAFE.has(idx)) score -= 14;
          const curIdx = prog >= 0 && prog < HOME_START ? trackIndex(player, prog) : -1;
          if (curIdx >= 0) {
            const curGap = (curIdx - oi + 52) % 52;
            if (curGap >= 1 && curGap <= 6 && !SAFE.has(curIdx)) score += 10;
          }
        }
      }
      score += dest * 0.6;
      const own = occupantsAtTrack(s.tokens, idx).filter((o) => o.player === player);
      if (own.length >= 1) score += 8;
    } else {
      score += Math.max(0, dest) * 0.4;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function buildPath(progress: number, roll: number): number[] {
  if (progress < 0) return [0];
  const path: number[] = [];
  for (let p = progress + 1; p <= progress + roll; p++) path.push(p);
  return path;
}

function beginMove(s: State, token: number): void {
  const progress = s.tokens[s.turn][token];
  const path = buildPath(progress, s.die);
  const from = tokenXY(s.turn, token, progress, s.tokens);
  s.anim = { player: s.turn, token, path, index: 0, t: 0, fromX: from.x, fromY: from.y };
  s.phase = "moving";
  s.legal = [];
  s.lastMoved = { player: s.turn, token };
}

function finishMove(s: State): void {
  const anim = s.anim;
  if (!anim) return;
  const player = anim.player;
  const token = anim.token;
  const dest = anim.path[anim.path.length - 1];
  s.tokens[player][token] = dest;
  s.anim = null;

  let captured = 0;
  if (dest >= 0 && dest < HOME_START) {
    const idx = trackIndex(player, dest);
    if (!SAFE.has(idx)) {
      for (const o of occupantsAtTrack(s.tokens, idx)) {
        if (o.player === player) continue;
        s.tokens[o.player][o.token] = -1;
        captured++;
      }
    }
  }
  if (captured > 0) {
    s.captures[player] += captured;
    s.log = `${NAMES[player]} captured ${captured} ${captured === 1 ? "token" : "tokens"}.`;
  }

  if (homeCount(s.tokens, player) === TOKENS) {
    s.winner = player;
    if (player === 0) {
      s.status = "won";
      s.result = "You won";
      s.message = "You brought all four tokens home.";
    } else {
      s.status = "over";
      s.result = `${NAMES[player]} wins`;
      s.message = `${NAMES[player]} brought all four tokens home.`;
    }
    s.phase = "pause";
    return;
  }

  const extra = s.die === 6;
  if (extra) {
    s.extra = true;
    s.phase = "roll";
    s.timer = player === 0 ? 0 : 0.6;
    s.message =
      player === 0
        ? `You rolled a 6${captured ? " and captured" : ""}. Roll again.`
        : `${NAMES[player]} rolled a 6 and rolls again.`;
    if (dest >= FINISH) s.message = `${NAMES[player]} brought a token home. ${s.message}`;
    return;
  }

  s.sixes = 0;
  nextTurn(s);
  if (captured > 0) s.message = `${s.log} ${s.message}`;
  else if (dest >= FINISH) s.message = `${NAMES[player]} brought a token home. ${s.message}`;
}

function nextTurn(s: State): void {
  s.turn = (s.turn + 1) % PLAYERS;
  s.phase = "roll";
  s.extra = false;
  s.legal = [];
  s.sixes = 0;
  s.timer = s.turn === 0 ? 0 : 0.55;
  s.die = 0;
  s.message = s.turn === 0 ? "Your turn. Roll the dice." : `${NAMES[s.turn]} is about to roll.`;
}

function advanceAfterPause(s: State): void {
  if (s.extra) {
    s.extra = false;
    s.phase = "roll";
    s.timer = s.turn === 0 ? 0 : 0.5;
    s.message = s.turn === 0 ? "Roll again." : `${NAMES[s.turn]} rolls again.`;
    return;
  }
  nextTurn(s);
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;
  if (s.status !== "playing") return;

  if (s.phase === "moving" && s.anim) {
    s.anim.t += dt / 0.13;
    while (s.anim && s.anim.t >= 1) {
      const anim = s.anim;
      anim.t -= 1;
      const reached = anim.path[anim.index];
      const pos = tokenXY(anim.player, anim.token, reached, s.tokens);
      anim.fromX = pos.x;
      anim.fromY = pos.y;
      anim.index++;
      // temporarily store progress for drawing intermediate positions
      s.tokens[anim.player][anim.token] = reached;
      if (anim.index >= anim.path.length) {
        finishMove(s);
        break;
      }
    }
    return;
  }

  if (s.phase === "rolling") {
    s.timer -= dt;
    s.dieFace = 1 + Math.floor(Math.random() * 6);
    if (s.timer <= 0) resolveRoll(s);
    return;
  }

  if (s.phase === "pause") {
    s.timer -= dt;
    if (s.timer <= 0) advanceAfterPause(s);
    return;
  }

  if (s.phase === "roll") {
    if (s.turn === 0) {
      if (input.pressed("space") || input.pressed("enter") || input.pressed("r") || (p.released && (inside(ROLL_BUTTON, p.x, p.y) || inside(DIE, p.x, p.y)))) {
        startRoll(s);
      }
    } else {
      s.timer -= dt;
      if (s.timer <= 0) startRoll(s);
    }
    return;
  }

  if (s.phase === "choose") {
    if (s.turn !== 0) {
      s.timer -= dt;
      if (s.timer <= 0) {
        const token = aiChoose(s);
        if (s.legal.includes(token)) beginMove(s, token);
        else if (s.legal.length > 0) beginMove(s, s.legal[0]);
        else {
          s.phase = "pause";
          s.timer = 0.3;
        }
      }
      return;
    }
    if (s.legal.length === 1) {
      s.timer -= dt;
      if (s.timer <= 0 || (p.released && tokenHit(s, p.x, p.y) === s.legal[0])) {
        beginMove(s, s.legal[0]);
      }
      return;
    }
    if (p.released) {
      const hit = tokenHit(s, p.x, p.y);
      if (hit >= 0 && s.legal.includes(hit)) beginMove(s, hit);
      else if (hit >= 0) s.message = "That token cannot move with this roll. Choose a highlighted token.";
    }
    for (let i = 0; i < TOKENS; i++) {
      if (input.pressed(String(i + 1)) && s.legal.includes(i)) beginMove(s, i);
    }
  }
}

function tokenHit(s: State, x: number, y: number): number {
  let best = -1;
  let bestD = 24;
  for (let t = 0; t < TOKENS; t++) {
    if (s.anim && s.anim.player === 0 && s.anim.token === t) continue;
    const pos = tokenXY(0, t, s.tokens[0][t], s.tokens);
    const d = Math.hypot(pos.x - x, pos.y - y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function drawDie(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, face: number, active: boolean): void {
  ctx.save();
  ctx.shadowColor = active ? "rgba(240, 201, 117, 0.6)" : "rgba(0,0,0,0.5)";
  ctx.shadowBlur = active ? 16 : 8;
  ctx.shadowOffsetY = 4;
  roundRect(ctx, x, y, size, size, 12);
  const g = ctx.createLinearGradient(x, y, x + size, y + size);
  g.addColorStop(0, "#fffaf0");
  g.addColorStop(1, "#d9cfbd");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, size, size, 12);
  ctx.strokeStyle = active ? THEME.goldSoft : "rgba(0,0,0,0.3)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const pips: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [[0.28, 0.28], [0.72, 0.72]],
    3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
    4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
    5: [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
    6: [[0.28, 0.25], [0.72, 0.25], [0.28, 0.5], [0.72, 0.5], [0.28, 0.75], [0.72, 0.75]],
  };
  for (const [px, py] of pips[face] ?? pips[1]) {
    ctx.beginPath();
    ctx.arc(x + px * size, y + py * size, size * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = "#2a211b";
    ctx.fill();
  }
}

function drawToken(ctx: CanvasRenderingContext2D, x: number, y: number, player: number, r: number, highlight: boolean, time: number): void {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
  g.addColorStop(0, LIGHTS[player]);
  g.addColorStop(0.6, COLORS[player]);
  g.addColorStop(1, withAlpha("#000000", 1) === "" ? COLORS[player] : shade(COLORS[player]));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = player === 2 ? "rgba(90, 60, 0, 0.6)" : "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fill();
  if (highlight) {
    ctx.beginPath();
    ctx.arc(x, y, r + 5 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff1c4";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * 0.55);
  const g = Math.round(((n >> 8) & 255) * 0.55);
  const b = Math.round((n & 255) * 0.55);
  return `rgb(${r}, ${g}, ${b})`;
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(90, 60, 25, 0.35)";
  ctx.fill();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Ludo",
    "You (red) against Green, Yellow, and Blue",
    finished ? "over" : s.turn === 0 ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === 0 ? "Your turn" : `${NAMES[s.turn]}'s turn`
  );

  drawWoodPanel(ctx, BOARD_X - 26, BOARD_Y - 26, BOARD_PX + 52, BOARD_PX + 52, 22, "walnut");

  // Board base
  roundRect(ctx, BOARD_X, BOARD_Y, BOARD_PX, BOARD_PX, 8);
  ctx.fillStyle = "#efe2c8";
  ctx.fill();

  // Bases
  for (let p = 0; p < PLAYERS; p++) {
    const [ox, oy] = BASE_ORIGINS[p];
    const x = BOARD_X + ox * CELL;
    const y = BOARD_Y + oy * CELL;
    ctx.fillStyle = COLORS[p];
    ctx.fillRect(x, y, CELL * 6, CELL * 6);
    roundRect(ctx, x + CELL, y + CELL, CELL * 4, CELL * 4, 14);
    ctx.fillStyle = "#f7efdf";
    ctx.fill();
    ctx.strokeStyle = withAlpha(COLORS[p], 0.6);
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const [sx, sy] of BASE_SPOTS) {
      const c = cellXY(ox + sx - 0.5, oy + sy - 0.5);
      ctx.beginPath();
      ctx.arc(c.x, c.y, CELL * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(COLORS[p], 0.18);
      ctx.fill();
      ctx.strokeStyle = withAlpha(COLORS[p], 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const label = p === 0 ? "YOU" : NAMES[p].toUpperCase();
    text(ctx, label, x + CELL * 3, y + (oy === 0 ? CELL * 0.5 : CELL * 5.5), 15, "rgba(255,255,255,0.92)", "center", 800);
  }

  // Track squares
  const trackSet = new Map<string, number>();
  TRACK.forEach(([c, r], i) => trackSet.set(`${c},${r}`, i));
  for (const [key, i] of trackSet) {
    const [c, r] = key.split(",").map(Number);
    const x = BOARD_X + c * CELL;
    const y = BOARD_Y + r * CELL;
    const startPlayer = STARTS.indexOf(i);
    ctx.fillStyle = startPlayer >= 0 ? withAlpha(COLORS[startPlayer], 0.75) : "#fbf5e8";
    ctx.fillRect(x, y, CELL, CELL);
    ctx.strokeStyle = "rgba(90, 60, 30, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
    if (SAFE.has(i) && startPlayer < 0) drawStar(ctx, x + CELL / 2, y + CELL / 2, CELL * 0.32);
    if (startPlayer >= 0) {
      // arrow indicating direction
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.arc(x + CELL / 2, y + CELL / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Home columns
  for (let p = 0; p < PLAYERS; p++) {
    for (const [c, r] of HOME_COLUMNS[p]) {
      const x = BOARD_X + c * CELL;
      const y = BOARD_Y + r * CELL;
      ctx.fillStyle = withAlpha(COLORS[p], 0.7);
      ctx.fillRect(x, y, CELL, CELL);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
    }
  }

  // Center home triangles
  const cx0 = BOARD_X + 6 * CELL;
  const cy0 = BOARD_Y + 6 * CELL;
  const size = 3 * CELL;
  const mid = { x: cx0 + size / 2, y: cy0 + size / 2 };
  const tris: [number, [number, number], [number, number]][] = [
    [0, [cx0, cy0 + size], [cx0 + size, cy0 + size]],
    [1, [cx0, cy0], [cx0, cy0 + size]],
    [2, [cx0, cy0], [cx0 + size, cy0]],
    [3, [cx0 + size, cy0], [cx0 + size, cy0 + size]],
  ];
  for (const [p, a, b] of tris) {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(mid.x, mid.y);
    ctx.closePath();
    ctx.fillStyle = COLORS[p];
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Last move highlight
  if (s.lastMoved) {
    const prog = s.tokens[s.lastMoved.player][s.lastMoved.token];
    if (!(s.anim && s.anim.player === s.lastMoved.player && s.anim.token === s.lastMoved.token)) {
      const pos = tokenXY(s.lastMoved.player, s.lastMoved.token, prog, s.tokens);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 21, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 220, 130, 0.9)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // Tokens
  for (let p = 0; p < PLAYERS; p++) {
    for (let t = 0; t < TOKENS; t++) {
      let pos = tokenXY(p, t, s.tokens[p][t], s.tokens);
      if (s.anim && s.anim.player === p && s.anim.token === t) {
        const anim = s.anim;
        const targetProg = anim.path[Math.min(anim.index, anim.path.length - 1)];
        const target = tokenXY(p, t, targetProg, s.tokens);
        const e = Math.min(1, anim.t);
        const hop = Math.sin(e * Math.PI) * 10;
        pos = {
          x: anim.fromX + (target.x - anim.fromX) * e,
          y: anim.fromY + (target.y - anim.fromY) * e - hop,
        };
      }
      const highlight = s.status === "playing" && s.turn === 0 && s.phase === "choose" && p === 0 && s.legal.includes(t);
      drawToken(ctx, pos.x, pos.y, p, 13, highlight, time);
    }
  }

  // Turn panels
  const panelY = 742;
  for (let p = 0; p < PLAYERS; p++) {
    const x = 90 + p * 152;
    roundRect(ctx, x, panelY, 140, 50, 12);
    ctx.fillStyle = s.turn === p && !finished ? withAlpha(COLORS[p], 0.35) : "rgba(255,255,255,0.05)";
    ctx.fill();
    ctx.strokeStyle = s.turn === p && !finished ? COLORS[p] : "rgba(255,255,255,0.12)";
    ctx.lineWidth = s.turn === p ? 2.5 : 1;
    ctx.stroke();
    drawToken(ctx, x + 22, panelY + 25, p, 10, false, time);
    text(ctx, NAMES[p], x + 40, panelY + 17, 14, THEME.ivory, "left", 750);
    text(ctx, `Home ${homeCount(s.tokens, p)}/4`, x + 40, panelY + 35, 12, THEME.muted, "left", 600);
  }

  drawDie(ctx, DIE.x, DIE.y, DIE.w, s.phase === "rolling" ? s.dieFace : s.die || s.dieFace, s.turn === 0 && s.phase === "roll" && s.status === "playing");
  drawButton(
    ctx,
    { ...ROLL_BUTTON, disabled: !(s.turn === 0 && s.phase === "roll" && s.status === "playing"), active: s.turn === 0 && s.phase === "roll" && s.status === "playing" },
    inside(ROLL_BUTTON, s.pointerX, s.pointerY)
  );
  text(ctx, s.message, 90, 850, 14, THEME.muted, "left", 600);

  if (finished) {
    drawEndBanner(
      ctx,
      W,
      390,
      s.winner === 0 ? "You brought all four tokens home and won" : `${NAMES[s.winner]} brought all four tokens home and won`,
      s.winner === 0
    );
  }
}

export const ludo: VideoDefinition<State> = {
  slug: "ludo",
  width: W,
  height: H,
  hint: "Roll the dice and move your red tokens around the track. Leave base with a 6, capture rivals, and bring all four tokens home with exact rolls.",
  startLabel: "Click to start",
  touchButtons: [{ label: "Roll dice", key: "r" }],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    const home = homeCount(s.tokens, 0);
    return {
      score: home * 100 + s.captures[0] * 25 + s.tokens[0].reduce((a, b) => a + Math.max(0, b), 0) + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Ludo",
      message: finished ? s.message : s.turn === 0 ? "Your turn" : `${NAMES[s.turn]}'s turn`,
      stats: [
        { label: "Home", value: `${home}/4` },
        { label: "Die", value: s.die ? String(s.die) : "–" },
        { label: "Captures", value: String(s.captures[0]) },
        { label: "Rivals home", value: [1, 2, 3].map((p) => homeCount(s.tokens, p)).join("/") },
      ],
      summary: finished
        ? s.winner === 0
          ? "You won Ludo by bringing all four tokens home."
          : `${NAMES[s.winner]} won Ludo by bringing all four tokens home. You had ${home} of 4 tokens home.`
        : `Ludo in progress. You have ${home} of 4 tokens home.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
