import { roundRect, type FrameInput, type VideoStatus } from "../../video/runtime";

/** Suit indices: 0 spades, 1 hearts, 2 diamonds, 3 clubs. */
export type Suit = 0 | 1 | 2 | 3;

export interface Card {
  id: number;
  /** 1 = ace ... 11 jack, 12 queen, 13 king. 0 for a joker. */
  rank: number;
  suit: Suit;
  faceUp: boolean;
  joker: boolean;
  /** Jokers come in red and black. */
  redJoker: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Button extends Rect {
  id: string;
  label: string;
  enabled?: boolean;
  primary?: boolean;
  active?: boolean;
  danger?: boolean;
}

export const SUIT_SYMBOLS = ["♠", "♥", "♦", "♣"] as const;
export const SUIT_NAMES = ["Spades", "Hearts", "Diamonds", "Clubs"] as const;
export const RANK_LABELS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;

export const CARD_W = 72;
export const CARD_H = 100;

export const SERIF = 'Georgia, "Times New Roman", serif';
export const SANS = "ui-sans-serif, system-ui, -apple-system, sans-serif";

export const GOLD = "#d9b35f";
export const IVORY = "#f7f1e3";
export const RED_INK = "#c0263b";
export const BLACK_INK = "#1c1f28";

let nextCardId = 1;

export function makeCard(rank: number, suit: Suit, faceUp = true): Card {
  return { id: nextCardId++, rank, suit, faceUp, joker: false, redJoker: false };
}

export function makeJoker(red: boolean, faceUp = true): Card {
  return { id: nextCardId++, rank: 0, suit: red ? 1 : 0, faceUp, joker: true, redJoker: red };
}

/** Standard 52-card deck. `suits` limits which suits are included. */
export function standardDeck(copies = 1, suits: Suit[] = [0, 1, 2, 3], faceUp = false): Card[] {
  const deck: Card[] = [];
  for (let c = 0; c < copies; c++) {
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) deck.push(makeCard(rank, suit, faceUp));
    }
  }
  return deck;
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/** Mulberry32 seeded generator. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isRed(card: Card): boolean {
  if (card.joker) return card.redJoker;
  return card.suit === 1 || card.suit === 2;
}

export function inkColor(card: Card): string {
  return isRed(card) ? RED_INK : BLACK_INK;
}

export function rankLabel(card: Card): string {
  return card.joker ? "★" : RANK_LABELS[card.rank] ?? "?";
}

export function cardName(card: Card): string {
  if (card.joker) return card.redJoker ? "red joker" : "black joker";
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

export function cloneCard(card: Card): Card {
  return { ...card };
}

export function cloneCards(cards: Card[]): Card[] {
  return cards.map(cloneCard);
}

export function inside(r: Rect, x: number, y: number, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function sortBySuitRank(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.suit - b.suit || a.rank - b.rank || a.id - b.id);
}

export function sortByRank(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.rank - b.rank || a.suit - b.suit || a.id - b.id);
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

export interface FeltTheme {
  center: string;
  mid: string;
  edge: string;
  rail: string;
}

export const THEMES: Record<string, FeltTheme> = {
  emerald: { center: "#1d6b4c", mid: "#0c3f2c", edge: "#051f15", rail: "#3a2416" },
  burgundy: { center: "#6e2436", mid: "#3d1220", edge: "#1c070e", rail: "#2a1810" },
  navy: { center: "#263f72", mid: "#142446", edge: "#080f22", rail: "#2c1d14" },
  teal: { center: "#17645e", mid: "#0b3a37", edge: "#041d1c", rail: "#352315" },
  walnut: { center: "#4f3a2a", mid: "#2c2118", edge: "#140f0b", rail: "#1d130c" },
  plum: { center: "#4b2d63", mid: "#29183a", edge: "#120a1b", rail: "#2b1a12" },
  olive: { center: "#4d5e2e", mid: "#2b3619", edge: "#121808", rail: "#2f2113" },
  club: { center: "#1c5249", mid: "#0d302b", edge: "#051715", rail: "#302015" },
};

export function drawFelt(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: FeltTheme,
  title?: string
): void {
  const g = ctx.createRadialGradient(w / 2, h * 0.45, 40, w / 2, h / 2, Math.max(w, h) * 0.72);
  g.addColorStop(0, theme.center);
  g.addColorStop(0.55, theme.mid);
  g.addColorStop(1, theme.edge);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle woven texture.
  ctx.save();
  ctx.globalAlpha = 0.035;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1;
  for (let x = -h; x < w; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  ctx.restore();

  // Wooden rail.
  const rail = ctx.createLinearGradient(0, 0, 0, h);
  rail.addColorStop(0, "#5a3822");
  rail.addColorStop(0.5, theme.rail);
  rail.addColorStop(1, "#1c1009");
  ctx.strokeStyle = rail;
  ctx.lineWidth = 18;
  roundRect(ctx, 9, 9, w - 18, h - 18, 22);
  ctx.stroke();
  ctx.strokeStyle = "rgba(217, 179, 95, 0.55)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, 19, 19, w - 38, h - 38, 15);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
  ctx.lineWidth = 1;
  roundRect(ctx, 1, 1, w - 2, h - 2, 28);
  ctx.stroke();

  if (title) {
    ctx.save();
    ctx.font = `700 15px ${SERIF}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(240, 220, 170, 0.78)";
    ctx.fillText(title, 34, 38);
    ctx.restore();
  }
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  roundRect(ctx, x, y, w, h, r);
}

export function drawSlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label = "",
  highlight: "none" | "legal" | "hover" | "warn" = "none"
): void {
  ctx.save();
  roundRect(ctx, x, y, w, h, Math.max(5, w * 0.09));
  ctx.fillStyle =
    highlight === "legal"
      ? "rgba(240, 214, 130, 0.16)"
      : highlight === "warn"
        ? "rgba(220, 70, 70, 0.14)"
        : "rgba(0, 0, 0, 0.16)";
  ctx.fill();
  ctx.setLineDash(highlight === "none" ? [5, 4] : []);
  ctx.lineWidth = highlight === "none" ? 1.2 : 2.4;
  ctx.strokeStyle =
    highlight === "legal"
      ? "rgba(245, 215, 120, 0.95)"
      : highlight === "hover"
        ? "rgba(255, 255, 255, 0.55)"
        : highlight === "warn"
          ? "rgba(255, 120, 120, 0.8)"
          : "rgba(255, 255, 255, 0.2)";
  ctx.stroke();
  ctx.setLineDash([]);
  if (label) {
    ctx.font = `700 ${Math.round(w * 0.3)}px ${SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  }
  ctx.restore();
}

export interface CardDrawOptions {
  selected?: boolean;
  highlight?: boolean;
  dim?: boolean;
  legal?: boolean;
  lift?: number;
  alpha?: number;
  back?: "burgundy" | "navy" | "forest" | "plum";
  rotation?: number;
  shadow?: boolean;
  glow?: string;
}

const BACK_COLORS: Record<string, [string, string, string]> = {
  burgundy: ["#8e1f33", "#5a1020", "#e6c77a"],
  navy: ["#23427e", "#122347", "#e6c77a"],
  forest: ["#1f5a42", "#0f3325", "#e6c77a"],
  plum: ["#5b2c78", "#311845", "#e6c77a"],
};

export function drawCardBack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  back: CardDrawOptions["back"] = "burgundy"
): void {
  const [light, dark, trim] = BACK_COLORS[back ?? "burgundy"] ?? BACK_COLORS.burgundy;
  const r = Math.max(4, w * 0.09);
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1, w * 0.018);
  ctx.strokeStyle = "rgba(250, 244, 230, 0.9)";
  ctx.stroke();

  ctx.save();
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, r);
  ctx.clip();
  const inset = Math.max(3, w * 0.07);
  roundRect(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, r * 0.7);
  ctx.strokeStyle = trim;
  ctx.lineWidth = Math.max(0.8, w * 0.018);
  ctx.stroke();

  roundRect(ctx, x + inset + 1, y + inset + 1, w - inset * 2 - 2, h - inset * 2 - 2, r * 0.6);
  ctx.clip();
  ctx.strokeStyle = "rgba(255, 236, 190, 0.28)";
  ctx.lineWidth = Math.max(0.6, w * 0.012);
  const step = Math.max(5, w * 0.13);
  for (let d = -h; d < w + h; d += step) {
    ctx.beginPath();
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d + h, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
    ctx.stroke();
  }
  // Central medallion.
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h / 2, w * 0.24, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = Math.max(0.8, w * 0.02);
  ctx.stroke();
  ctx.fillStyle = trim;
  ctx.font = `700 ${Math.round(w * 0.28)}px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("P", x + w / 2, y + h / 2 + 1);
  ctx.restore();

  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = Math.max(1, w * 0.018);
  ctx.strokeStyle = "rgba(250, 244, 230, 0.9)";
  ctx.stroke();
}

function drawCorner(
  ctx: CanvasRenderingContext2D,
  card: Card,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const label = rankLabel(card);
  const size = Math.max(8, w * (label.length > 1 ? 0.2 : 0.23));
  ctx.fillStyle = inkColor(card);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${size}px ${SERIF}`;
  const cx = x + w * 0.15;
  ctx.fillText(label, cx, y + h * 0.1);
  ctx.font = `${Math.max(8, w * 0.19)}px ${SERIF}`;
  ctx.fillText(card.joker ? (card.redJoker ? "♥" : "♠") : SUIT_SYMBOLS[card.suit], cx, y + h * 0.1 + size * 0.95);
}

function drawPip(
  ctx: CanvasRenderingContext2D,
  symbol: string,
  x: number,
  y: number,
  size: number,
  flip: boolean,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.rotate(Math.PI);
  ctx.fillStyle = color;
  ctx.font = `${size}px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(symbol, 0, 0);
  ctx.restore();
}

const PIP_LAYOUT: Record<number, [number, number, boolean][]> = {
  1: [[0.5, 0.5, false]],
  2: [
    [0.5, 0.27, false],
    [0.5, 0.73, true],
  ],
  3: [
    [0.5, 0.27, false],
    [0.5, 0.5, false],
    [0.5, 0.73, true],
  ],
  4: [
    [0.36, 0.27, false],
    [0.64, 0.27, false],
    [0.36, 0.73, true],
    [0.64, 0.73, true],
  ],
  5: [
    [0.36, 0.27, false],
    [0.64, 0.27, false],
    [0.5, 0.5, false],
    [0.36, 0.73, true],
    [0.64, 0.73, true],
  ],
  6: [
    [0.36, 0.27, false],
    [0.64, 0.27, false],
    [0.36, 0.5, false],
    [0.64, 0.5, false],
    [0.36, 0.73, true],
    [0.64, 0.73, true],
  ],
  7: [
    [0.36, 0.27, false],
    [0.64, 0.27, false],
    [0.5, 0.385, false],
    [0.36, 0.5, false],
    [0.64, 0.5, false],
    [0.36, 0.73, true],
    [0.64, 0.73, true],
  ],
  8: [
    [0.36, 0.27, false],
    [0.64, 0.27, false],
    [0.5, 0.385, false],
    [0.36, 0.5, false],
    [0.64, 0.5, false],
    [0.5, 0.615, true],
    [0.36, 0.73, true],
    [0.64, 0.73, true],
  ],
  9: [
    [0.36, 0.25, false],
    [0.64, 0.25, false],
    [0.36, 0.42, false],
    [0.64, 0.42, false],
    [0.5, 0.5, false],
    [0.36, 0.58, true],
    [0.64, 0.58, true],
    [0.36, 0.75, true],
    [0.64, 0.75, true],
  ],
  10: [
    [0.36, 0.25, false],
    [0.64, 0.25, false],
    [0.5, 0.335, false],
    [0.36, 0.42, false],
    [0.64, 0.42, false],
    [0.36, 0.58, true],
    [0.64, 0.58, true],
    [0.5, 0.665, true],
    [0.36, 0.75, true],
    [0.64, 0.75, true],
  ],
};

export function drawCardFace(
  ctx: CanvasRenderingContext2D,
  card: Card,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const r = Math.max(4, w * 0.09);
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "#fffdf7");
  g.addColorStop(0.6, IVORY);
  g.addColorStop(1, "#ece2cc");
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();

  const color = inkColor(card);
  const symbol = card.joker ? (card.redJoker ? "♥" : "♠") : SUIT_SYMBOLS[card.suit];

  // Inner hairline frame.
  ctx.strokeStyle = isRed(card) ? "rgba(192, 38, 59, 0.18)" : "rgba(28, 31, 40, 0.14)";
  ctx.lineWidth = 1;
  roundRect(ctx, x + w * 0.05, y + h * 0.035, w * 0.9, h * 0.93, r * 0.7);
  ctx.stroke();

  if (w >= 34) {
    drawCorner(ctx, card, x, y, w, h);
    ctx.save();
    ctx.translate(x + w, y + h);
    ctx.rotate(Math.PI);
    drawCorner(ctx, card, 0, 0, w, h);
    ctx.restore();
  }

  if (card.joker) {
    ctx.fillStyle = color;
    ctx.font = `700 ${w * 0.46}px ${SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", x + w / 2, y + h * 0.44);
    ctx.font = `700 ${Math.max(7, w * 0.15)}px ${SERIF}`;
    ctx.fillText("JOKER", x + w / 2, y + h * 0.68);
  } else if (card.rank >= 11 || (w < 46 && card.rank > 1)) {
    // Court cards and small cards: large rank with suit beneath, framed.
    if (card.rank >= 11) {
      roundRect(ctx, x + w * 0.27, y + h * 0.2, w * 0.46, h * 0.6, 4);
      const fg = ctx.createLinearGradient(x, y + h * 0.2, x, y + h * 0.8);
      fg.addColorStop(0, isRed(card) ? "rgba(192, 38, 59, 0.12)" : "rgba(28, 31, 40, 0.09)");
      fg.addColorStop(1, "rgba(217, 179, 95, 0.22)");
      ctx.fillStyle = fg;
      ctx.fill();
      ctx.strokeStyle = "rgba(176, 138, 62, 0.7)";
      ctx.lineWidth = 1;
      ctx.stroke();
      // Crown / ornament for court cards.
      ctx.fillStyle = "rgba(176, 138, 62, 0.85)";
      ctx.font = `${w * 0.16}px ${SERIF}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(card.rank === 13 ? "♛" : card.rank === 12 ? "♕" : "⚜", x + w / 2, y + h * 0.29);
    }
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${w * (card.rank >= 11 ? 0.38 : 0.4)}px ${SERIF}`;
    ctx.fillText(RANK_LABELS[card.rank], x + w / 2, y + h * (card.rank >= 11 ? 0.5 : 0.42));
    ctx.font = `${w * (card.rank >= 11 ? 0.26 : 0.32)}px ${SERIF}`;
    ctx.fillText(symbol, x + w / 2, y + h * (card.rank >= 11 ? 0.69 : 0.66));
  } else if (card.rank === 1) {
    ctx.fillStyle = color;
    ctx.font = `${w * 0.58}px ${SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(symbol, x + w / 2, y + h / 2 + 1);
    if (card.suit === 0) {
      ctx.strokeStyle = "rgba(176, 138, 62, 0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w * 0.3, h * 0.27, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    const pips = PIP_LAYOUT[card.rank] ?? [];
    const size = w * (card.rank >= 7 ? 0.2 : 0.23);
    for (const [px, py, flip] of pips) {
      drawPip(ctx, symbol, x + w * (0.5 + (px - 0.5) * 0.72), y + h * py, size, flip, color);
    }
  }
  ctx.restore();

  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(90, 74, 48, 0.55)";
  ctx.stroke();
}

export function drawCard(
  ctx: CanvasRenderingContext2D,
  card: Card | null,
  x: number,
  y: number,
  w = CARD_W,
  h = CARD_H,
  opts: CardDrawOptions = {}
): void {
  if (!card) return;
  const lift = (opts.lift ?? 0) + (opts.selected ? Math.min(14, h * 0.12) : 0);
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  const cx = x + w / 2;
  const cy = y + h / 2 - lift;
  if (opts.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(opts.rotation);
    ctx.translate(-cx, -cy);
  }
  const dx = x;
  const dy = y - lift;

  if (opts.shadow !== false) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = lift > 0 ? 14 : 7;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = lift > 0 ? 8 : 3.5;
    roundRect(ctx, dx, dy, w, h, Math.max(4, w * 0.09));
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fill();
    ctx.restore();
  }

  if (card.faceUp) drawCardFace(ctx, card, dx, dy, w, h);
  else drawCardBack(ctx, dx, dy, w, h, opts.back);

  if (opts.dim) {
    roundRect(ctx, dx, dy, w, h, Math.max(4, w * 0.09));
    ctx.fillStyle = "rgba(10, 14, 20, 0.38)";
    ctx.fill();
  }

  const ring = opts.glow ?? (opts.selected ? "#f6d36b" : opts.legal ? "#7ee0a8" : opts.highlight ? "#f0c860" : "");
  if (ring) {
    ctx.save();
    ctx.shadowColor = ring;
    ctx.shadowBlur = 12;
    roundRect(ctx, dx - 1.5, dy - 1.5, w + 3, h + 3, Math.max(5, w * 0.1));
    ctx.lineWidth = 3;
    ctx.strokeStyle = ring;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Draw a stack of face-down cards with slight offsets to suggest depth. */
export function drawPile(
  ctx: CanvasRenderingContext2D,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
  back: CardDrawOptions["back"] = "burgundy",
  top?: Card | null
): void {
  if (count <= 0 && !top) {
    drawSlot(ctx, x, y, w, h);
    return;
  }
  const layers = Math.min(4, Math.max(1, Math.ceil(count / 8)));
  for (let i = layers - 1; i >= 1; i--) {
    const fake: Card = { id: -1, rank: 1, suit: 0, faceUp: false, joker: false, redJoker: false };
    drawCard(ctx, fake, x + i * 1.6, y - i * 1.6, w, h, { back, shadow: i === layers - 1 });
  }
  if (top) drawCard(ctx, top, x, y, w, h, { back });
  else if (count > 0) {
    const fake: Card = { id: -1, rank: 1, suit: 0, faceUp: false, joker: false, redJoker: false };
    drawCard(ctx, fake, x, y, w, h, { back });
  }
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  weight: number | string = 700,
  font = SANS
): void {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill = "rgba(8, 12, 16, 0.55)",
  stroke = "rgba(217, 179, 95, 0.35)",
  radius = 12
): void {
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

export function drawButton(
  ctx: CanvasRenderingContext2D,
  b: Button,
  hover = false
): void {
  const enabled = b.enabled !== false;
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, Math.min(12, b.h / 2.6));
  if (!enabled) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
  } else if (b.danger) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, hover ? "#c2454f" : "#a2343f");
    g.addColorStop(1, "#6e1c26");
    ctx.fillStyle = g;
  } else if (b.primary || b.active) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, hover ? "#f2d58a" : "#e4c276");
    g.addColorStop(1, hover ? "#cfa14a" : "#b8893a");
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, hover ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.12)");
    g.addColorStop(1, hover ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.22)");
    ctx.fillStyle = g;
  }
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = !enabled
    ? "rgba(255,255,255,0.12)"
    : b.primary || b.active
      ? "rgba(255, 244, 210, 0.9)"
      : "rgba(217, 179, 95, 0.6)";
  ctx.stroke();

  const size = Math.max(11, Math.min(16, b.h * 0.4));
  ctx.font = `800 ${size}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = !enabled
    ? "rgba(255,255,255,0.32)"
    : b.primary || b.active
      ? "#1d1608"
      : "#f4ecd9";
  let label = b.label;
  while (label.length > 3 && ctx.measureText(label).width > b.w - 12) {
    ctx.font = `800 ${Math.max(9, size - 1 - (label.length % 3))}px ${SANS}`;
    if (ctx.measureText(label).width <= b.w - 12) break;
    const current = Number(ctx.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? size);
    if (current <= 9) {
      label = label.slice(0, -2) + "…";
      break;
    }
    ctx.font = `800 ${current - 1}px ${SANS}`;
  }
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

export function hitButton(buttons: Button[], x: number, y: number): Button | null {
  for (let i = buttons.length - 1; i >= 0; i--) {
    if (inside(buttons[i], x, y, 2)) return buttons[i];
  }
  return null;
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawMessageBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  tone: "info" | "warn" | "good" | "turn" = "info"
): void {
  const stroke =
    tone === "warn"
      ? "rgba(255, 130, 120, 0.75)"
      : tone === "good"
        ? "rgba(126, 224, 168, 0.75)"
        : tone === "turn"
          ? "rgba(240, 200, 96, 0.8)"
          : "rgba(217, 179, 95, 0.4)";
  drawPanel(ctx, x, y, w, h, "rgba(6, 10, 14, 0.68)", stroke, 12);
  ctx.save();
  const size = h >= 44 ? 15 : 14;
  ctx.font = `600 ${size}px ${SANS}`;
  const lines = wrapText(ctx, text, w - 28).slice(0, h >= 48 ? 2 : 1);
  ctx.fillStyle = tone === "warn" ? "#ffc2b8" : tone === "good" ? "#bdf3d2" : "#f5ecd8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lh = size + 4;
  const start = y + h / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((line, i) => ctx.fillText(line, x + w / 2, start + i * lh + 1));
  ctx.restore();
}

export function drawBanner(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  tone: "won" | "over" | "ready"
): void {
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(560, w - 80);
  const bh = 150;
  const bx = (w - bw) / 2;
  const by = (h - bh) / 2;
  drawPanel(
    ctx,
    bx,
    by,
    bw,
    bh,
    "rgba(14, 12, 10, 0.92)",
    tone === "won" ? "rgba(240, 205, 110, 0.9)" : tone === "over" ? "rgba(255, 130, 120, 0.7)" : "rgba(217, 179, 95, 0.7)",
    18
  );
  drawText(ctx, title, w / 2, by + 52, 32, tone === "over" ? "#ffb4a8" : "#f3d58a", "center", 700, SERIF);
  ctx.font = `600 16px ${SANS}`;
  const lines = wrapText(ctx, subtitle, bw - 40).slice(0, 2);
  lines.forEach((line, i) => drawText(ctx, line, w / 2, by + 94 + i * 22, 16, "#efe6d2", "center", 600));
  ctx.restore();
}

export function drawNamePlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  name: string,
  detail: string,
  active: boolean,
  align: CanvasTextAlign = "center"
): void {
  ctx.save();
  ctx.font = `800 14px ${SANS}`;
  const width = Math.max(ctx.measureText(name).width, ctx.measureText(detail).width * 0.9) + 28;
  const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  roundRect(ctx, left, y - 18, width, detail ? 38 : 26, 10);
  ctx.fillStyle = active ? "rgba(217, 179, 95, 0.24)" : "rgba(0, 0, 0, 0.32)";
  ctx.fill();
  ctx.strokeStyle = active ? "rgba(246, 211, 107, 0.95)" : "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = active ? 2 : 1;
  ctx.stroke();
  ctx.fillStyle = active ? "#ffe39a" : "#efe6d2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, left + width / 2, detail ? y - 6 : y - 5);
  if (detail) {
    ctx.font = `600 12px ${SANS}`;
    ctx.fillStyle = "rgba(239, 230, 210, 0.75)";
    ctx.fillText(detail, left + width / 2, y + 11);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Input helpers
// ---------------------------------------------------------------------------

export interface Click {
  x: number;
  y: number;
  /** Where the press began. */
  sx: number;
  sy: number;
  dragged: boolean;
}

/**
 * Returns a click when the pointer is released. The click that starts the
 * game is suppressed by the cabinet, so it never reaches game logic.
 */
export function readClick(input: FrameInput): Click | null {
  const p = input.pointer;
  if (!p.released) return null;
  if (p.startedGame) return null;
  const dist = Math.hypot(p.x - p.startX, p.y - p.startY);
  return { x: p.x, y: p.y, sx: p.startX, sy: p.startY, dragged: dist > 14 };
}

export function isFinished(status: VideoStatus): boolean {
  return status === "over" || status === "won";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Fan layout positions for a hand of cards. */
export function fanPositions(
  count: number,
  centerX: number,
  y: number,
  cardW: number,
  maxWidth: number,
  maxGap?: number
): { x: number; gap: number }[] {
  if (count <= 0) return [];
  const preferred = maxGap ?? cardW + 8;
  const gap = count === 1 ? 0 : Math.min(preferred, (maxWidth - cardW) / (count - 1));
  const total = cardW + gap * (count - 1);
  const start = centerX - total / 2;
  return Array.from({ length: count }, (_, i) => ({ x: start + i * gap, gap }));
}

/**
 * Find which card in an overlapping horizontal row was hit. Later cards are
 * drawn on top, so search from the end.
 */
export function hitRow(
  positions: { x: number }[],
  y: number,
  cardW: number,
  cardH: number,
  px: number,
  py: number
): number {
  if (py < y || py > y + cardH) return -1;
  for (let i = positions.length - 1; i >= 0; i--) {
    if (px >= positions[i].x && px <= positions[i].x + cardW) return i;
  }
  return -1;
}

export function combinations<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  const pick = (start: number, chosen: T[]) => {
    if (chosen.length === size) {
      result.push([...chosen]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      chosen.push(items[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  };
  pick(0, []);
  return result;
}
