import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  SUIT_NAMES,
  SUIT_SYMBOLS,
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
  type Button,
  type Card,
  type Suit,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 82;
const CH = 112;
const COL_X0 = 40;
const COL_GAP = 100;
const TOP = 150;

type SuitMode = 1 | 2 | 4;

interface Snapshot {
  columns: Card[][];
  stock: Card[];
  completed: Suit[];
  moves: number;
  score: number;
}

interface Selection {
  col: number;
  index: number;
}

interface State {
  status: VideoStatus;
  mode: SuitMode;
  columns: Card[][];
  stock: Card[];
  completed: Suit[];
  selection: Selection | null;
  history: Snapshot[];
  moves: number;
  score: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  pointerX: number;
  pointerY: number;
  summary: string;
  deals: number;
  flash: number;
}

function suitsFor(mode: SuitMode): Suit[] {
  if (mode === 1) return [0];
  if (mode === 2) return [0, 1];
  return [0, 1, 2, 3];
}

function buildDeck(mode: SuitMode): Card[] {
  const suits = suitsFor(mode);
  const deck: Card[] = [];
  const copies = 8 / suits.length;
  let id = 1;
  for (let c = 0; c < copies; c++) {
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({ id: id++ + mode * 1000 + Math.floor(Math.random() * 1), rank, suit, faceUp: false, joker: false, redJoker: false });
      }
    }
  }
  // Ensure unique ids.
  deck.forEach((card, i) => {
    card.id = i + 1;
  });
  return shuffle(deck);
}

function create(): State {
  const s: State = {
    status: "ready",
    mode: 1,
    columns: [],
    stock: [],
    completed: [],
    selection: null,
    history: [],
    moves: 0,
    score: 500,
    message: "",
    tone: "info",
    pointerX: -1,
    pointerY: -1,
    summary: "",
    deals: 0,
    flash: 0,
  };
  newGame(s, 1);
  return s;
}

function newGame(s: State, mode: SuitMode) {
  s.mode = mode;
  const deck = buildDeck(mode);
  s.columns = Array.from({ length: 10 }, () => []);
  for (let i = 0; i < 54; i++) {
    const col = i % 10;
    const card = deck.pop()!;
    s.columns[col].push(card);
  }
  for (const col of s.columns) col[col.length - 1].faceUp = true;
  s.stock = deck;
  s.completed = [];
  s.selection = null;
  s.history = [];
  s.moves = 0;
  s.score = 500;
  s.deals = 0;
  if (s.status !== "ready") s.status = "playing";
  s.summary = "";
  s.message = `${mode}-suit Spider. Build down regardless of suit. Only same-suit descending runs move together.`;
  s.tone = "info";
}

function snapshot(s: State): Snapshot {
  return {
    columns: s.columns.map((col) => col.map((c) => ({ ...c }))),
    stock: s.stock.map((c) => ({ ...c })),
    completed: [...s.completed],
    moves: s.moves,
    score: s.score,
  };
}

function pushHistory(s: State) {
  s.history.push(snapshot(s));
  if (s.history.length > 300) s.history.shift();
}

function undo(s: State) {
  const prev = s.history.pop();
  if (!prev) {
    s.message = "There is nothing to undo.";
    s.tone = "warn";
    return;
  }
  s.columns = prev.columns;
  s.stock = prev.stock;
  s.completed = prev.completed;
  s.moves = prev.moves;
  s.score = prev.score;
  s.selection = null;
  if (s.status === "won" || s.status === "over") s.status = "playing";
  s.message = "Move undone.";
  s.tone = "info";
}

function isDescendingRun(col: Card[], index: number, sameSuit: boolean): boolean {
  for (let i = index; i < col.length; i++) {
    if (!col[i].faceUp) return false;
    if (i > index) {
      if (col[i].rank !== col[i - 1].rank - 1) return false;
      if (sameSuit && col[i].suit !== col[i - 1].suit) return false;
    }
  }
  return true;
}

function movable(col: Card[], index: number): boolean {
  if (index < 0 || index >= col.length) return false;
  if (!col[index].faceUp) return false;
  return isDescendingRun(col, index, true);
}

function canPlace(moving: Card, target: Card[]): boolean {
  if (!target.length) return true;
  const top = target[target.length - 1];
  return top.faceUp && top.rank === moving.rank + 1;
}

function removeCompleted(s: State) {
  for (let c = 0; c < 10; c++) {
    const col = s.columns[c];
    if (col.length < 13) continue;
    const start = col.length - 13;
    const run = col.slice(start);
    if (!run.every((card) => card.faceUp)) continue;
    if (run[0].rank !== 13 || run[12].rank !== 1) continue;
    if (!run.every((card, i) => card.suit === run[0].suit && card.rank === 13 - i)) continue;
    col.splice(start, 13);
    s.completed.push(run[0].suit);
    s.score += 100;
    s.flash = 1;
    if (col.length && !col[col.length - 1].faceUp) col[col.length - 1].faceUp = true;
    s.message = `Completed a ${SUIT_NAMES[run[0].suit]} sequence from king to ace. ${s.completed.length} of 8 sequences finished.`;
    s.tone = "good";
  }
  if (s.completed.length >= 8) {
    s.status = "won";
    s.summary = `You won • ${s.mode}-suit Spider • ${s.moves} moves • ${s.score} pts`;
    s.message = `All 8 sequences are complete. You won ${s.mode}-suit Spider!`;
    s.tone = "good";
  }
}

function flipExposed(col: Card[]) {
  if (col.length && !col[col.length - 1].faceUp) col[col.length - 1].faceUp = true;
}

function moveTo(s: State, from: Selection, targetCol: number): boolean {
  if (targetCol === from.col) return false;
  const source = s.columns[from.col];
  if (!movable(source, from.index)) return false;
  const moving = source[from.index];
  if (!canPlace(moving, s.columns[targetCol])) return false;
  pushHistory(s);
  const cards = source.splice(from.index);
  s.columns[targetCol].push(...cards);
  flipExposed(source);
  s.moves++;
  s.score = Math.max(0, s.score - 1);
  s.selection = null;
  s.message = `Moved ${cardName(moving)}${cards.length > 1 ? ` and ${cards.length - 1} more` : ""} to column ${targetCol + 1}.`;
  s.tone = "info";
  removeCompleted(s);
  checkStuck(s);
  return true;
}

function hasAnyMove(s: State): boolean {
  for (let c = 0; c < 10; c++) {
    const col = s.columns[c];
    for (let i = 0; i < col.length; i++) {
      if (!movable(col, i)) continue;
      for (let t = 0; t < 10; t++) {
        if (t === c) continue;
        if (!canPlace(col[i], s.columns[t])) continue;
        // Moving a whole column onto empty column is pointless but legal.
        if (s.columns[t].length === 0 && i === 0) continue;
        return true;
      }
    }
  }
  return false;
}

function checkStuck(s: State) {
  if (s.status !== "playing") return;
  if (hasAnyMove(s)) return;
  const canDeal = s.stock.length > 0 && s.columns.every((col) => col.length > 0);
  if (canDeal) return;
  s.status = "over";
  s.summary = `No moves left • ${s.completed.length}/8 sequences • ${s.score} pts`;
  s.message = s.stock.length > 0
    ? "No legal moves remain, and an empty column prevents dealing another row. Undo to try another line, or start a new deal."
    : "The stock is empty and no legal moves remain. Undo to try another line, or start a new deal.";
  s.tone = "warn";
}

function dealRow(s: State) {
  if (s.stock.length === 0) {
    s.message = "The stock is empty. No more rows can be dealt.";
    s.tone = "warn";
    return;
  }
  if (s.columns.some((col) => col.length === 0)) {
    s.message = "You cannot deal while a column is empty. Fill every empty column first.";
    s.tone = "warn";
    return;
  }
  pushHistory(s);
  for (let c = 0; c < 10 && s.stock.length; c++) {
    const card = s.stock.pop()!;
    card.faceUp = true;
    s.columns[c].push(card);
  }
  s.deals++;
  s.moves++;
  s.selection = null;
  s.message = `Dealt a new row from the stock. ${s.stock.length / 10} deal${s.stock.length / 10 === 1 ? "" : "s"} remain.`;
  s.tone = "info";
  removeCompleted(s);
  checkStuck(s);
}

function autoDestination(s: State, sel: Selection): number {
  const card = s.columns[sel.col][sel.index];
  let empty = -1;
  let sameSuit = -1;
  let any = -1;
  for (let t = 0; t < 10; t++) {
    if (t === sel.col) continue;
    const target = s.columns[t];
    if (!canPlace(card, target)) continue;
    if (!target.length) {
      if (empty < 0) empty = t;
      continue;
    }
    if (target[target.length - 1].suit === card.suit && sameSuit < 0) sameSuit = t;
    if (any < 0) any = t;
  }
  if (sameSuit >= 0) return sameSuit;
  if (any >= 0) return any;
  // Avoid moving to empty if the selection is the entire column.
  if (empty >= 0 && sel.index > 0) return empty;
  return -1;
}

function columnLayout(col: Card[]): { y: number; h: number }[] {
  const result: { y: number; h: number }[] = [];
  let y = TOP;
  const available = 640 - TOP - CH;
  let needed = 0;
  for (let i = 0; i < col.length - 1; i++) needed += col[i].faceUp ? 24 : 11;
  const scale = needed > available ? available / needed : 1;
  for (let i = 0; i < col.length; i++) {
    result.push({ y, h: CH });
    y += (col[i].faceUp ? 24 : 11) * scale;
  }
  return result;
}

function colX(c: number): number {
  return COL_X0 + c * COL_GAP;
}

function hitCard(s: State, x: number, y: number): Selection | null {
  for (let c = 0; c < 10; c++) {
    const cx = colX(c);
    if (x < cx || x > cx + CW) continue;
    const col = s.columns[c];
    const layout = columnLayout(col);
    for (let i = col.length - 1; i >= 0; i--) {
      const top = layout[i].y;
      const bottom = i === col.length - 1 ? top + CH : layout[i + 1].y;
      if (y >= top && y <= bottom) return { col: c, index: i };
    }
  }
  return null;
}

function hitColumn(s: State, x: number, y: number): number {
  void s;
  if (y < TOP - 10 || y > 660) return -1;
  for (let c = 0; c < 10; c++) {
    if (x >= colX(c) - 8 && x <= colX(c) + CW + 8) return c;
  }
  return -1;
}

function buttons(s: State): Button[] {
  return [
    { id: "mode1", label: "1 suit", x: 400, y: 48, w: 74, h: 38, active: s.mode === 1 },
    { id: "mode2", label: "2 suits", x: 480, y: 48, w: 74, h: 38, active: s.mode === 2 },
    { id: "mode4", label: "4 suits", x: 560, y: 48, w: 74, h: 38, active: s.mode === 4 },
    { id: "deal", label: "Deal row", x: 646, y: 48, w: 90, h: 38, primary: true, enabled: s.stock.length > 0 },
    { id: "undo", label: "Undo", x: 742, y: 48, w: 70, h: 38, enabled: s.history.length > 0 },
    { id: "new", label: "New deal", x: 818, y: 48, w: 90, h: 38 },
  ];
}

function selectOrMove(s: State, x: number, y: number) {
  const hit = hitCard(s, x, y);
  const col = hitColumn(s, x, y);

  if (s.selection) {
    const target = hit ? hit.col : col;
    if (target >= 0) {
      if (hit && hit.col === s.selection.col && hit.index === s.selection.index) {
        const dest = autoDestination(s, s.selection);
        if (dest >= 0) {
          moveTo(s, s.selection, dest);
        } else {
          s.selection = null;
          s.message = "Selection cleared. There is no legal destination for that card.";
          s.tone = "info";
        }
        return;
      }
      if (target !== s.selection.col) {
        if (moveTo(s, s.selection, target)) return;
        const moving = s.columns[s.selection.col][s.selection.index];
        const dest = s.columns[target];
        if (dest.length) {
          s.message = `${cardName(moving)} can only be placed on a card one rank higher. Column ${target + 1} ends with ${cardName(dest[dest.length - 1])}.`;
        } else {
          s.message = "That move is not allowed.";
        }
        s.tone = "warn";
        // If clicked another movable card, select it instead.
        if (hit && movable(s.columns[hit.col], hit.index)) s.selection = hit;
        return;
      }
    }
  }

  if (!hit) {
    s.selection = null;
    return;
  }
  const card = s.columns[hit.col][hit.index];
  if (!card.faceUp) {
    s.message = "Face-down cards cannot move until they are uncovered.";
    s.tone = "warn";
    return;
  }
  if (!movable(s.columns[hit.col], hit.index)) {
    s.message = `${cardName(card)} cannot move with the cards below it. A group moves only when it descends by one in the same suit.`;
    s.tone = "warn";
    s.selection = null;
    return;
  }
  s.selection = hit;
  s.message = `Selected ${cardName(card)}${s.columns[hit.col].length - hit.index > 1 ? ` with ${s.columns[hit.col].length - hit.index - 1} card(s) below` : ""}. Click a destination column, or click it again to move automatically.`;
  s.tone = "turn";
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.id === "mode1" || b.id === "mode2" || b.id === "mode4") {
      newGame(s, Number(b.id.slice(4)) as SuitMode);
      return;
    }
    if (b.id === "new") {
      newGame(s, s.mode);
      return;
    }
    if (b.id === "undo") undo(s);
    if (b.id === "deal") dealRow(s);
    return;
  }
  if (inside({ x: 930, y: 36, w: 120, h: 100 }, x, y)) {
    dealRow(s);
    return;
  }
  if (s.status !== "playing") return;
  selectOrMove(s, x, y);
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  s.flash = Math.max(0, s.flash - dt);
  if (s.status !== "playing" && s.status !== "over" && s.status !== "won") return;
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (s.status === "playing" && input.pressed("d")) dealRow(s);
  const click = readClick(input);
  if (!click) return;
  if (click.dragged && s.status === "playing") {
    const from = hitCard(s, click.sx, click.sy);
    const target = hitColumn(s, click.x, click.y);
    const b = hitButton(buttons(s), click.x, click.y);
    if (!b && from && target >= 0 && movable(s.columns[from.col], from.index)) {
      if (!moveTo(s, from, target)) {
        s.message = "That sequence cannot be placed there. Build down by one rank; suit does not need to match for placement.";
        s.tone = "warn";
      }
      return;
    }
  }
  handleClick(s, click.x, click.y);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  void time;
  drawFelt(ctx, W, H, THEMES.club, "Spider Solitaire");

  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  // Stock
  const piles = Math.ceil(s.stock.length / 10);
  if (piles === 0) drawSlot(ctx, 990, 42, 56, 78, "Stock");
  for (let i = 0; i < piles; i++) {
    drawPile(ctx, 10, 990 - i * 10, 42, 56, 78, "burgundy");
  }
  drawText(ctx, `${piles} deal${piles === 1 ? "" : "s"}`, 1010, 132, 11, "rgba(240,232,214,0.75)");

  // Completed sequences
  drawText(ctx, `Completed ${s.completed.length}/8`, 40, 126, 13, "#f0d590", "left", 700);
  for (let i = 0; i < 8; i++) {
    const x = 146 + i * 30;
    if (i < s.completed.length) {
      const suit = s.completed[i];
      drawCard(ctx, { id: -i, rank: 13, suit, faceUp: true, joker: false, redJoker: false }, x, 100, 36, 44);
    } else {
      drawSlot(ctx, x, 100, 36, 44);
    }
  }
  drawText(ctx, `${s.mode === 1 ? SUIT_SYMBOLS[0] + " spades only" : s.mode === 2 ? "♠ and ♥" : "♠ ♥ ♦ ♣"}`, 900, 132, 13, "rgba(240,232,214,0.75)", "right");

  const sel = s.selection;
  const movingCard = sel ? s.columns[sel.col][sel.index] : null;
  for (let c = 0; c < 10; c++) {
    const x = colX(c);
    const col = s.columns[c];
    const legalTarget = movingCard && sel && sel.col !== c && canPlace(movingCard, col);
    if (!col.length) {
      drawSlot(ctx, x, TOP, CW, CH, "K", legalTarget ? "legal" : "none");
      continue;
    }
    if (legalTarget) {
      drawSlot(ctx, x - 4, TOP - 4, CW + 8, Math.min(500, columnLayout(col)[col.length - 1].y - TOP + CH + 8), "", "legal");
    }
    const layout = columnLayout(col);
    col.forEach((card, i) => {
      const selected = !!sel && sel.col === c && i >= sel.index;
      const canMove = card.faceUp && movable(col, i);
      drawCard(ctx, card, x, layout[i].y, CW, CH, {
        selected,
        back: "burgundy",
        glow: !selected && canMove && i === col.length - 1 && false ? "#7ee0a8" : undefined,
      });
    });
  }

  drawMessageBar(ctx, 40, 654, 1000, 34, s.message, s.tone);

  if (s.status === "ready") drawBanner(ctx, W, H, "Spider Solitaire", "Choose 1, 2, or 4 suits. Complete eight king-to-ace sequences of one suit.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Spider cleared!" : "No moves left", `${s.summary}. Choose a suit button or New deal to play again.`, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const spiderSolitaire: VideoDefinition<State> = {
  slug: "spider-solitaire",
  width: W,
  height: H,
  hint: "Build descending columns and assemble same-suit runs from king to ace. Choose 1, 2, or 4 suits. Complete all 8 sequences to win.",
  startLabel: "Click to start Spider",
  touchButtons: [],
  mobileButtons: [
    { label: "Deal", key: "d" },
    { label: "Undo", key: "u" },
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
      title: "Spider Solitaire",
      stats: [
        { label: "Suits", value: String(s.mode) },
        { label: "Sequences", value: `${s.completed.length}/8` },
        { label: "Moves", value: String(s.moves) },
        { label: "Stock", value: String(s.stock.length / 10) },
      ],
      message: s.message,
      summary: s.summary || `Spider Solitaire • ${s.completed.length}/8 sequences • ${s.score} pts`,
    };
  },
};

void drawPanel;
