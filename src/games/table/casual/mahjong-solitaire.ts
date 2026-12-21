import {
  burst,
  clamp,
  roundRect,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  GOLD_LIGHT,
  H,
  MUTED,
  SERIF,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  drawToast,
  formatTime,
  hitButton,
  inside,
  paintParticles,
  panel,
  say,
  shuffle,
  stepParticles,
  text,
  tickNotice,
  type Button,
} from "./shared";

/**
 * Positions use half-tile units: a tile spans 2 units in x and y.
 * Layers stack upward, and higher layers may sit on half-tile offsets.
 */
interface Pos {
  x: number;
  y: number;
  z: number;
}

function buildLayout(): Pos[] {
  const pos: Pos[] = [];
  const addRow = (z: number, y: number, xs: number[]) => {
    for (const x of xs) pos.push({ x, y, z });
  };
  const range = (start: number, count: number, step = 2) => Array.from({ length: count }, (_, i) => start + i * step);

  // Bottom layer: the turtle body, 87 tiles.
  addRow(0, 0, range(2, 12));
  addRow(0, 2, range(6, 8));
  addRow(0, 4, range(4, 10));
  addRow(0, 6, range(2, 12));
  addRow(0, 6, [-2]); // tail
  addRow(0, 8, range(2, 12));
  addRow(0, 8, [26, 28]); // head
  addRow(0, 10, range(4, 10));
  addRow(0, 12, range(6, 8));
  addRow(0, 14, range(2, 12));

  // Second layer: 6 × 6 = 36
  for (let r = 0; r < 6; r++) addRow(1, 2 + r * 2, range(8, 6));
  // Third layer: 4 × 4 = 16
  for (let r = 0; r < 4; r++) addRow(2, 4 + r * 2, range(10, 4));
  // Fourth layer: 2 × 2 = 4
  for (let r = 0; r < 2; r++) addRow(3, 6 + r * 2, range(12, 2));
  // Crown tile
  pos.push({ x: 13, y: 7, z: 4 });
  return pos;
}

const LAYOUT = buildLayout();

type Suit = "dots" | "bamboo" | "chars" | "wind" | "dragon" | "flower" | "season";

interface Face {
  suit: Suit;
  value: number;
  /** Tiles match when their match keys are equal. */
  key: string;
  label: string;
}

function faceKey(suit: Suit, value: number): string {
  if (suit === "flower" || suit === "season") return suit;
  return `${suit}-${value}`;
}

function buildDeck(): Face[] {
  const deck: Face[] = [];
  const add = (suit: Suit, value: number, label: string, copies: number) => {
    for (let i = 0; i < copies; i++) deck.push({ suit, value, key: faceKey(suit, value), label });
  };
  for (let v = 1; v <= 9; v++) {
    add("dots", v, String(v), 4);
    add("bamboo", v, String(v), 4);
    add("chars", v, String(v), 4);
  }
  ["E", "S", "W", "N"].forEach((w, i) => add("wind", i + 1, w, 4));
  add("dragon", 1, "中", 4);
  add("dragon", 2, "發", 4);
  add("dragon", 3, " White", 4);
  ["Plum", "Orchid", "Chrys.", "Grove"].forEach((name, i) => add("flower", i + 1, name, 1));
  ["Spring", "Summer", "Autumn", "Winter"].forEach((name, i) => add("season", i + 1, name, 1));
  return deck;
}

const DECK = buildDeck();

interface Tile {
  id: number;
  pos: Pos;
  face: Face;
  removed: boolean;
  x: number;
  y: number;
  removeAnim: number;
  shake: number;
  hint: number;
}

interface UndoEntry {
  a: number;
  b: number;
}

interface State {
  status: VideoStatus;
  tiles: Tile[];
  selected: number;
  undoStack: UndoEntry[];
  moves: number;
  time: number;
  score: number;
  hints: number;
  shuffles: number;
  combo: number;
  endTimer: number;
  stuck: boolean;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  deal: number;
  layoutName: string;
}

const TILE_W = 46;
const TILE_H = 60;
const ORIGIN_X = 92;
const ORIGIN_Y = 112;
const DEPTH = 5;

function overlaps(a: Pos, b: Pos): boolean {
  return Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;
}

function isCovered(tiles: Tile[], t: Tile): boolean {
  return tiles.some((o) => !o.removed && o !== t && o.pos.z > t.pos.z && overlaps(o.pos, t.pos));
}

function sideBlocked(tiles: Tile[], t: Tile, side: -1 | 1): boolean {
  return tiles.some((o) => {
    if (o.removed || o === t || o.pos.z !== t.pos.z) return false;
    if (Math.abs(o.pos.y - t.pos.y) >= 2) return false;
    const dx = o.pos.x - t.pos.x;
    return side < 0 ? dx < 0 && dx >= -2 : dx > 0 && dx <= 2;
  });
}

function isFree(tiles: Tile[], t: Tile): boolean {
  if (t.removed) return false;
  if (isCovered(tiles, t)) return false;
  return !sideBlocked(tiles, t, -1) || !sideBlocked(tiles, t, 1);
}

function freeTiles(tiles: Tile[]): Tile[] {
  return tiles.filter((t) => isFree(tiles, t));
}

function screenPos(p: Pos): { x: number; y: number } {
  return {
    x: ORIGIN_X + (p.x / 2) * TILE_W - p.z * DEPTH,
    y: ORIGIN_Y + (p.y / 2) * TILE_H - p.z * (DEPTH + 2),
  };
}

/**
 * Reverse construction: repeatedly remove two currently free positions and
 * assign them matching faces. Replaying those removals clears the board,
 * so every generated deal is solvable.
 */
function solvableAssignment(positions: Pos[], faces: Face[]): Map<number, Face> | null {
  // Group faces into matching pairs.
  const byKey = new Map<string, Face[]>();
  for (const f of faces) {
    const list = byKey.get(f.key) ?? [];
    list.push(f);
    byKey.set(f.key, list);
  }
  const pairs: [Face, Face][] = [];
  for (const list of byKey.values()) {
    const shuffled = shuffle(list);
    for (let i = 0; i + 1 < shuffled.length; i += 2) pairs.push([shuffled[i], shuffled[i + 1]]);
  }
  if (pairs.length * 2 !== positions.length) return null;

  for (let attempt = 0; attempt < 200; attempt++) {
    const present: Tile[] = positions.map((pos, id) => ({
      id,
      pos,
      face: faces[0],
      removed: false,
      x: 0,
      y: 0,
      removeAnim: 0,
      shake: 0,
      hint: 0,
    }));
    const order: [number, number][] = [];
    let ok = true;
    let remaining = present.length;
    while (remaining > 0) {
      const free = shuffle(freeTiles(present));
      if (free.length < 2) {
        ok = false;
        break;
      }
      const a = free[0];
      // Prefer a partner that is not adjacent in a way that... any free partner works.
      const b = free[1 + Math.floor(Math.random() * (free.length - 1))];
      a.removed = true;
      b.removed = true;
      order.push([a.id, b.id]);
      remaining -= 2;
    }
    if (!ok) continue;
    const pairList = shuffle(pairs);
    const result = new Map<number, Face>();
    order.forEach(([a, b], i) => {
      result.set(a, pairList[i][0]);
      result.set(b, pairList[i][1]);
    });
    return result;
  }
  return null;
}

function newGame(s: State): void {
  const assignment = solvableAssignment(LAYOUT, DECK);
  s.tiles = LAYOUT.map((pos, id) => {
    const sp = screenPos(pos);
    return {
      id,
      pos,
      face: assignment?.get(id) ?? DECK[id % DECK.length],
      removed: false,
      x: sp.x,
      y: sp.y,
      removeAnim: 0,
      shake: 0,
      hint: 0,
    };
  });
  s.selected = -1;
  s.undoStack = [];
  s.moves = 0;
  s.time = 0;
  s.hints = 0;
  s.shuffles = 0;
  s.combo = 0;
  s.endTimer = 0;
  s.stuck = false;
  s.deal = 0;
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    tiles: [],
    selected: -1,
    undoStack: [],
    moves: 0,
    time: 0,
    score: 0,
    hints: 0,
    shuffles: 0,
    combo: 0,
    endTimer: 0,
    stuck: false,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    deal: 0,
    layoutName: "Turtle",
  };
  newGame(s);
  s.score = 0;
  return s;
}

function findPairs(s: State): [Tile, Tile][] {
  const free = freeTiles(s.tiles);
  const pairs: [Tile, Tile][] = [];
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      if (free[i].face.key === free[j].face.key) pairs.push([free[i], free[j]]);
    }
  }
  return pairs;
}

function remaining(s: State): number {
  return s.tiles.filter((t) => !t.removed).length;
}

function checkStuck(s: State): void {
  s.stuck = s.status === "playing" && remaining(s) > 0 && findPairs(s).length === 0;
}

function removePair(s: State, a: Tile, b: Tile): void {
  a.removed = true;
  b.removed = true;
  a.removeAnim = 1;
  b.removeAnim = 1;
  s.undoStack.push({ a: a.id, b: b.id });
  s.moves++;
  s.combo++;
  s.selected = -1;
  const points = 50 + Math.min(10, s.combo) * 10 + Math.max(a.pos.z, b.pos.z) * 10;
  s.score += points;
  for (const t of [a, b]) {
    burst(s.particles, t.x + TILE_W / 2, t.y + TILE_H / 2, t.face.suit === "flower" || t.face.suit === "season" ? "#f9a8d4" : GOLD_LIGHT, 12, 140);
  }
  for (const t of s.tiles) t.hint = 0;
  if (remaining(s) === 0) {
    s.status = "won";
    s.endTimer = 0;
    const bonus = Math.max(0, 3000 - Math.floor(s.time) * 3) + Math.max(0, 1000 - s.hints * 200 - s.shuffles * 250);
    s.score += bonus;
    say(s, `Board cleared! Bonus +${bonus}`, 3);
    for (let i = 0; i < 12; i++) burst(s.particles, 150 + Math.random() * 650, 120 + Math.random() * 380, i % 2 ? GOLD_LIGHT : "#f5f0e6", 14, 220);
    return;
  }
  checkStuck(s);
  if (s.stuck) say(s, "No matching free tiles remain. Shuffle to continue.", 2.6);
}

function clickTile(s: State, t: Tile): void {
  if (!isFree(s.tiles, t)) {
    t.shake = 0.4;
    say(s, isCovered(s.tiles, t) ? "That tile is covered" : "That tile is blocked on both sides", 1.2);
    return;
  }
  if (s.selected === t.id) {
    s.selected = -1;
    return;
  }
  if (s.selected >= 0) {
    const sel = s.tiles[s.selected];
    if (sel && !sel.removed && sel.face.key === t.face.key) {
      removePair(s, sel, t);
      return;
    }
  }
  s.selected = t.id;
  for (const o of s.tiles) o.hint = 0;
}

function undo(s: State): void {
  if (s.status !== "playing" && s.status !== "won") return;
  const entry = s.undoStack.pop();
  if (!entry) {
    say(s, "Nothing to undo");
    return;
  }
  s.tiles[entry.a].removed = false;
  s.tiles[entry.b].removed = false;
  s.tiles[entry.a].removeAnim = 0;
  s.tiles[entry.b].removeAnim = 0;
  s.selected = -1;
  s.combo = 0;
  if (s.status === "won") s.status = "playing";
  checkStuck(s);
}

function hint(s: State): void {
  if (s.status !== "playing") return;
  const pairs = findPairs(s);
  if (!pairs.length) {
    say(s, "No moves available. Try Shuffle.", 1.8);
    return;
  }
  for (const t of s.tiles) t.hint = 0;
  const [a, b] = pairs[Math.floor(Math.random() * pairs.length)];
  a.hint = 3;
  b.hint = 3;
  s.hints++;
  s.selected = -1;
}

function reshuffle(s: State): void {
  if (s.status !== "playing") return;
  const left = s.tiles.filter((t) => !t.removed);
  if (left.length < 2) return;
  const assignment = solvableAssignment(
    left.map((t) => t.pos),
    left.map((t) => t.face)
  );
  if (!assignment) {
    say(s, "Could not reshuffle these tiles", 1.5);
    return;
  }
  left.forEach((t, i) => {
    const face = assignment.get(i);
    if (face) t.face = face;
    t.hint = 0;
  });
  s.selected = -1;
  s.shuffles++;
  s.combo = 0;
  s.deal = 0;
  checkStuck(s);
  say(s, "Tiles reshuffled into a solvable arrangement", 1.8);
}

function tileAt(s: State, x: number, y: number): Tile | null {
  const ordered = [...s.tiles].filter((t) => !t.removed).sort((a, b) => b.pos.z - a.pos.z || b.pos.y - a.pos.y || b.pos.x - a.pos.x);
  for (const t of ordered) {
    if (inside(x, y, { x: t.x, y: t.y, w: TILE_W, h: TILE_H })) return t;
  }
  return null;
}

function buttons(s: State): Button[] {
  const x = 800;
  const playing = s.status === "playing";
  return [
    { id: "hint", label: "Hint", sub: "H", x, y: 330, w: 170, h: 44, disabled: !playing },
    { id: "shuffle", label: "Shuffle", sub: "S", x, y: 382, w: 170, h: 44, disabled: !playing, tone: s.stuck ? "gold" : "plain" },
    { id: "undo", label: "Undo", sub: "U", x, y: 434, w: 170, h: 44, disabled: s.undoStack.length === 0 || s.status === "ready" },
    { id: "new", label: "New board", sub: "N", x, y: 486, w: 170, h: 44 },
  ];
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.deal = Math.min(1, s.deal + dt * 1.6);
  for (const t of s.tiles) {
    t.shake = Math.max(0, t.shake - dt);
    t.hint = Math.max(0, t.hint - dt);
    if (t.removed) t.removeAnim = Math.max(0, t.removeAnim - dt * 3);
  }

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id === "new") newGame(s);
      else if (id === "undo") undo(s);
    }
    if (input.pressed("n")) newGame(s);
    if (input.pressed("u")) undo(s);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id === "hint") hint(s);
    else if (id === "shuffle") reshuffle(s);
    else if (id === "undo") undo(s);
    else if (id === "new") newGame(s);
    else {
      const t = tileAt(s, input.pointer.x, input.pointer.y);
      if (t) clickTile(s, t);
      else s.selected = -1;
    }
    return;
  }
  if (input.pressed("h")) hint(s);
  if (input.pressed("s")) reshuffle(s);
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (input.pressed("n")) newGame(s);
  if (input.pressed("escape")) s.selected = -1;
}

const CHAR_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const WIND_CHARS = ["東", "南", "西", "北"];

function drawFace(ctx: CanvasRenderingContext2D, face: Face, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (face.suit === "dots") {
    const n = face.value;
    const positions: [number, number][][] = [
      [[0, 0]],
      [[0, -0.45], [0, 0.45]],
      [[-0.45, -0.5], [0, 0], [0.45, 0.5]],
      [[-0.4, -0.45], [0.4, -0.45], [-0.4, 0.45], [0.4, 0.45]],
      [[-0.45, -0.5], [0.45, -0.5], [0, 0], [-0.45, 0.5], [0.45, 0.5]],
      [[-0.4, -0.55], [0.4, -0.55], [-0.4, 0], [0.4, 0], [-0.4, 0.55], [0.4, 0.55]],
      [[-0.45, -0.6], [0, -0.6], [0.45, -0.6], [-0.4, 0], [0.4, 0], [-0.4, 0.55], [0.4, 0.55]],
      [[-0.4, -0.65], [0.4, -0.65], [-0.4, -0.22], [0.4, -0.22], [-0.4, 0.22], [0.4, 0.22], [-0.4, 0.65], [0.4, 0.65]],
      [[-0.5, -0.6], [0, -0.6], [0.5, -0.6], [-0.5, 0], [0, 0], [0.5, 0], [-0.5, 0.6], [0, 0.6], [0.5, 0.6]],
    ];
    const pts = positions[n - 1];
    const r = n === 1 ? 10 : n <= 4 ? 6 : 4.6;
    const colors = ["#1d4ed8", "#15803d", "#b91c1c"];
    pts.forEach(([px, py], i) => {
      const x = cx + px * w * 0.62;
      const y = cy + py * h * 0.62;
      const color = n === 1 ? "#b91c1c" : colors[(i + n) % 3];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    });
    if (n === 1) {
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (face.suit === "bamboo") {
    const n = face.value;
    if (n === 1) {
      // bird
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, 9, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b91c1c";
      ctx.beginPath();
      ctx.arc(cx + 3, cy - 10, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(cx + 8, cy - 11);
      ctx.lineTo(cx + 15, cy - 8);
      ctx.lineTo(cx + 8, cy - 6);
      ctx.fill();
      ctx.strokeStyle = "#15803d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy + 10);
      ctx.quadraticCurveTo(cx - 16, cy + 20, cx - 12, cy + 22);
      ctx.moveTo(cx - 2, cy + 14);
      ctx.lineTo(cx - 4, cy + 24);
      ctx.stroke();
      ctx.fillStyle = "#1d4ed8";
      ctx.beginPath();
      ctx.ellipse(cx - 3, cy + 4, 4, 8, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const cols = n <= 3 ? n : n === 4 ? 2 : 3;
      const rows = Math.ceil(n / cols);
      const positions: [number, number][] = [];
      if (n === 3) positions.push([0, -1], [-1, 1], [1, 1]);
      else if (n === 5) positions.push([-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]);
      else if (n === 7) positions.push([0, -1.3], [-1, -0.3], [0, -0.3], [1, -0.3], [-1, 0.9], [0, 0.9], [1, 0.9]);
      else if (n === 8) {
        for (let i = 0; i < 4; i++) positions.push([-1, -1.2 + i * 0.8], [1, -1.2 + i * 0.8]);
      } else {
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) positions.push([c - (cols - 1) / 2, r - (rows - 1) / 2]);
      }
      const sx = w * 0.27;
      const sy = n >= 7 ? h * 0.2 : h * 0.24;
      positions.slice(0, n).forEach(([px, py], i) => {
        const x = cx + px * sx;
        const y = cy + py * sy;
        const len = n <= 3 ? 18 : n <= 6 ? 13 : 10;
        ctx.fillStyle = i === 0 && (n === 5 || n === 7) ? "#b91c1c" : n % 2 === 0 && i % 2 ? "#1d4ed8" : "#15803d";
        if (n === 5 && i === 2) ctx.fillStyle = "#b91c1c";
        roundRect(ctx, x - 2.6, y - len / 2, 5.2, len, 2.5);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fillRect(x - 2.6, y - 0.8, 5.2, 1.6);
      });
    }
  } else if (face.suit === "chars") {
    ctx.fillStyle = "#1e3a8a";
    ctx.font = `700 ${Math.round(h * 0.3)}px ${SERIF}`;
    ctx.fillText(CHAR_NUMERALS[face.value - 1], cx, cy - h * 0.17);
    ctx.fillStyle = "#b91c1c";
    ctx.font = `700 ${Math.round(h * 0.32)}px ${SERIF}`;
    ctx.fillText("萬", cx, cy + h * 0.19);
  } else if (face.suit === "wind") {
    ctx.fillStyle = "#1f2937";
    ctx.font = `700 ${Math.round(h * 0.46)}px ${SERIF}`;
    ctx.fillText(WIND_CHARS[face.value - 1], cx, cy + 1);
    ctx.fillStyle = "#6b7280";
    ctx.font = `700 9px ${SERIF}`;
    ctx.fillText(face.label, w - 8, 9);
  } else if (face.suit === "dragon") {
    if (face.value === 3) {
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 2;
      roundRect(ctx, 9, 9, w - 18, h - 18, 3);
      ctx.stroke();
      ctx.strokeStyle = "rgba(29,78,216,0.45)";
      ctx.lineWidth = 1;
      roundRect(ctx, 13, 13, w - 26, h - 26, 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = face.value === 1 ? "#b91c1c" : "#15803d";
      ctx.font = `700 ${Math.round(h * 0.5)}px ${SERIF}`;
      ctx.fillText(face.label, cx, cy + 2);
    }
  } else if (face.suit === "flower") {
    const colors = ["#db2777", "#9333ea", "#d97706", "#16a34a"];
    const color = colors[face.value - 1];
    ctx.strokeStyle = "#15803d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 18);
    ctx.quadraticCurveTo(cx - 3, cy + 4, cx, cy - 4);
    ctx.stroke();
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.ellipse(cx + 7, cy + 10, 6, 3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 6, cy - 8 + Math.sin(a) * 6, 5, 3.4, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(cx, cy - 8, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9d174d";
    ctx.font = `700 8px ${SERIF}`;
    ctx.fillText(String(face.value), 8, 9);
    ctx.fillStyle = color;
    ctx.font = `600 8px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(face.label, cx, h - 7);
  } else if (face.suit === "season") {
    const colors = ["#16a34a", "#dc2626", "#d97706", "#2563eb"];
    const color = colors[face.value - 1];
    ctx.fillStyle = color;
    if (face.value === 1) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 7, cy - 4 + Math.sin(a) * 7, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (face.value === 2) {
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 12, cy - 4 + Math.sin(a) * 12);
        ctx.lineTo(cx + Math.cos(a) * 16, cy - 4 + Math.sin(a) * 16);
        ctx.stroke();
      }
    } else if (face.value === 3) {
      ctx.beginPath();
      ctx.ellipse(cx, cy - 3, 7, 13, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7c2d12";
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy + 7);
      ctx.lineTo(cx + 8, cy - 13);
      ctx.stroke();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(a) * 13, cy - 4 - Math.sin(a) * 13);
        ctx.lineTo(cx + Math.cos(a) * 13, cy - 4 + Math.sin(a) * 13);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#1e3a8a";
    ctx.font = `700 8px ${SERIF}`;
    ctx.fillText(String(face.value), 8, 9);
    ctx.fillStyle = color;
    ctx.font = `600 8px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(face.label, cx, h - 7);
  }
  ctx.restore();
}

function drawTile(ctx: CanvasRenderingContext2D, t: Tile, s: State, free: boolean, time: number): void {
  const alpha = t.removed ? t.removeAnim : 1;
  if (alpha <= 0) return;
  const shakeX = t.shake > 0 ? Math.sin(t.shake * 60) * 3 * t.shake : 0;
  const dealDelay = (t.pos.z * 0.12 + (t.pos.x + t.pos.y) * 0.004);
  const appear = clamp((s.deal - dealDelay) * 3, 0, 1);
  if (appear <= 0) return;
  const selected = s.selected === t.id;
  const scale = t.removed ? 0.6 + t.removeAnim * 0.4 : 1;
  const lift = selected ? -4 : 0;
  const x = t.x + shakeX;
  const y = t.y + lift - (1 - appear) * 20;
  const depth = 5;

  ctx.save();
  ctx.globalAlpha = alpha * appear;
  ctx.translate(x + TILE_W / 2, y + TILE_H / 2);
  ctx.scale(scale, scale);
  ctx.translate(-TILE_W / 2, -TILE_H / 2);

  // side thickness
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, depth + 2, depth + 3, TILE_W, TILE_H, 5);
  ctx.fill();
  const side = ctx.createLinearGradient(0, 0, TILE_W, TILE_H);
  side.addColorStop(0, "#3f7d57");
  side.addColorStop(1, "#1f4d33");
  ctx.fillStyle = side;
  roundRect(ctx, depth * 0.6, depth * 0.6, TILE_W, TILE_H, 5);
  ctx.fill();

  const face = ctx.createLinearGradient(0, 0, 0, TILE_H);
  if (selected) {
    face.addColorStop(0, "#fff4cf");
    face.addColorStop(1, "#f1d48e");
  } else if (!free) {
    face.addColorStop(0, "#e4dccb");
    face.addColorStop(1, "#cfc4ad");
  } else {
    face.addColorStop(0, "#fffdf6");
    face.addColorStop(1, "#efe5cf");
  }
  ctx.fillStyle = face;
  roundRect(ctx, 0, 0, TILE_W, TILE_H, 5);
  ctx.fill();
  ctx.strokeStyle = selected ? "#b9852a" : "rgba(120,100,70,0.55)";
  ctx.lineWidth = selected ? 2 : 1;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillRect(3, 3, TILE_W - 6, 2);

  drawFace(ctx, t.face, TILE_W, TILE_H);

  if (!free && !t.removed) {
    ctx.fillStyle = "rgba(30,24,18,0.12)";
    roundRect(ctx, 0, 0, TILE_W, TILE_H, 5);
    ctx.fill();
  }
  if (selected) {
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 3;
    roundRect(ctx, -1.5, -1.5, TILE_W + 3, TILE_H + 3, 6);
    ctx.stroke();
  }
  if (t.hint > 0) {
    ctx.strokeStyle = `rgba(56,189,248,${0.55 + Math.sin(time * 8) * 0.35})`;
    ctx.lineWidth = 3.5;
    roundRect(ctx, -2, -2, TILE_W + 4, TILE_H + 4, 7);
    ctx.stroke();
  }
  const hover = !t.removed && inside(s.px, s.py, { x: t.x, y: t.y, w: TILE_W, h: TILE_H });
  if (hover && free && !selected && s.status === "playing") {
    ctx.strokeStyle = "rgba(240,201,117,0.85)";
    ctx.lineWidth = 2;
    roundRect(ctx, 0, 0, TILE_W, TILE_H, 5);
    ctx.stroke();
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#4ade80");
  drawTitle(ctx, "Mahjong Solitaire", `${s.layoutName} layout • match free tiles`);

  // felt table
  const felt = ctx.createRadialGradient(430, 330, 40, 430, 330, 420);
  felt.addColorStop(0, "rgba(22, 78, 52, 0.55)");
  felt.addColorStop(1, "rgba(10, 36, 26, 0.15)");
  ctx.fillStyle = felt;
  roundRect(ctx, 30, 92, 750, 500, 22);
  ctx.fill();
  ctx.strokeStyle = "rgba(217,171,78,0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const freeSet = new Set(freeTiles(s.tiles).map((t) => t.id));
  const ordered = [...s.tiles]
    .filter((t) => !t.removed || t.removeAnim > 0)
    .sort((a, b) => a.pos.z - b.pos.z || a.pos.y - b.pos.y || a.pos.x - b.pos.x || Number(a.removed) - Number(b.removed));
  for (const t of ordered) drawTile(ctx, t, s, freeSet.has(t.id), time);

  paintParticles(ctx, s.particles);

  panel(ctx, { x: 786, y: 92, w: 198, h: 500 }, 16);
  text(ctx, "TILES LEFT", 800, 118, 11, GOLD_LIGHT, "left", 800);
  text(ctx, String(remaining(s)), 800, 150, 34, CREAM, "left", 600, SERIF);
  text(ctx, `of ${LAYOUT.length}`, 970, 156, 13, MUTED, "right", 600);

  const stats: [string, string][] = [
    ["Free tiles", String(freeSet.size)],
    ["Moves", String(s.moves)],
    ["Time", formatTime(s.time)],
    ["Pairs open", String(findPairs(s).length)],
  ];
  stats.forEach(([label, value], i) => {
    const y = 196 + i * 28;
    text(ctx, label, 800, y, 13, MUTED, "left", 600);
    text(ctx, value, 970, y, 14, CREAM, "right", 700);
  });

  drawButtons(ctx, buttons(s), s.px, s.py);
  text(ctx, "Flowers match any flower.", 800, 552, 11, "rgba(245,240,230,0.6)", "left", 500);
  text(ctx, "Seasons match any season.", 800, 568, 11, "rgba(245,240,230,0.6)", "left", 500);

  if (s.stuck && s.status === "playing") {
    ctx.fillStyle = "rgba(12,13,19,0.9)";
    roundRect(ctx, 250, 30, 320, 44, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(248,113,113,0.6)";
    ctx.stroke();
    text(ctx, "No moves left — press Shuffle", 410, 52, 15, "#fecaca", "center", 700);
  }

  if (s.status === "won" && s.endTimer > 0.5) {
    drawBanner(ctx, "All tiles cleared", `${s.moves} pairs • ${formatTime(s.time)} • ${s.shuffles} shuffles`, 150, 440);
  }
  drawToast(ctx, s.notice, s.noticeTimer, 405, H - 20);
  void GOLD;
}

export const mahjongSolitaire: VideoDefinition<State> = {
  slug: "mahjong-solitaire",
  width: W,
  height: H,
  hint: "Match pairs of identical free tiles. A tile is free when nothing covers it and its left or right side is open. Flowers match any flower, and seasons match any season. Clear the board to win.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "Hint", key: "h" },
    { label: "Shuffle", key: "s" },
    { label: "Undo", key: "u" },
    { label: "New board", key: "n" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "All tiles cleared" : "Mahjong Solitaire",
      stats: [
        { label: "Tiles", value: String(remaining(s)) },
        { label: "Moves", value: String(s.moves) },
        { label: "Time", value: formatTime(s.time) },
        { label: "Free", value: String(freeTiles(s.tiles).length) },
      ],
      message: s.status === "won" ? "Board cleared" : s.stuck ? "No moves — shuffle" : `${remaining(s)} tiles remain`,
      summary: `Mahjong Solitaire • ${s.status === "won" ? "board cleared" : `${remaining(s)} tiles left`} • ${s.moves} pairs • ${formatTime(s.time)} • ${s.score.toLocaleString()} pts`,
    };
  },
};
