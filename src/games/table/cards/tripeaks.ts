import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  THEMES,
  cardName,
  drawBanner,
  drawButton,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawPanel,
  drawPile,
  drawSlot,
  drawText,
  hitButton,
  inside,
  readClick,
  shuffle,
  standardDeck,
  SERIF,
  type Button,
  type Card,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 70;
const CH = 96;

interface PeakCard {
  card: Card;
  removed: boolean;
  x: number;
  y: number;
  row: number;
  blockers: number[];
}

interface Snapshot {
  removed: boolean[];
  faceUp: boolean[];
  stock: Card[];
  waste: Card[];
  score: number;
  combo: number;
}

interface State {
  status: VideoStatus;
  tableau: PeakCard[];
  stock: Card[];
  waste: Card[];
  score: number;
  combo: number;
  bestCombo: number;
  history: Snapshot[];
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  pointerX: number;
  pointerY: number;
  summary: string;
  removedCount: number;
}

function layout(): { x: number; y: number; row: number; blockers: number[] }[] {
  const slots: { x: number; y: number; row: number; blockers: number[] }[] = [];
  const peakCenters = [270, 540, 810];
  const dx = 38;
  const rowY = [70, 122, 174, 226];
  // Rows: 3 peaks of 1, then 2 each, then 3 each, then base row of 10.
  // Indexing in order of placement.
  const positions: { x: number; y: number; row: number }[] = [];
  for (const c of peakCenters) positions.push({ x: c - CW / 2, y: rowY[0], row: 0 });
  for (const c of peakCenters) {
    positions.push({ x: c - CW / 2 - dx, y: rowY[1], row: 1 });
    positions.push({ x: c - CW / 2 + dx, y: rowY[1], row: 1 });
  }
  for (const c of peakCenters) {
    positions.push({ x: c - CW / 2 - dx * 2, y: rowY[2], row: 2 });
    positions.push({ x: c - CW / 2, y: rowY[2], row: 2 });
    positions.push({ x: c - CW / 2 + dx * 2, y: rowY[2], row: 2 });
  }
  const baseStart = 540 - (10 * (CW * 0.5 + 19)) / 2;
  const baseGap = (CW + 38) * 0.78;
  const startX = 540 - (9 * baseGap + CW) / 2;
  void baseStart;
  for (let i = 0; i < 10; i++) positions.push({ x: startX + i * baseGap, y: rowY[3], row: 3 });

  positions.forEach((p) => slots.push({ ...p, blockers: [] }));

  // Blockers: a card is covered by cards in the next row that overlap it.
  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    if (a.row === 3) continue;
    for (let j = 0; j < slots.length; j++) {
      const b = slots[j];
      if (b.row !== a.row + 1) continue;
      const overlap = Math.min(a.x + CW, b.x + CW) - Math.max(a.x, b.x);
      if (overlap > CW * 0.2) a.blockers.push(j);
      void i;
    }
  }
  return slots;
}

const SLOTS = layout();

function create(): State {
  const s: State = {
    status: "ready",
    tableau: [],
    stock: [],
    waste: [],
    score: 0,
    combo: 0,
    bestCombo: 0,
    history: [],
    message: "",
    tone: "info",
    pointerX: -1,
    pointerY: -1,
    summary: "",
    removedCount: 0,
  };
  deal(s);
  return s;
}

function deal(s: State) {
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], false));
  s.tableau = SLOTS.map((slot) => ({
    card: deck.pop()!,
    removed: false,
    x: slot.x,
    y: slot.y,
    row: slot.row,
    blockers: slot.blockers,
  }));
  reveal(s);
  const first = deck.pop()!;
  first.faceUp = true;
  s.waste = [first];
  s.stock = deck;
  s.score = 0;
  s.combo = 0;
  s.bestCombo = 0;
  s.history = [];
  s.removedCount = 0;
  s.summary = "";
  if (s.status !== "ready") s.status = "playing";
  s.message = `Remove exposed cards one rank above or below ${cardName(first)}. Aces and kings connect. Chain cards to build combos.`;
  s.tone = "info";
}

function exposed(s: State, i: number): boolean {
  const p = s.tableau[i];
  if (p.removed) return false;
  return p.blockers.every((b) => s.tableau[b].removed);
}

function reveal(s: State) {
  s.tableau.forEach((p, i) => {
    if (!p.removed && exposed(s, i)) p.card.faceUp = true;
  });
}

function adjacent(a: number, b: number): boolean {
  const d = Math.abs(a - b);
  return d === 1 || d === 12;
}

function wasteTop(s: State): Card | null {
  return s.waste.length ? s.waste[s.waste.length - 1] : null;
}

function canPlay(s: State, i: number): boolean {
  const top = wasteTop(s);
  return !!top && exposed(s, i) && adjacent(s.tableau[i].card.rank, top.rank);
}

function remaining(s: State): number {
  return s.tableau.filter((p) => !p.removed).length;
}

function anyMove(s: State): boolean {
  return s.tableau.some((_, i) => canPlay(s, i));
}

function save(s: State) {
  s.history.push({
    removed: s.tableau.map((p) => p.removed),
    faceUp: s.tableau.map((p) => p.card.faceUp),
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
    score: s.score,
    combo: s.combo,
  });
}

function undo(s: State) {
  const prev = s.history.pop();
  if (!prev) {
    s.message = "There is nothing to undo.";
    s.tone = "warn";
    return;
  }
  s.tableau.forEach((p, i) => {
    p.removed = prev.removed[i];
    p.card.faceUp = prev.faceUp[i];
  });
  s.stock = prev.stock;
  s.waste = prev.waste;
  s.score = prev.score;
  s.combo = prev.combo;
  s.removedCount = s.tableau.filter((p) => p.removed).length;
  if (s.status === "won" || s.status === "over") s.status = "playing";
  s.summary = "";
  s.message = "Move undone.";
  s.tone = "info";
}

function checkEnd(s: State) {
  if (remaining(s) === 0) {
    const bonus = 500 + s.stock.length * 25;
    s.score += bonus;
    s.status = "won";
    s.summary = `You won • TriPeaks cleared • best combo ${s.bestCombo} • ${s.score} pts`;
    s.message = `All three peaks are cleared! Completion bonus ${bonus}.`;
    s.tone = "good";
    return;
  }
  if (!s.stock.length && !anyMove(s)) {
    s.status = "over";
    s.summary = `TriPeaks ended • ${remaining(s)} cards left • ${s.score} pts`;
    s.message = `The stock is empty and no exposed card matches the waste. ${remaining(s)} cards remain.`;
    s.tone = "warn";
  }
}

function playCard(s: State, i: number) {
  const p = s.tableau[i];
  if (p.removed) return;
  if (!exposed(s, i)) {
    s.message = `${p.card.faceUp ? cardName(p.card) : "That card"} is covered by cards below it.`;
    s.tone = "warn";
    return;
  }
  if (!canPlay(s, i)) {
    const top = wasteTop(s);
    s.message = `${cardName(p.card)} must be one rank above or below ${top ? cardName(top) : "the waste card"}.`;
    s.tone = "warn";
    return;
  }
  save(s);
  p.removed = true;
  p.card.faceUp = true;
  s.waste.push(p.card);
  s.combo++;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  const points = 50 * s.combo + (p.row === 0 ? 100 : 0);
  s.score += points;
  s.removedCount++;
  reveal(s);
  s.message = `Played ${cardName(p.card)}. Combo ×${s.combo}: +${points}${p.row === 0 ? ", including a peak bonus" : ""}.`;
  s.tone = "good";
  checkEnd(s);
}

function drawStock(s: State) {
  if (!s.stock.length) {
    s.message = "The stock is empty.";
    s.tone = "warn";
    checkEnd(s);
    return;
  }
  save(s);
  const card = s.stock.pop()!;
  card.faceUp = true;
  s.waste.push(card);
  if (s.combo >= 3) s.message = `Drew ${cardName(card)}. Your combo of ${s.combo} ended.`;
  else s.message = `Drew ${cardName(card)} from the stock. ${s.stock.length} cards remain.`;
  s.combo = 0;
  s.tone = "info";
  checkEnd(s);
}

const STOCK = { x: 410, y: 500, w: CW, h: CH };
const WASTE = { x: 560, y: 500, w: CW, h: CH };

function buttons(s: State): Button[] {
  const list: Button[] = [
    { id: "undo", label: "Undo", x: 760, y: 510, w: 100, h: 42, enabled: s.history.length > 0 },
    { id: "draw", label: "Draw", x: 870, y: 510, w: 100, h: 42, enabled: s.stock.length > 0 && s.status === "playing", primary: !anyMove(s) },
    { id: "new", label: "New deal", x: 760, y: 562, w: 210, h: 38 },
  ];
  return list;
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.id === "undo") undo(s);
    if (b.id === "draw" && s.status === "playing") drawStock(s);
    if (b.id === "new") deal(s);
    return;
  }
  if (s.status !== "playing") return;
  if (inside(STOCK, x, y)) {
    drawStock(s);
    return;
  }
  // Lower rows are drawn on top; check from bottom row upward.
  const order = s.tableau.map((_, i) => i).sort((a, b) => s.tableau[b].row - s.tableau[a].row);
  for (const i of order) {
    const p = s.tableau[i];
    if (p.removed) continue;
    if (inside({ x: p.x, y: p.y, w: CW, h: CH }, x, y)) {
      playCard(s, i);
      return;
    }
  }
}

function update(s: State, input: FrameInput, dt: number) {
  void dt;
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing" && s.status !== "won" && s.status !== "over") return;
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (input.pressed("d") && s.status === "playing") drawStock(s);
  if (input.pressed("n")) deal(s);
  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.emerald, "TriPeaks");

  drawPanel(ctx, 34, 420, 190, 150);
  drawText(ctx, "Combo", 129, 444, 13, "rgba(240,232,214,0.7)");
  drawText(ctx, `×${s.combo}`, 129, 480, 36, s.combo > 1 ? "#9ff0bf" : "#fff4d6", "center", 700, SERIF);
  drawText(ctx, `Best ×${s.bestCombo}`, 129, 518, 14, "#f0d590");
  drawText(ctx, `${remaining(s)} cards left`, 129, 546, 13, "rgba(240,232,214,0.8)");

  drawPanel(ctx, 856, 390, 190, 100);
  drawText(ctx, "Score", 951, 414, 13, "rgba(240,232,214,0.7)");
  drawText(ctx, String(s.score), 951, 450, 30, "#ffe39a", "center", 700, SERIF);

  // Draw upper rows first.
  const order = s.tableau.map((_, i) => i).sort((a, b) => s.tableau[a].row - s.tableau[b].row);
  for (const i of order) {
    const p = s.tableau[i];
    if (p.removed) continue;
    const open = exposed(s, i);
    const legal = open && canPlay(s, i);
    const hover = inside({ x: p.x, y: p.y, w: CW, h: CH }, s.pointerX, s.pointerY);
    drawCard(ctx, { ...p.card, faceUp: open }, p.x, p.y, CW, CH, {
      legal,
      back: "navy",
      lift: legal && hover ? 5 : 0,
      glow: p.row === 0 && open ? "rgba(246,211,107,0.65)" : undefined,
    });
  }

  if (s.stock.length) {
    drawPile(ctx, s.stock.length, STOCK.x, STOCK.y, CW, CH, "burgundy");
    if (!anyMove(s)) {
      ctx.save();
      ctx.strokeStyle = `rgba(246, 211, 107, ${0.5 + Math.sin(time * 4) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(STOCK.x - 4, STOCK.y - 4, CW + 8, CH + 8);
      ctx.restore();
    }
  } else drawSlot(ctx, STOCK.x, STOCK.y, CW, CH, "Empty");
  drawText(ctx, `Stock ${s.stock.length}`, STOCK.x + CW / 2, STOCK.y + CH + 16, 12, "rgba(240,232,214,0.8)");

  if (s.waste.length > 1) drawCard(ctx, s.waste[s.waste.length - 2], WASTE.x - 6, WASTE.y - 4, CW, CH, { shadow: false, dim: true });
  const top = wasteTop(s);
  if (top) drawCard(ctx, top, WASTE.x, WASTE.y, CW, CH, { highlight: true });
  drawText(ctx, "Waste", WASTE.x + CW / 2, WASTE.y + CH + 16, 12, "#f0d590");

  drawText(ctx, "A ↔ K connects • consecutive plays raise the combo", 520, 470, 13, "rgba(240,232,214,0.65)");

  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));
  drawMessageBar(ctx, 120, 640, 840, 40, s.message, s.tone);

  if (s.status === "ready") drawBanner(ctx, W, H, "TriPeaks", "Clear three peaks by playing exposed cards one rank above or below the waste card.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Peaks conquered!" : "No moves left", `${s.summary}. Press New deal to play again.`, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const tripeaks: VideoDefinition<State> = {
  slug: "tripeaks",
  width: W,
  height: H,
  hint: "Remove exposed cards one rank above or below the waste card. Build combos without drawing. Clear all three peaks to win.",
  startLabel: "Click to start TriPeaks",
  touchButtons: [],
  mobileButtons: [
    { label: "Draw", key: "d" },
    { label: "Undo", key: "u" },
    { label: "New deal", key: "n" },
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
      title: "TriPeaks",
      stats: [
        { label: "Left", value: String(remaining(s)) },
        { label: "Combo", value: `×${s.combo}` },
        { label: "Stock", value: String(s.stock.length) },
      ],
      message: s.message,
      summary: s.summary || `TriPeaks • ${remaining(s)} cards left • ${s.score} pts`,
    };
  },
};
