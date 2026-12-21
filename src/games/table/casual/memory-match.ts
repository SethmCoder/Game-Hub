import {
  burst,
  circle,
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
  type Rect,
} from "./shared";

interface SizeOption {
  label: string;
  cols: number;
  rows: number;
}

const SIZES: SizeOption[] = [
  { label: "4×3", cols: 4, rows: 3 },
  { label: "4×4", cols: 4, rows: 4 },
  { label: "6×4", cols: 6, rows: 4 },
  { label: "6×5", cols: 6, rows: 5 },
];

interface SymbolDef {
  name: string;
  color: string;
  glow: string;
}

const SYMBOLS: SymbolDef[] = [
  { name: "star", color: "#facc15", glow: "#fde68a" },
  { name: "heart", color: "#fb7185", glow: "#fda4af" },
  { name: "moon", color: "#c4b5fd", glow: "#ddd6fe" },
  { name: "sun", color: "#fb923c", glow: "#fdba74" },
  { name: "leaf", color: "#4ade80", glow: "#86efac" },
  { name: "drop", color: "#38bdf8", glow: "#7dd3fc" },
  { name: "gem", color: "#22d3ee", glow: "#a5f3fc" },
  { name: "flower", color: "#f472b6", glow: "#f9a8d4" },
  { name: "crown", color: "#f0c975", glow: "#fde9b0" },
  { name: "bolt", color: "#fef08a", glow: "#fef9c3" },
  { name: "clover", color: "#34d399", glow: "#6ee7b7" },
  { name: "note", color: "#a78bfa", glow: "#c4b5fd" },
  { name: "anchor", color: "#93c5fd", glow: "#bfdbfe" },
  { name: "key", color: "#fbbf24", glow: "#fde68a" },
  { name: "cherry", color: "#f43f5e", glow: "#fda4af" },
];

interface Card {
  symbol: number;
  flip: number;
  faceUp: boolean;
  matched: boolean;
  matchAnim: number;
  deal: number;
  wobble: number;
}

interface State {
  status: VideoStatus;
  size: number;
  cards: Card[];
  cols: number;
  rows: number;
  first: number;
  second: number;
  mismatchTimer: number;
  lockTimer: number;
  moves: number;
  time: number;
  matches: number;
  combo: number;
  bestCombo: number;
  score: number;
  cursor: number;
  cursorVisible: boolean;
  endTimer: number;
  peek: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
}

function deal(s: State, size: number): void {
  s.size = clamp(size, 0, SIZES.length - 1);
  const opt = SIZES[s.size];
  s.cols = opt.cols;
  s.rows = opt.rows;
  const pairs = (opt.cols * opt.rows) / 2;
  const symbols = shuffle(SYMBOLS.map((_, i) => i)).slice(0, pairs);
  const deck = shuffle([...symbols, ...symbols]);
  s.cards = deck.map((symbol, i) => ({
    symbol,
    flip: 0,
    faceUp: false,
    matched: false,
    matchAnim: 0,
    deal: -i * 0.035,
    wobble: 0,
  }));
  s.first = -1;
  s.second = -1;
  s.mismatchTimer = 0;
  s.lockTimer = 0;
  s.moves = 0;
  s.time = 0;
  s.matches = 0;
  s.combo = 0;
  s.bestCombo = 0;
  s.cursor = 0;
  s.endTimer = 0;
  s.peek = 0;
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    size: 1,
    cards: [],
    cols: 4,
    rows: 4,
    first: -1,
    second: -1,
    mismatchTimer: 0,
    lockTimer: 0,
    moves: 0,
    time: 0,
    matches: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    cursor: 0,
    cursorVisible: false,
    endTimer: 0,
    peek: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
  };
  deal(s, 1);
  return s;
}

interface BoardLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  gap: number;
}

function boardLayout(s: State): BoardLayout {
  const areaX = 36;
  const areaY = 104;
  const areaW = 660;
  const areaH = 490;
  const gap = 12;
  const w = Math.min(118, (areaW - gap * (s.cols - 1)) / s.cols);
  const h = Math.min(w * 1.3, (areaH - gap * (s.rows - 1)) / s.rows);
  const cw = Math.min(w, h / 1.25);
  const totalW = cw * s.cols + gap * (s.cols - 1);
  const totalH = h * s.rows + gap * (s.rows - 1);
  return {
    x: areaX + (areaW - totalW) / 2,
    y: areaY + (areaH - totalH) / 2,
    w: cw,
    h,
    gap,
  };
}

function cardRect(s: State, i: number): Rect {
  const L = boardLayout(s);
  const col = i % s.cols;
  const row = Math.floor(i / s.cols);
  return { x: L.x + col * (L.w + L.gap), y: L.y + row * (L.h + L.gap), w: L.w, h: L.h };
}

function flipCard(s: State, i: number): void {
  if (s.status !== "playing") return;
  const card = s.cards[i];
  if (!card || card.matched || card.faceUp) return;
  if (s.second >= 0 || s.mismatchTimer > 0 || s.lockTimer > 0) return;
  card.faceUp = true;
  if (s.first < 0) {
    s.first = i;
    return;
  }
  s.second = i;
  s.moves++;
  const a = s.cards[s.first];
  if (a.symbol === card.symbol) {
    a.matched = true;
    card.matched = true;
    a.matchAnim = 1;
    card.matchAnim = 1;
    s.matches++;
    s.combo++;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    const points = 100 + (s.combo - 1) * 50;
    s.score += points;
    const ra = cardRect(s, s.first);
    const rb = cardRect(s, i);
    const color = SYMBOLS[card.symbol].color;
    burst(s.particles, ra.x + ra.w / 2, ra.y + ra.h / 2, color, 16, 160);
    burst(s.particles, rb.x + rb.w / 2, rb.y + rb.h / 2, color, 16, 160);
    if (s.combo >= 2) say(s, `${s.combo} matches in a row! +${points}`, 1.3);
    s.first = -1;
    s.second = -1;
    s.lockTimer = 0.25;
    if (s.cards.every((c) => c.matched)) {
      s.status = "won";
      s.endTimer = 0;
      const pairs = s.cards.length / 2;
      const efficiency = Math.max(0, (pairs * 3 - s.moves) * 25);
      const speed = Math.max(0, Math.round(pairs * 120 - s.time * 4));
      s.score += efficiency + speed + 300;
      for (let k = 0; k < s.cards.length; k += 2) {
        const r = cardRect(s, k);
        burst(s.particles, r.x + r.w / 2, r.y + r.h / 2, GOLD_LIGHT, 10, 200);
      }
    }
  } else {
    s.combo = 0;
    s.mismatchTimer = 0.95;
    a.wobble = 0.5;
    card.wobble = 0.5;
  }
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  SIZES.forEach((opt, i) => {
    list.push({
      id: `size-${i}`,
      label: opt.label,
      sub: `${(opt.cols * opt.rows) / 2} pairs`,
      x: 744 + (i % 2) * 116,
      y: 150 + Math.floor(i / 2) * 62,
      w: 108,
      h: 54,
      active: i === s.size,
    });
  });
  list.push(
    { id: "new", label: "New deal", sub: "N", x: 744, y: 290, w: 224, h: 46 },
    { id: "peek", label: "Peek", sub: "H • −150", x: 744, y: 346, w: 224, h: 46, disabled: s.status !== "playing" || s.peek > 0 }
  );
  return list;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.lockTimer = Math.max(0, s.lockTimer - dt);
  s.peek = Math.max(0, s.peek - dt);

  for (const c of s.cards) {
    c.deal = Math.min(1, c.deal + dt * 3);
    const target = c.faceUp || c.matched || s.peek > 0 ? 1 : 0;
    const speed = dt * 5.5;
    if (c.flip < target) c.flip = Math.min(target, c.flip + speed);
    else if (c.flip > target) c.flip = Math.max(target, c.flip - speed);
    c.matchAnim = Math.max(0, c.matchAnim - dt * 1.5);
    c.wobble = Math.max(0, c.wobble - dt);
  }

  if (s.mismatchTimer > 0) {
    s.mismatchTimer -= dt;
    if (s.mismatchTimer <= 0) {
      s.mismatchTimer = 0;
      if (s.first >= 0) s.cards[s.first].faceUp = false;
      if (s.second >= 0) s.cards[s.second].faceUp = false;
      s.first = -1;
      s.second = -1;
    }
  }

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id?.startsWith("size-")) deal(s, Number(id.slice(5)));
      else if (id === "new") deal(s, s.size);
    }
    if (input.pressed("n")) deal(s, s.size);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id) {
      if (id.startsWith("size-")) deal(s, Number(id.slice(5)));
      else if (id === "new") deal(s, s.size);
      else if (id === "peek") {
        s.peek = 1.2;
        s.score = Math.max(0, s.score - 150);
        say(s, "A quick look at every card", 1.2);
      }
      return;
    }
    for (let i = 0; i < s.cards.length; i++) {
      if (inside(input.pointer.x, input.pointer.y, cardRect(s, i))) {
        s.cursor = i;
        flipCard(s, i);
        return;
      }
    }
  }

  let moved = false;
  const col = s.cursor % s.cols;
  if (input.pressed("left") && col > 0) {
    s.cursor--;
    moved = true;
  }
  if (input.pressed("right") && col < s.cols - 1) {
    s.cursor++;
    moved = true;
  }
  if (input.pressed("up") && s.cursor - s.cols >= 0) {
    s.cursor -= s.cols;
    moved = true;
  }
  if (input.pressed("down") && s.cursor + s.cols < s.cards.length) {
    s.cursor += s.cols;
    moved = true;
  }
  if (moved) s.cursorVisible = true;
  if (input.pressed("space") || input.pressed("enter")) {
    s.cursorVisible = true;
    flipCard(s, s.cursor);
  }
  if (input.pressed("n")) deal(s, s.size);
  if (input.pressed("h") && s.peek <= 0) {
    s.peek = 1.2;
    s.score = Math.max(0, s.score - 150);
  }
  for (let i = 1; i <= SIZES.length; i++) if (input.pressed(String(i))) deal(s, i - 1);
}

function drawSymbol(ctx: CanvasRenderingContext2D, index: number, size: number, time: number): void {
  const def = SYMBOLS[index];
  const r = size / 2;
  ctx.save();
  ctx.shadowColor = def.glow;
  ctx.shadowBlur = size * 0.25;
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.color;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r * 1.1);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.25, def.glow);
  grad.addColorStop(1, def.color);
  ctx.fillStyle = grad;

  switch (def.name) {
    case "star": {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r : r * 0.45;
        ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "heart": {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.85);
      ctx.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.55, -r * 1.15, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.55, -r * 1.15, r * 1.3, -r * 0.1, 0, r * 0.85);
      ctx.fill();
      break;
    }
    case "moon": {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.9, Math.PI * 0.35, Math.PI * 1.65);
      ctx.arc(r * 0.4, 0, r * 0.72, Math.PI * 1.55, Math.PI * 0.45, true);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "sun": {
      ctx.lineWidth = r * 0.14;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + time * 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      circle(ctx, 0, 0, r * 0.55);
      ctx.fill();
      break;
    }
    case "leaf": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.8);
      ctx.quadraticCurveTo(-r * 0.9, -r * 0.7, r * 0.85, -r * 0.85);
      ctx.quadraticCurveTo(r * 0.7, r * 0.9, -r * 0.8, r * 0.8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(6,78,59,0.6)";
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.8);
      ctx.lineTo(r * 0.6, -r * 0.6);
      ctx.stroke();
      break;
    }
    case "drop": {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 0.3, -r * 0.4, r * 0.8, 0, r * 0.75, r * 0.35);
      ctx.arc(0, r * 0.3, r * 0.75, 0.07, Math.PI - 0.07);
      ctx.bezierCurveTo(-r * 0.8, 0, -r * 0.3, -r * 0.4, 0, -r);
      ctx.fill();
      break;
    }
    case "gem": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.7);
      ctx.lineTo(r * 0.55, -r * 0.7);
      ctx.lineTo(r, -r * 0.15);
      ctx.lineTo(0, r * 0.9);
      ctx.lineTo(-r, -r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = r * 0.05;
      ctx.beginPath();
      ctx.moveTo(-r, -r * 0.15);
      ctx.lineTo(r, -r * 0.15);
      ctx.moveTo(-r * 0.55, -r * 0.7);
      ctx.lineTo(-r * 0.3, -r * 0.15);
      ctx.lineTo(0, r * 0.9);
      ctx.moveTo(r * 0.55, -r * 0.7);
      ctx.lineTo(r * 0.3, -r * 0.15);
      ctx.lineTo(0, r * 0.9);
      ctx.stroke();
      break;
    }
    case "flower": {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.42, r * 0.28, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fde047";
      circle(ctx, 0, 0, r * 0.28);
      ctx.fill();
      break;
    }
    case "crown": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, r * 0.55);
      ctx.lineTo(-r * 0.95, -r * 0.55);
      ctx.lineTo(-r * 0.45, -r * 0.05);
      ctx.lineTo(0, -r * 0.8);
      ctx.lineTo(r * 0.45, -r * 0.05);
      ctx.lineTo(r * 0.95, -r * 0.55);
      ctx.lineTo(r * 0.9, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-r * 0.9, r * 0.65, r * 1.8, r * 0.22);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e11d48";
      circle(ctx, 0, r * 0.2, r * 0.13);
      ctx.fill();
      break;
    }
    case "bolt": {
      ctx.beginPath();
      ctx.moveTo(r * 0.2, -r);
      ctx.lineTo(-r * 0.6, r * 0.15);
      ctx.lineTo(-r * 0.05, r * 0.15);
      ctx.lineTo(-r * 0.25, r);
      ctx.lineTo(r * 0.6, -r * 0.2);
      ctx.lineTo(r * 0.05, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "clover": {
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
        const cx = Math.cos(a) * r * 0.38;
        const cy = Math.sin(a) * r * 0.38 - r * 0.05;
        ctx.beginPath();
        ctx.arc(cx - Math.cos(a + Math.PI / 2) * r * 0.2, cy - Math.sin(a + Math.PI / 2) * r * 0.2, r * 0.3, 0, Math.PI * 2);
        ctx.arc(cx + Math.cos(a + Math.PI / 2) * r * 0.2, cy + Math.sin(a + Math.PI / 2) * r * 0.2, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = def.color;
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.1);
      ctx.quadraticCurveTo(r * 0.1, r * 0.6, r * 0.35, r * 0.95);
      ctx.stroke();
      break;
    }
    case "note": {
      ctx.beginPath();
      ctx.ellipse(-r * 0.4, r * 0.55, r * 0.36, r * 0.27, -0.3, 0, Math.PI * 2);
      ctx.ellipse(r * 0.45, r * 0.35, r * 0.36, r * 0.27, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-r * 0.12, -r * 0.9, r * 0.13, r * 1.45);
      ctx.fillRect(r * 0.72, -r * 0.7, r * 0.13, r * 1.05);
      ctx.beginPath();
      ctx.moveTo(-r * 0.12, -r * 0.9);
      ctx.lineTo(r * 0.85, -r * 0.7);
      ctx.lineTo(r * 0.85, -r * 0.4);
      ctx.lineTo(-r * 0.12, -r * 0.6);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "anchor": {
      ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(0, r * 0.85);
      ctx.moveTo(-r * 0.45, -r * 0.25);
      ctx.lineTo(r * 0.45, -r * 0.25);
      ctx.moveTo(-r * 0.85, r * 0.25);
      ctx.quadraticCurveTo(-r * 0.7, r * 0.85, 0, r * 0.88);
      ctx.quadraticCurveTo(r * 0.7, r * 0.85, r * 0.85, r * 0.25);
      ctx.stroke();
      circle(ctx, 0, -r * 0.72, r * 0.2);
      ctx.stroke();
      break;
    }
    case "key": {
      ctx.lineWidth = r * 0.17;
      circle(ctx, -r * 0.45, -r * 0.3, r * 0.36);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, -r * 0.05);
      ctx.lineTo(r * 0.85, r * 0.8);
      ctx.moveTo(r * 0.45, r * 0.47);
      ctx.lineTo(r * 0.7, r * 0.2);
      ctx.moveTo(r * 0.65, r * 0.63);
      ctx.lineTo(r * 0.9, r * 0.38);
      ctx.stroke();
      break;
    }
    case "cherry": {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#65a30d";
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, r * 0.35);
      ctx.quadraticCurveTo(-r * 0.2, -r * 0.7, r * 0.25, -r * 0.85);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.2, r * 0.45, r * 0.35);
      ctx.stroke();
      ctx.fillStyle = "#65a30d";
      ctx.beginPath();
      ctx.ellipse(r * 0.5, -r * 0.75, r * 0.32, r * 0.14, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = def.glow;
      ctx.shadowBlur = size * 0.2;
      ctx.fillStyle = grad;
      circle(ctx, -r * 0.42, r * 0.5, r * 0.4);
      ctx.fill();
      circle(ctx, r * 0.45, r * 0.5, r * 0.4);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

function drawCardBack(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, "#3b2a4d");
  g.addColorStop(0.5, "#251b33");
  g.addColorStop(1, "#171124");
  ctx.fillStyle = g;
  roundRect(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(217,171,78,0.65)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(217,171,78,0.3)";
  ctx.lineWidth = 1;
  roundRect(ctx, -w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 8);
  ctx.stroke();

  ctx.save();
  roundRect(ctx, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 8);
  ctx.clip();
  ctx.strokeStyle = "rgba(217,171,78,0.08)";
  for (let d = -h; d < w + h; d += 12) {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + d, -h / 2);
    ctx.lineTo(-w / 2 + d - h, h / 2);
    ctx.moveTo(-w / 2 + d, -h / 2);
    ctx.lineTo(-w / 2 + d + h, h / 2);
    ctx.stroke();
  }
  ctx.restore();

  const m = Math.min(w, h) * 0.2;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -m * 1.4);
  ctx.lineTo(m, 0);
  ctx.lineTo(0, m * 1.4);
  ctx.lineTo(-m, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = GOLD_LIGHT;
  circle(ctx, 0, 0, m * 0.28);
  ctx.fill();
}

function drawCardFace(ctx: CanvasRenderingContext2D, card: Card, w: number, h: number, time: number): void {
  const def = SYMBOLS[card.symbol];
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  if (card.matched) {
    g.addColorStop(0, "#2d2a22");
    g.addColorStop(1, "#1b1914");
  } else {
    g.addColorStop(0, "#fbf6ea");
    g.addColorStop(1, "#e9dcc0");
  }
  ctx.fillStyle = g;
  roundRect(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = card.matched ? hex(def.color, 0.55) : "rgba(138,95,22,0.7)";
  ctx.lineWidth = card.matched ? 2 : 1.5;
  ctx.stroke();
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, Math.min(w, h) * 0.55);
  glow.addColorStop(0, hex(def.color, card.matched ? 0.18 : 0.22));
  glow.addColorStop(1, hex(def.color, 0));
  ctx.fillStyle = glow;
  roundRect(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fill();
  ctx.globalAlpha = card.matched ? 0.72 : 1;
  drawSymbol(ctx, card.symbol, Math.min(w, h) * 0.56, time);
  ctx.globalAlpha = 1;
  // corner marks
  text(ctx, def.name[0].toUpperCase(), -w / 2 + 10, -h / 2 + 13, 12, card.matched ? hex(def.color, 0.7) : hex(def.color, 0.9), "left", 800, SERIF);
}

function hex(color: string, alpha: number): string {
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#a78bfa");
  drawTitle(ctx, "Memory Match", `${SIZES[s.size].label} • ${(s.cols * s.rows) / 2} pairs`);

  s.cards.forEach((card, i) => {
    const r = cardRect(s, i);
    const appear = clamp(card.deal, 0, 1);
    if (appear <= 0) return;
    const cx = r.x + r.w / 2 + (card.wobble > 0 ? Math.sin(card.wobble * 40) * 4 * card.wobble : 0);
    const lift = card.matchAnim > 0 ? Math.sin(card.matchAnim * Math.PI) * 8 : 0;
    const cy = r.y + r.h / 2 - lift;
    const hover = inside(s.px, s.py, r) && !card.faceUp && !card.matched && s.status === "playing";
    const scaleX = Math.abs(Math.cos(card.flip * Math.PI));
    const showFace = card.flip > 0.5;
    ctx.save();
    ctx.globalAlpha = appear;
    ctx.translate(cx, cy + (1 - appear) * 30 + (hover ? -3 : 0));
    const pop = 1 + (card.matchAnim > 0 ? Math.sin(card.matchAnim * Math.PI) * 0.08 : 0);
    ctx.scale(Math.max(0.02, scaleX) * pop * (0.8 + appear * 0.2), pop * (0.8 + appear * 0.2));
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "rgba(0,0,0,0.01)";
    roundRect(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 12);
    ctx.fill();
    ctx.shadowColor = "transparent";
    if (showFace) drawCardFace(ctx, card, r.w, r.h, time);
    else drawCardBack(ctx, r.w, r.h);
    if (hover && !showFace) {
      ctx.strokeStyle = GOLD_LIGHT;
      ctx.lineWidth = 2;
      roundRect(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 12);
      ctx.stroke();
    }
    if (s.cursorVisible && s.cursor === i && s.status === "playing") {
      ctx.strokeStyle = `rgba(125,211,252,${0.65 + Math.sin(time * 6) * 0.3})`;
      ctx.lineWidth = 3;
      roundRect(ctx, -r.w / 2 - 3, -r.h / 2 - 3, r.w + 6, r.h + 6, 14);
      ctx.stroke();
    }
    if (card.matchAnim > 0) {
      ctx.strokeStyle = `rgba(240,201,117,${card.matchAnim})`;
      ctx.lineWidth = 4;
      roundRect(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 12);
      ctx.stroke();
    }
    ctx.restore();
  });

  paintParticles(ctx, s.particles);

  panel(ctx, { x: 726, y: 96, w: 260, h: 500 }, 16);
  text(ctx, "BOARD SIZE", 744, 126, 11, GOLD_LIGHT, "left", 800);
  drawButtons(ctx, buttons(s), s.px, s.py);

  const pairs = s.cards.length / 2;
  const stats: [string, string][] = [
    ["Pairs found", `${s.matches} / ${pairs}`],
    ["Moves", String(s.moves)],
    ["Time", formatTime(s.time)],
    ["Best streak", String(s.bestCombo)],
  ];
  stats.forEach(([label, value], i) => {
    const y = 424 + i * 38;
    text(ctx, label, 744, y, 13, MUTED, "left", 600);
    text(ctx, value, 968, y, 17, CREAM, "right", 700, SERIF);
  });

  // progress bar
  const pw = 224;
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  roundRect(ctx, 744, 404 - 14, pw, 6, 3);
  ctx.fill();
  ctx.fillStyle = GOLD;
  roundRect(ctx, 744, 404 - 14, pw * (pairs ? s.matches / pairs : 0), 6, 3);
  ctx.fill();

  if (s.status === "won" && s.endTimer > 0.5) {
    drawBanner(ctx, "All pairs matched", `${s.moves} moves • ${formatTime(s.time)}`, 14, 420);
  }
  drawToast(ctx, s.notice, s.noticeTimer, 366, H - 22);
}

export const memoryMatch: VideoDefinition<State> = {
  slug: "memory-match",
  width: W,
  height: H,
  hint: "Flip two cards at a time and find matching symbols. Matches stay face up. Clear the board in as few moves as possible. Choose a board size on the right.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "Flip", key: "space" },
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
    { label: "New deal", key: "n" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const pairs = s.cards.length / 2;
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "All pairs matched" : "Memory Match",
      stats: [
        { label: "Moves", value: String(s.moves) },
        { label: "Time", value: formatTime(s.time) },
        { label: "Pairs", value: `${s.matches}/${pairs}` },
        { label: "Board", value: SIZES[s.size].label },
      ],
      message: s.status === "won" ? `Cleared in ${s.moves} moves` : `${pairs - s.matches} pairs left`,
      summary: `Memory Match • ${SIZES[s.size].label} • ${s.status === "won" ? "cleared" : `${s.matches}/${pairs} pairs`} • ${s.moves} moves • ${formatTime(s.time)} • ${s.score.toLocaleString()} pts`,
    };
  },
};
