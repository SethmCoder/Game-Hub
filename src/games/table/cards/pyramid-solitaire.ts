import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  RANK_LABELS,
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
const CW = 68;
const CH = 94;
const MAX_REDEALS = 2;

type Source = { kind: "pyramid"; index: number } | { kind: "waste" };

interface PyramidCard {
  card: Card;
  removed: boolean;
  row: number;
  col: number;
}

interface Snapshot {
  pyramid: PyramidCard[];
  stock: Card[];
  waste: Card[];
  redeals: number;
  score: number;
  moves: number;
}

interface State {
  status: VideoStatus;
  pyramid: PyramidCard[];
  stock: Card[];
  waste: Card[];
  redeals: number;
  selection: Source | null;
  score: number;
  moves: number;
  history: Snapshot[];
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  pointerX: number;
  pointerY: number;
  summary: string;
  dealNumber: number;
}

function create(): State {
  const s: State = {
    status: "ready",
    pyramid: [],
    stock: [],
    waste: [],
    redeals: 0,
    selection: null,
    score: 0,
    moves: 0,
    history: [],
    message: "",
    tone: "info",
    pointerX: -1,
    pointerY: -1,
    summary: "",
    dealNumber: 0,
  };
  deal(s);
  return s;
}

function deal(s: State) {
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  s.pyramid = [];
  let index = 0;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col <= row; col++) {
      s.pyramid.push({ card: deck[index++], removed: false, row, col });
    }
  }
  s.stock = deck.slice(28).map((c) => ({ ...c, faceUp: false }));
  s.waste = [];
  s.redeals = 0;
  s.selection = null;
  s.score = 0;
  s.moves = 0;
  s.history = [];
  s.dealNumber++;
  s.summary = "";
  if (s.status !== "ready") s.status = "playing";
  s.message = "Remove pairs that total 13. Kings are removed alone. Aces count as 1, jacks 11, queens 12.";
  s.tone = "info";
}

function save(s: State) {
  s.history.push({
    pyramid: s.pyramid.map((p) => ({ ...p, card: { ...p.card } })),
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
    redeals: s.redeals,
    score: s.score,
    moves: s.moves,
  });
}

function undo(s: State) {
  const prev = s.history.pop();
  if (!prev) {
    s.message = "There is nothing to undo.";
    s.tone = "warn";
    return;
  }
  s.pyramid = prev.pyramid;
  s.stock = prev.stock;
  s.waste = prev.waste;
  s.redeals = prev.redeals;
  s.score = prev.score;
  s.moves = prev.moves;
  s.selection = null;
  if (s.status === "won" || s.status === "over") s.status = "playing";
  s.summary = "";
  s.message = "Move undone.";
  s.tone = "info";
}

function pyramidIndex(row: number, col: number): number {
  return (row * (row + 1)) / 2 + col;
}

function isExposed(s: State, index: number): boolean {
  const p = s.pyramid[index];
  if (!p || p.removed) return false;
  if (p.row === 6) return true;
  const left = s.pyramid[pyramidIndex(p.row + 1, p.col)];
  const right = s.pyramid[pyramidIndex(p.row + 1, p.col + 1)];
  return left.removed && right.removed;
}

function cardAt(s: State, source: Source): Card | null {
  if (source.kind === "waste") return s.waste.length ? s.waste[s.waste.length - 1] : null;
  return s.pyramid[source.index]?.card ?? null;
}

function sameSource(a: Source, b: Source): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "pyramid" && b.kind === "pyramid") return a.index === b.index;
  return true;
}

function removeSource(s: State, source: Source) {
  if (source.kind === "waste") s.waste.pop();
  else s.pyramid[source.index].removed = true;
}

function remainingPyramid(s: State): number {
  return s.pyramid.filter((p) => !p.removed).length;
}

function checkEnd(s: State) {
  if (remainingPyramid(s) === 0) {
    s.status = "won";
    s.score += 100 + (MAX_REDEALS - s.redeals) * 25;
    s.summary = `You won • pyramid cleared • ${s.score} pts`;
    s.message = "The pyramid is clear. You win!";
    s.tone = "good";
    return;
  }
  if (hasMove(s)) return;
  if (s.stock.length > 0) return;
  if (s.redeals < MAX_REDEALS && s.waste.length > 0) return;
  s.status = "over";
  s.summary = `Pyramid blocked • ${remainingPyramid(s)} cards left • ${s.score} pts`;
  s.message = `No pairs remain and the redeals are used. ${remainingPyramid(s)} pyramid cards are left.`;
  s.tone = "warn";
}

function availableSources(s: State): Source[] {
  const list: Source[] = [];
  s.pyramid.forEach((_, i) => {
    if (isExposed(s, i)) list.push({ kind: "pyramid", index: i });
  });
  if (s.waste.length) list.push({ kind: "waste" });
  return list;
}

function hasMove(s: State): boolean {
  const sources = availableSources(s);
  for (const src of sources) {
    const card = cardAt(s, src)!;
    if (card.rank === 13 && src.kind === "pyramid") return true;
    if (card.rank === 13 && src.kind === "waste") {
      // Waste kings can be removed alone in this version.
      return true;
    }
  }
  for (let i = 0; i < sources.length; i++) {
    for (let j = i + 1; j < sources.length; j++) {
      const a = cardAt(s, sources[i])!;
      const b = cardAt(s, sources[j])!;
      if (a.rank + b.rank === 13) {
        // At least one must be in pyramid to make progress? Waste-only pairs aren't used; require pyramid involvement.
        if (sources[i].kind === "pyramid" || sources[j].kind === "pyramid") return true;
      }
    }
  }
  return false;
}

function finishRemoval(s: State, text: string, points: number) {
  s.moves++;
  s.score += points;
  s.selection = null;
  s.message = text;
  s.tone = "good";
  checkEnd(s);
}

function choose(s: State, source: Source) {
  const card = cardAt(s, source);
  if (!card) return;
  if (source.kind === "pyramid" && !isExposed(s, source.index)) {
    s.message = `${cardName(card)} is covered by the cards below it. Uncover it before removing it.`;
    s.tone = "warn";
    return;
  }
  if (card.rank === 13) {
    save(s);
    removeSource(s, source);
    finishRemoval(s, `Removed the king ${cardName(card)} on its own.`, 10);
    return;
  }
  if (s.selection && sameSource(s.selection, source)) {
    s.selection = null;
    s.message = "Selection cleared.";
    s.tone = "info";
    return;
  }
  if (s.selection) {
    const first = cardAt(s, s.selection);
    if (first && first.rank + card.rank === 13) {
      if (s.selection.kind === "waste" && source.kind === "waste") {
        s.message = "Pair a waste card with a pyramid card.";
        s.tone = "warn";
        return;
      }
      save(s);
      const a = s.selection;
      removeSource(s, a);
      removeSource(s, source);
      finishRemoval(s, `Removed ${cardName(first)} and ${cardName(card)}: ${first.rank} + ${card.rank} = 13.`, 10 + (a.kind === "pyramid" && source.kind === "pyramid" ? 5 : 0));
      return;
    }
    if (first) {
      s.message = `${cardName(first)} (${first.rank}) and ${cardName(card)} (${card.rank}) total ${first.rank + card.rank}. Pairs must total 13.`;
      s.tone = "warn";
    }
    s.selection = source;
    return;
  }
  s.selection = source;
  const needed = 13 - card.rank;
  s.message = `Selected ${cardName(card)}. Pair it with a ${RANK_LABELS[needed]}, which makes 13.`;
  s.tone = "turn";
}

function drawStock(s: State) {
  if (s.stock.length) {
    save(s);
    const card = s.stock.pop()!;
    card.faceUp = true;
    s.waste.push(card);
    s.selection = null;
    s.message = `Turned ${cardName(card)} onto the waste pile. ${s.stock.length} cards remain in the stock.`;
    s.tone = "info";
    checkEnd(s);
    return;
  }
  if (s.redeals < MAX_REDEALS && s.waste.length) {
    save(s);
    s.stock = s.waste.reverse().map((c) => ({ ...c, faceUp: false }));
    s.waste = [];
    s.redeals++;
    s.selection = null;
    s.message = `Redealt the waste pile. ${MAX_REDEALS - s.redeals} redeal${MAX_REDEALS - s.redeals === 1 ? "" : "s"} left.`;
    s.tone = "info";
    checkEnd(s);
    return;
  }
  s.message = s.redeals >= MAX_REDEALS ? "No redeals remain." : "The stock and waste are empty.";
  s.tone = "warn";
  checkEnd(s);
}

function cardPos(p: PyramidCard): { x: number; y: number } {
  const spacingX = CW + 8;
  const spacingY = 52;
  const center = 540;
  const rowWidth = (p.row + 1) * spacingX;
  return {
    x: center - rowWidth / 2 + p.col * spacingX + 4,
    y: 58 + p.row * spacingY,
  };
}

const STOCK = { x: 380, y: 520, w: CW, h: CH };
const WASTE = { x: 480, y: 520, w: CW, h: CH };

function buttons(s: State): Button[] {
  return [
    { id: "undo", label: "Undo", x: 760, y: 540, w: 100, h: 42, enabled: s.history.length > 0 },
    {
      id: "redeal",
      label: s.stock.length ? "Draw" : `Redeal (${MAX_REDEALS - s.redeals})`,
      x: 870,
      y: 540,
      w: 130,
      h: 42,
      primary: true,
      enabled: s.stock.length > 0 || (s.redeals < MAX_REDEALS && s.waste.length > 0),
    },
    { id: "new", label: "New deal", x: 760, y: 592, w: 240, h: 38 },
  ];
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.id === "undo") undo(s);
    else if (b.id === "new") deal(s);
    else if (b.id === "redeal") {
      if (s.status === "playing") drawStock(s);
    }
    return;
  }
  if (s.status !== "playing") return;
  if (inside(STOCK, x, y)) {
    drawStock(s);
    return;
  }
  if (inside(WASTE, x, y)) {
    if (s.waste.length) choose(s, { kind: "waste" });
    else {
      s.message = "The waste pile is empty. Draw from the stock.";
      s.tone = "warn";
    }
    return;
  }
  for (let i = s.pyramid.length - 1; i >= 0; i--) {
    const p = s.pyramid[i];
    if (p.removed) continue;
    const pos = cardPos(p);
    if (inside({ x: pos.x, y: pos.y, w: CW, h: CH }, x, y)) {
      choose(s, { kind: "pyramid", index: i });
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

function isSelected(sel: Source | null, source: Source): boolean {
  return !!sel && sameSource(sel, source);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.plum, "Pyramid Solitaire");

  drawPanel(ctx, 36, 60, 220, 170);
  drawText(ctx, "Pair values", 146, 82, 15, "#f0d590", "center", 700, SERIF);
  const pairs = ["A + Q", "2 + J", "3 + 10", "4 + 9", "5 + 8", "6 + 7", "K alone"];
  pairs.forEach((line, i) => drawText(ctx, line, 146, 108 + i * 17, 13, "#f3ead6"));

  drawPanel(ctx, 824, 60, 220, 150);
  drawText(ctx, "Pyramid left", 934, 84, 13, "rgba(240,232,214,0.7)");
  drawText(ctx, String(remainingPyramid(s)), 934, 118, 34, "#fff4d6", "center", 700, SERIF);
  drawText(ctx, `Redeals left: ${MAX_REDEALS - s.redeals}`, 934, 154, 14, "#f0d590");
  drawText(ctx, `Score ${s.score}`, 934, 184, 14, "#f3ead6");

  const selectedCard = s.selection ? cardAt(s, s.selection) : null;
  // Draw top rows first so lower rows overlap them.
  s.pyramid.forEach((p, i) => {
    if (p.removed) return;
    const pos = cardPos(p);
    const exposed = isExposed(s, i);
    const selected = isSelected(s.selection, { kind: "pyramid", index: i });
    let legal = false;
    if (exposed && !selected) {
      if (p.card.rank === 13) legal = true;
      else if (selectedCard && selectedCard.rank + p.card.rank === 13) legal = true;
    }
    drawCard(ctx, p.card, pos.x, pos.y, CW, CH, {
      selected,
      legal,
      dim: !exposed,
      lift: exposed && inside({ x: pos.x, y: pos.y, w: CW, h: CH }, s.pointerX, s.pointerY) ? 3 : 0,
    });
  });

  if (s.stock.length) {
    drawPile(ctx, s.stock.length, STOCK.x, STOCK.y, CW, CH, "navy");
    ctx.save();
    ctx.strokeStyle = `rgba(246, 211, 107, ${0.35 + Math.sin(time * 3) * 0.15})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(STOCK.x - 3, STOCK.y - 3, CW + 6, CH + 6);
    ctx.restore();
  } else {
    drawSlot(ctx, STOCK.x, STOCK.y, CW, CH, s.redeals < MAX_REDEALS ? "Redeal" : "", s.redeals < MAX_REDEALS && s.waste.length ? "legal" : "none");
  }
  drawText(ctx, `Stock ${s.stock.length}`, STOCK.x + CW / 2, STOCK.y + CH + 14, 12, "rgba(240,232,214,0.8)");

  if (s.waste.length > 1) drawCard(ctx, s.waste[s.waste.length - 2], WASTE.x - 5, WASTE.y - 3, CW, CH, { shadow: false });
  const wasteTop = s.waste[s.waste.length - 1];
  if (wasteTop) {
    const legal = !!selectedCard && s.selection?.kind === "pyramid" && (selectedCard.rank + wasteTop.rank === 13 || wasteTop.rank === 13);
    drawCard(ctx, wasteTop, WASTE.x, WASTE.y, CW, CH, {
      selected: isSelected(s.selection, { kind: "waste" }),
      legal: legal || (!selectedCard && wasteTop.rank === 13),
    });
  } else drawSlot(ctx, WASTE.x, WASTE.y, CW, CH, "Waste");
  drawText(ctx, "Waste", WASTE.x + CW / 2, WASTE.y + CH + 14, 12, "rgba(240,232,214,0.8)");

  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));
  drawMessageBar(ctx, 120, 650, 840, 36, s.message, s.tone);

  if (s.status === "ready") drawBanner(ctx, W, H, "Pyramid Solitaire", "Clear the pyramid by removing pairs that add up to 13. Kings leave by themselves.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Pyramid cleared!" : "No moves remain", `${s.summary}. Press New deal to play again.`, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const pyramidSolitaire: VideoDefinition<State> = {
  slug: "pyramid-solitaire",
  width: W,
  height: H,
  hint: "Remove exposed pairs totaling 13, and remove kings alone. Use the stock and waste, with two redeals. Clear the pyramid to win.",
  startLabel: "Click to start Pyramid",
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
      title: "Pyramid Solitaire",
      stats: [
        { label: "Left", value: String(remainingPyramid(s)) },
        { label: "Stock", value: String(s.stock.length) },
        { label: "Redeals", value: String(MAX_REDEALS - s.redeals) },
      ],
      message: s.message,
      summary: s.summary || `Pyramid Solitaire • ${remainingPyramid(s)} cards left • ${s.score} pts`,
    };
  },
};
