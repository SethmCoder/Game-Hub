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
const CW = 78;
const CH = 108;
const DEALS = 3;
const COLS = 7;
const ROWS = 5;

interface Snapshot {
  columns: Card[][];
  stock: Card[];
  waste: Card[];
  score: number;
  dealScore: number;
  streak: number;
}

interface State {
  status: VideoStatus;
  deal: number;
  columns: Card[][];
  stock: Card[];
  waste: Card[];
  score: number;
  dealScore: number;
  dealScores: number[];
  streak: number;
  cleared: number;
  history: Snapshot[];
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  pointerX: number;
  pointerY: number;
  summary: string;
  dealOver: boolean;
}

function create(): State {
  const s: State = {
    status: "ready",
    deal: 0,
    columns: [],
    stock: [],
    waste: [],
    score: 0,
    dealScore: 0,
    dealScores: [],
    streak: 0,
    cleared: 0,
    history: [],
    message: "",
    tone: "info",
    pointerX: -1,
    pointerY: -1,
    summary: "",
    dealOver: false,
  };
  nextDeal(s);
  return s;
}

function nextDeal(s: State) {
  s.deal++;
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  s.columns = Array.from({ length: COLS }, () => []);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) s.columns[c].push(deck.pop()!);
  const first = deck.pop()!;
  first.faceUp = true;
  s.waste = [first];
  s.stock = deck.map((c) => ({ ...c, faceUp: false }));
  s.dealScore = 0;
  s.streak = 0;
  s.history = [];
  s.dealOver = false;
  s.message = `Deal ${s.deal} of ${DEALS}. Play a bottom card that is one rank above or below ${cardName(first)}. Aces and kings connect.`;
  s.tone = "info";
}

function remaining(s: State): number {
  return s.columns.reduce((sum, col) => sum + col.length, 0);
}

function adjacent(a: number, b: number): boolean {
  const d = Math.abs(a - b);
  return d === 1 || d === 12;
}

function wasteTop(s: State): Card {
  return s.waste[s.waste.length - 1];
}

function playable(s: State, col: number): boolean {
  const column = s.columns[col];
  if (!column.length || !s.waste.length) return false;
  return adjacent(column[column.length - 1].rank, wasteTop(s).rank);
}

function anyPlayable(s: State): boolean {
  return s.columns.some((_, i) => playable(s, i));
}

function save(s: State) {
  s.history.push({
    columns: s.columns.map((c) => c.map((card) => ({ ...card }))),
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
    score: s.score,
    dealScore: s.dealScore,
    streak: s.streak,
  });
}

function undo(s: State) {
  const prev = s.history.pop();
  if (!prev) {
    s.message = "There is nothing to undo in this deal.";
    s.tone = "warn";
    return;
  }
  if (s.dealOver) {
    s.message = "This deal has already been scored. Continue to the next deal.";
    s.tone = "warn";
    return;
  }
  s.columns = prev.columns;
  s.stock = prev.stock;
  s.waste = prev.waste;
  s.score = prev.score;
  s.dealScore = prev.dealScore;
  s.streak = prev.streak;
  s.message = "Move undone.";
  s.tone = "info";
}

function finishDeal(s: State) {
  if (s.dealOver) return;
  s.dealOver = true;
  const left = remaining(s);
  const bonus = left === 0 ? 50 : 0;
  s.score += bonus;
  s.dealScore += bonus;
  s.dealScores.push(left);
  s.cleared += COLS * ROWS - left;
  if (s.deal >= DEALS) {
    const totalLeft = s.dealScores.reduce((a, b) => a + b, 0);
    const clearedAll = s.dealScores.some((n) => n === 0);
    const good = clearedAll || totalLeft <= 30;
    s.status = good ? "won" : "over";
    s.summary = `${good ? "Round complete" : "Round finished"} • ${s.cleared} cards cleared • ${totalLeft} left • ${s.score} pts`;
    s.message = `All ${DEALS} deals are finished. You cleared ${s.cleared} cards and left ${totalLeft}. ${good ? "A strong round!" : "Clear more cards next time to win."}`;
    s.tone = good ? "good" : "warn";
    return;
  }
  s.message = left === 0 ? `Deal ${s.deal} cleared! +50 bonus. Press Next Deal.` : `Deal ${s.deal} ended with ${left} card${left === 1 ? "" : "s"} left. Press Next Deal.`;
  s.tone = left === 0 ? "good" : "info";
}

function playColumn(s: State, col: number) {
  const column = s.columns[col];
  if (!column.length) {
    s.message = "That column is empty.";
    s.tone = "warn";
    return;
  }
  const card = column[column.length - 1];
  if (!playable(s, col)) {
    s.message = `${cardName(card)} is not one rank above or below ${cardName(wasteTop(s))}. Only the bottom card of each column can be played.`;
    s.tone = "warn";
    return;
  }
  save(s);
  column.pop();
  card.faceUp = true;
  s.waste.push(card);
  s.streak++;
  const points = 10 + Math.min(s.streak - 1, 10) * 5;
  s.score += points;
  s.dealScore += points;
  s.message = `Played ${cardName(card)} for ${points} points${s.streak > 1 ? `, streak of ${s.streak}` : ""}.`;
  s.tone = "good";
  if (remaining(s) === 0 || (!s.stock.length && !anyPlayable(s))) finishDeal(s);
}

function drawStock(s: State) {
  if (!s.stock.length) {
    if (!anyPlayable(s)) finishDeal(s);
    else {
      s.message = "The stock is empty, but playable cards remain on the tableau.";
      s.tone = "warn";
    }
    return;
  }
  save(s);
  const card = s.stock.pop()!;
  card.faceUp = true;
  s.waste.push(card);
  s.streak = 0;
  s.message = `Drew ${cardName(card)}. Streak reset. ${s.stock.length} cards left in the stock.`;
  s.tone = "info";
  if (!s.stock.length && !anyPlayable(s)) finishDeal(s);
}

function colX(c: number): number {
  return 190 + c * 100;
}

const STOCK = { x: 390, y: 512, w: CW, h: CH };
const WASTE = { x: 540, y: 512, w: CW, h: CH };

function buttons(s: State): Button[] {
  const list: Button[] = [
    { id: "undo", label: "Undo", x: 720, y: 560, w: 100, h: 42, enabled: s.history.length > 0 && !s.dealOver },
    { id: "draw", label: "Draw", x: 830, y: 560, w: 100, h: 42, enabled: !s.dealOver && s.stock.length > 0, primary: !anyPlayable(s) },
  ];
  if (s.dealOver && s.status === "playing") list.push({ id: "next", label: "Next Deal", x: 720, y: 610, w: 210, h: 40, primary: true });
  if (s.status === "won" || s.status === "over") list.push({ id: "again", label: "New round", x: 720, y: 610, w: 210, h: 40, primary: true });
  return list;
}

function restartRound(s: State) {
  const status = s.status;
  s.status = status === "ready" ? "ready" : "playing";
  s.deal = 0;
  s.score = 0;
  s.dealScores = [];
  s.cleared = 0;
  s.summary = "";
  nextDeal(s);
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.id === "undo") undo(s);
    if (b.id === "draw" && s.status === "playing") drawStock(s);
    if (b.id === "next") nextDeal(s);
    if (b.id === "again") restartRound(s);
    return;
  }
  if (s.status !== "playing" || s.dealOver) return;
  if (inside(STOCK, x, y)) {
    drawStock(s);
    return;
  }
  for (let c = 0; c < COLS; c++) {
    const col = s.columns[c];
    for (let r = col.length - 1; r >= 0; r--) {
      const cx = colX(c);
      const cy = 100 + r * 62;
      const bottom = r === col.length - 1 ? cy + CH : cy + 62;
      if (x >= cx && x <= cx + CW && y >= cy && y <= bottom) {
        if (r !== col.length - 1) {
          s.message = `${cardName(col[r])} is covered. Only the bottom card of a column can be played.`;
          s.tone = "warn";
        } else playColumn(s, c);
        return;
      }
    }
  }
}

function update(s: State, input: FrameInput, dt: number) {
  void dt;
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing" && s.status !== "won" && s.status !== "over") return;
  if (input.pressed("u")) undo(s);
  if (input.pressed("d") && s.status === "playing" && !s.dealOver) drawStock(s);
  if (input.pressed("n")) {
    if (s.dealOver && s.status === "playing") nextDeal(s);
    else if (s.status === "won" || s.status === "over") restartRound(s);
  }
  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.olive, "Golf Solitaire");

  drawPanel(ctx, 34, 70, 135, 210);
  drawText(ctx, "Round", 101, 92, 14, "#f0d590", "center", 700, SERIF);
  drawText(ctx, `Deal ${Math.min(s.deal, DEALS)}/${DEALS}`, 101, 120, 15, "#fff4d6");
  s.dealScores.forEach((left, i) => drawText(ctx, `Deal ${i + 1}: ${left} left`, 101, 154 + i * 24, 13, "rgba(240,232,214,0.8)"));
  drawText(ctx, `Score ${s.score}`, 101, 250, 15, "#ffe39a");

  drawPanel(ctx, 910, 70, 136, 170);
  drawText(ctx, "Rules", 978, 92, 14, "#f0d590", "center", 700, SERIF);
  drawText(ctx, "Play ±1 rank", 978, 122, 13, "#f3ead6");
  drawText(ctx, "A ↔ K wraps", 978, 146, 13, "#f3ead6");
  drawText(ctx, "Bottom cards", 978, 170, 13, "#f3ead6");
  drawText(ctx, `Streak ${s.streak}`, 978, 208, 15, "#9ff0bf");

  for (let c = 0; c < COLS; c++) {
    const col = s.columns[c];
    const x = colX(c);
    if (!col.length) {
      drawSlot(ctx, x, 100, CW, CH, "✓");
      continue;
    }
    col.forEach((card, r) => {
      const bottom = r === col.length - 1;
      const legal = bottom && !s.dealOver && playable(s, c);
      const hover = inside({ x, y: 100 + r * 62, w: CW, h: bottom ? CH : 62 }, s.pointerX, s.pointerY);
      drawCard(ctx, card, x, 100 + r * 62, CW, CH, { legal, lift: legal && hover ? 5 : 0, dim: !bottom && false });
    });
  }

  if (s.stock.length) {
    drawPile(ctx, s.stock.length, STOCK.x, STOCK.y, CW, CH, "forest");
    if (!anyPlayable(s) && !s.dealOver) {
      ctx.save();
      ctx.strokeStyle = `rgba(246, 211, 107, ${0.5 + Math.sin(time * 4) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(STOCK.x - 4, STOCK.y - 4, CW + 8, CH + 8);
      ctx.restore();
    }
  } else drawSlot(ctx, STOCK.x, STOCK.y, CW, CH, "Empty");
  drawText(ctx, `Stock ${s.stock.length}`, STOCK.x + CW / 2, STOCK.y + CH + 16, 12, "rgba(240,232,214,0.8)");

  const top = wasteTop(s);
  if (s.waste.length > 1) drawCard(ctx, s.waste[s.waste.length - 2], WASTE.x + 5, WASTE.y - 4, CW, CH, { shadow: false, dim: true });
  if (top) drawCard(ctx, top, WASTE.x, WASTE.y, CW, CH, { highlight: true });
  drawText(ctx, "Waste", WASTE.x + CW / 2, WASTE.y + CH + 16, 12, "#f0d590");

  drawText(ctx, `${remaining(s)} tableau cards left`, 250, 590, 14, "rgba(240,232,214,0.8)", "left");
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));
  drawMessageBar(ctx, 120, 662, 840, 28, s.message, s.tone);

  if (s.status === "ready") drawBanner(ctx, W, H, "Golf Solitaire", "Clear tableau cards one rank above or below the waste card. Aces and kings wrap. Play three deals.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Fine round of golf!" : "Round complete", s.summary, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const golfSolitaire: VideoDefinition<State> = {
  slug: "golf-solitaire",
  width: W,
  height: H,
  hint: "Play bottom tableau cards one rank higher or lower than the waste card. Aces and kings connect. Play three deals and clear as many cards as possible.",
  startLabel: "Click to start Golf",
  touchButtons: [],
  mobileButtons: [
    { label: "Draw", key: "d" },
    { label: "Undo", key: "u" },
    { label: "Next deal", key: "n" },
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
      title: "Golf Solitaire",
      stats: [
        { label: "Deal", value: `${Math.min(s.deal, DEALS)}/${DEALS}` },
        { label: "Left", value: String(remaining(s)) },
        { label: "Streak", value: String(s.streak) },
        { label: "Cleared", value: String(s.cleared + (s.dealOver ? 0 : COLS * ROWS - remaining(s))) },
      ],
      message: s.message,
      summary: s.summary || `Golf Solitaire • deal ${s.deal}/${DEALS} • ${s.score} pts`,
    };
  },
};
