import {
  circle,
  roundRect,
  type Particle,
  type VideoStatus,
} from "../../video/runtime";

export const START_BANKROLL = 1000;
export const CHIP_VALUES = [1, 5, 10, 25, 50, 100] as const;

export const GOLD = "#e8c56a";
export const GOLD_DARK = "#9a7428";
export const FELT = "#0d5a36";
export const CREAM = "#f7f0dc";
export const INK = "#1b1408";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UiButton extends Rect {
  id: string;
  label: string;
  sub?: string;
  enabled?: boolean;
  active?: boolean;
  tone?: "gold" | "green" | "red" | "dark" | "blue";
}

export function inside(r: Rect, x: number, y: number, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function formatChips(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toLocaleString("en-US") : rounded.toFixed(2);
}

export function sessionOutcome(chips: number, start = START_BANKROLL): "won" | "over" {
  return chips > start ? "won" : "over";
}

export function endedStatus(status: VideoStatus): boolean {
  return status === "over" || status === "won";
}

export function chipColor(value: number): { fill: string; edge: string; text: string } {
  if (value >= 100) return { fill: "#1d1d22", edge: "#e8c56a", text: "#f7e7b0" };
  if (value >= 50) return { fill: "#e07a1f", edge: "#ffe0b0", text: "#fff8ee" };
  if (value >= 25) return { fill: "#1f8a4c", edge: "#d8f5e2", text: "#ffffff" };
  if (value >= 10) return { fill: "#1f5fbf", edge: "#d6e6ff", text: "#ffffff" };
  if (value >= 5) return { fill: "#c62828", edge: "#ffd6d6", text: "#ffffff" };
  return { fill: "#f4f1ea", edge: "#8a7a55", text: "#2a2112" };
}

export function drawFelt(ctx: CanvasRenderingContext2D, w: number, h: number, time = 0): void {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, "#147a48");
  bg.addColorStop(0.55, "#0c5c36");
  bg.addColorStop(1, "#06351f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = 0.045;
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 180; i++) {
    const x = (i * 97.13) % w;
    const y = (i * 53.71 + (i % 7) * 11) % h;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(232, 197, 106, 0.85)";
  ctx.lineWidth = 5;
  roundRect(ctx, 8, 8, w - 16, h - 16, 18);
  ctx.stroke();
  ctx.strokeStyle = "rgba(90, 62, 16, 0.9)";
  ctx.lineWidth = 2;
  roundRect(ctx, 15, 15, w - 30, h - 30, 14);
  ctx.stroke();

  const shimmer = 0.08 + Math.sin(time * 1.4) * 0.025;
  ctx.save();
  ctx.globalAlpha = shimmer;
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(255,236,180,0.8)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function drawPanel(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  fill = "rgba(4, 28, 16, 0.55)",
  stroke = "rgba(232, 197, 106, 0.55)",
  radius = 12
): void {
  ctx.fillStyle = fill;
  roundRect(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = CREAM,
  align: CanvasTextAlign = "center",
  weight: number | string = 700,
  family = "ui-sans-serif, system-ui, sans-serif"
): void {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function fitText(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  color = CREAM,
  align: CanvasTextAlign = "center",
  weight: number | string = 700
): void {
  let s = size;
  ctx.font = `${weight} ${s}px ui-sans-serif, system-ui, sans-serif`;
  while (s > 9 && ctx.measureText(value).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight} ${s}px ui-sans-serif, system-ui, sans-serif`;
  }
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function drawTitle(ctx: CanvasRenderingContext2D, title: string, subtitle: string, w: number): void {
  text(ctx, title, w / 2, 34, 26, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  text(ctx, subtitle, w / 2, 58, 12, "rgba(247, 240, 220, 0.72)", "center", 600);
}

export function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  value: number,
  label = true
): void {
  const c = chipColor(value);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = c.fill;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.strokeStyle = c.edge;
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.setLineDash([r * 0.42, r * 0.28]);
  circle(ctx, x, y, r * 0.82);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  circle(ctx, x, y, r * 0.58);
  ctx.stroke();

  if (label) {
    const labelText = value >= 1000 ? `${Math.round(value / 1000)}k` : String(Math.round(value));
    text(ctx, labelText, x, y + 0.5, Math.max(8, r * (labelText.length > 2 ? 0.62 : 0.78)), c.text, "center", 800);
  }
  ctx.restore();
}

export function denominationFor(amount: number): number {
  let best: number = CHIP_VALUES[0];
  for (const v of CHIP_VALUES) {
    if (amount >= v) best = v;
  }
  return best;
}

/** Draw a small stack representing an amount, with the total printed underneath or on top. */
export function drawChipStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  amount: number,
  radius = 13,
  showTotal = true
): void {
  if (amount <= 0) return;
  const denom = denominationFor(amount);
  const count = clamp(Math.ceil(amount / Math.max(denom, 1)), 1, 5);
  for (let i = count - 1; i >= 0; i--) {
    drawChip(ctx, x, y - i * 3.2, radius, denom, i === 0 && !showTotal);
  }
  if (showTotal) {
    const label = formatChips(amount);
    const tw = Math.max(radius * 1.7, label.length * 7 + 8);
    ctx.fillStyle = "rgba(10, 8, 4, 0.82)";
    roundRect(ctx, x - tw / 2, y + radius * 0.35, tw, 15, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(232,197,106,0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
    text(ctx, label, x, y + radius * 0.35 + 7.5, 10, "#ffe7a0", "center", 800);
  }
}

export function drawButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  hover: boolean
): void {
  const enabled = b.enabled !== false;
  const tone = b.tone ?? "gold";
  let top = "#f0d48a";
  let bottom = "#b8892f";
  let fg = INK;
  let border = "#f7e3a1";
  if (tone === "green") {
    top = "#2f9a5c";
    bottom = "#146338";
    fg = "#f4fff7";
    border = "#8fe0ad";
  } else if (tone === "red") {
    top = "#c94a45";
    bottom = "#7c1f24";
    fg = "#fff4f2";
    border = "#f0a39d";
  } else if (tone === "dark") {
    top = "#24483a";
    bottom = "#10271d";
    fg = CREAM;
    border = "rgba(232,197,106,0.65)";
  } else if (tone === "blue") {
    top = "#3b6fc4";
    bottom = "#1a3c78";
    fg = "#f2f7ff";
    border = "#a9c6f5";
  }
  if (b.active) {
    border = "#fff4c2";
  }

  ctx.save();
  ctx.globalAlpha = enabled ? 1 : 0.42;
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = hover && enabled ? "#ffffff" : border;
  ctx.lineWidth = b.active || (hover && enabled) ? 3 : 1.5;
  ctx.stroke();
  if (hover && enabled) {
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    roundRect(ctx, b.x + 2, b.y + 2, b.w - 4, b.h - 4, 8);
    ctx.fill();
  }
  const hasSub = Boolean(b.sub);
  fitText(
    ctx,
    b.label,
    b.x + b.w / 2,
    b.y + b.h / 2 - (hasSub ? 7 : 0),
    b.w - 10,
    Math.min(16, b.h * 0.38),
    fg,
    "center",
    800
  );
  if (b.sub) {
    fitText(ctx, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 10, b.w - 10, 11, fg, "center", 600);
  }
  ctx.restore();
}

export function drawChipSelector(
  ctx: CanvasRenderingContext2D,
  chips: { value: number; rect: Rect }[],
  selected: number,
  px: number,
  py: number,
  bankroll: number
): void {
  for (const chip of chips) {
    const cx = chip.rect.x + chip.rect.w / 2;
    const cy = chip.rect.y + chip.rect.h / 2;
    const r = Math.min(chip.rect.w, chip.rect.h) / 2 - 2;
    const active = chip.value === selected;
    if (active) {
      ctx.save();
      ctx.shadowColor = "#ffe08a";
      ctx.shadowBlur = 14;
      ctx.strokeStyle = "#fff1b8";
      ctx.lineWidth = 3;
      circle(ctx, cx, cy, r + 4);
      ctx.stroke();
      ctx.restore();
    } else if (inside(chip.rect, px, py)) {
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 2;
      circle(ctx, cx, cy, r + 3);
      ctx.stroke();
    }
    ctx.save();
    if (chip.value > bankroll) ctx.globalAlpha = 0.4;
    drawChip(ctx, cx, cy, r, chip.value);
    ctx.restore();
  }
}

export function chipSelectorLayout(x: number, y: number, size = 46, gap = 8): { value: number; rect: Rect }[] {
  return CHIP_VALUES.map((value, i) => ({
    value,
    rect: { x: x + i * (size + gap), y, w: size, h: size },
  }));
}

export function drawBanner(
  ctx: CanvasRenderingContext2D,
  message: string,
  x: number,
  y: number,
  w: number,
  tone: "neutral" | "win" | "lose" = "neutral",
  h = 36
): void {
  const fill =
    tone === "win" ? "rgba(24, 92, 48, 0.92)" : tone === "lose" ? "rgba(105, 24, 28, 0.92)" : "rgba(12, 18, 12, 0.86)";
  const stroke = tone === "win" ? "#8fe0ad" : tone === "lose" ? "#f0a39d" : "rgba(232,197,106,0.75)";
  drawPanel(ctx, { x, y, w, h }, fill, stroke, 10);
  fitText(ctx, message, x + w / 2, y + h / 2, w - 18, 15, CREAM, "center", 800);
}

export function drawBankrollPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  bankroll: number,
  onTable: number,
  roundLabel: string
): void {
  drawPanel(ctx, { x, y, w, h: 54 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 12);
  text(ctx, "BANKROLL", x + 14, y + 16, 10, "rgba(232,197,106,0.85)", "left", 800);
  text(ctx, `${formatChips(bankroll)} chips`, x + 14, y + 36, 18, "#ffe7a0", "left", 800);
  text(ctx, "ON TABLE", x + w * 0.48, y + 16, 10, "rgba(232,197,106,0.85)", "left", 800);
  text(ctx, formatChips(onTable), x + w * 0.48, y + 36, 18, CREAM, "left", 800);
  text(ctx, roundLabel, x + w - 14, y + 27, 13, CREAM, "right", 700);
}

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

export function drawDie(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  value: number,
  rotation = 0,
  lift = 0
): void {
  const face = clamp(Math.round(value), 1, 6);
  ctx.save();
  ctx.translate(x, y - lift);
  ctx.rotate(rotation);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5 + lift * 0.15;
  const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#d9d2c3");
  ctx.fillStyle = g;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#a89c86";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#1d1712";
  const spread = size * 0.26;
  for (const [px, py] of PIP_LAYOUT[face]) {
    circle(ctx, px * spread, py * spread, size * 0.085);
    ctx.fill();
  }
  ctx.restore();
}

export type Suit = "♠" | "♥" | "♦" | "♣";

export interface PlayingCard {
  rank: number; // 2..14, 14 = ace
  suit: Suit;
}

export function rankLabel(rank: number): string {
  if (rank === 14) return "A";
  if (rank === 13) return "K";
  if (rank === 12) return "Q";
  if (rank === 11) return "J";
  return String(rank);
}

export function freshDeck(): PlayingCard[] {
  const suits: Suit[] = ["♠", "♥", "♦", "♣"];
  const deck: PlayingCard[] = [];
  for (const suit of suits) {
    for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit });
  }
  return deck;
}

export function shuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function drawCard(
  ctx: CanvasRenderingContext2D,
  card: PlayingCard | null,
  x: number,
  y: number,
  w: number,
  h: number,
  faceUp: boolean,
  flip = 1
): void {
  const scaleX = Math.max(0.04, Math.abs(flip));
  const cx = x + w / 2;
  ctx.save();
  ctx.translate(cx, y + h / 2);
  ctx.scale(scaleX, 1);
  ctx.translate(-w / 2, -h / 2);
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, 0, 0, w, h, 8);
  if (!faceUp || !card || flip < 0) {
    const back = ctx.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, "#8e1d2c");
    back.addColorStop(1, "#4c0c18");
    ctx.fillStyle = back;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(232,197,106,0.45)";
    ctx.lineWidth = 1;
    for (let i = 8; i < w; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 6);
      ctx.lineTo(i - h * 0.35, h - 6);
      ctx.stroke();
    }
    roundRect(ctx, 6, 6, w - 12, h - 12, 5);
    ctx.strokeStyle = "rgba(247, 227, 170, 0.8)";
    ctx.stroke();
  } else {
    ctx.fillStyle = "#fffdf7";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#c9b98f";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const red = card.suit === "♥" || card.suit === "♦";
    const color = red ? "#c1121f" : "#1a1a1a";
    const label = rankLabel(card.rank);
    text(ctx, label, 8, 16, Math.max(14, w * 0.24), color, "left", 800);
    text(ctx, card.suit, 9, 16 + w * 0.24, Math.max(12, w * 0.2), color, "left", 700);
    text(ctx, card.suit, w / 2, h / 2 + 4, w * 0.48, color, "center", 700);
    ctx.save();
    ctx.translate(w, h);
    ctx.rotate(Math.PI);
    text(ctx, label, 8, 16, Math.max(14, w * 0.24), color, "left", 800);
    text(ctx, card.suit, 9, 16 + w * 0.24, Math.max(12, w * 0.2), color, "left", 700);
    ctx.restore();
  }
  ctx.restore();
}

export function drawSparkles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    circle(ctx, p.x, p.y, p.size);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawEndCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  status: VideoStatus,
  chips: number,
  detail: string
): void {
  if (!endedStatus(status)) return;
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, 0, w, h);
  const box = { x: w / 2 - 250, y: h / 2 - 130, w: 500, h: 220 };
  drawPanel(ctx, box, "rgba(8, 28, 17, 0.96)", GOLD, 18);
  const won = status === "won";
  text(
    ctx,
    won ? "Session Won" : chips <= 0 ? "Bankroll Empty" : "Session Finished",
    w / 2,
    box.y + 48,
    32,
    won ? "#9ef0b8" : GOLD,
    "center",
    800,
    "Georgia, 'Times New Roman', serif"
  );
  text(ctx, `Final chips: ${formatChips(chips)}`, w / 2, box.y + 98, 24, CREAM, "center", 800);
  const delta = chips - START_BANKROLL;
  const deltaText = delta > 0 ? `+${formatChips(delta)} from the starting 1,000` : delta < 0 ? `${formatChips(delta)} from the starting 1,000` : "Even with the starting 1,000";
  text(ctx, deltaText, w / 2, box.y + 134, 15, "rgba(247,240,220,0.85)", "center", 600);
  fitText(ctx, detail, w / 2, box.y + 172, box.w - 40, 14, "rgba(247,240,220,0.75)", "center", 600);
}

export function randomInt(maxExclusive: number): number {
  return Math.floor(Math.random() * maxExclusive);
}

export function rollDie(): number {
  return 1 + randomInt(6);
}

export interface BetAction {
  key: string;
  amount: number;
}

/** Adds a chip if affordable. Returns false when the bankroll cannot cover it. */
export function canAfford(bankroll: number, amount: number): boolean {
  return amount > 0 && bankroll + 1e-9 >= amount;
}
