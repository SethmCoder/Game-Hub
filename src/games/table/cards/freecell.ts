import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  SUIT_SYMBOLS,
  THEMES,
  cardName,
  drawBanner,
  drawButton,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawSlot,
  drawText,
  hitButton,
  inside,
  isRed,
  readClick,
  roundRectPath,
  SERIF,
  type Button,
  type Card,
  type Suit,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 84;
const CH = 116;
const COL_GAP = 112;
const COL_X0 = (W - (7 * COL_GAP + CW)) / 2;
const COL_TOP = 214;
const TOP_Y = 62;

type Location =
  | { kind: "tableau"; col: number; index: number }
  | { kind: "free"; index: number }
  | { kind: "foundation"; index: number };

interface Snapshot {
  tableau: Card[][];
  free: (Card | null)[];
  foundations: Card[][];
  moves: number;
}

interface State {
  status: VideoStatus;
  dealNumber: number;
  tableau: Card[][];
  free: (Card | null)[];
  foundations: Card[][];
  selection: Location | null;
  history: Snapshot[];
  moves: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  pointerX: number;
  pointerY: number;
  summary: string;
}

/** Microsoft FreeCell shuffle for a numbered deal. */
export function microsoftDeal(dealNumber: number): Card[] {
  let seed = dealNumber;
  const rand = () => {
    seed = (seed * 214013 + 2531011) & 0x7fffffff;
    return (seed >> 16) & 0x7fff;
  };
  const deck: number[] = [];
  for (let i = 0; i < 52; i++) deck.push(i);
  const order: number[] = [];
  for (let i = 52; i > 0; i--) {
    const j = rand() % i;
    order.push(deck[j]);
    deck[j] = deck[i - 1];
  }
  // Microsoft numbering: value = rank * 4 + suit, suits clubs, diamonds, hearts, spades.
  const suitMap: Suit[] = [3, 2, 1, 0];
  return order.map((v, i) => ({
    id: i + 1,
    rank: Math.floor(v / 4) + 1,
    suit: suitMap[v % 4],
    faceUp: true,
    joker: false,
    redJoker: false,
  }));
}

function create(): State {
  const s: State = {
    status: "ready",
    dealNumber: 1,
    tableau: [],
    free: [null, null, null, null],
    foundations: [[], [], [], []],
    selection: null,
    history: [],
    moves: 0,
    message: "",
    tone: "info",
    pointerX: -1,
    pointerY: -1,
    summary: "",
  };
  startDeal(s, 1 + Math.floor(Math.random() * 32000));
  return s;
}

function startDeal(s: State, number: number) {
  s.dealNumber = Math.max(1, Math.min(1000000, Math.floor(number)));
  const cards = microsoftDeal(s.dealNumber);
  s.tableau = Array.from({ length: 8 }, () => []);
  cards.forEach((card, i) => s.tableau[i % 8].push(card));
  s.free = [null, null, null, null];
  s.foundations = [[], [], [], []];
  s.selection = null;
  s.history = [];
  s.moves = 0;
  s.summary = "";
  if (s.status !== "ready") s.status = "playing";
  s.message = `Deal #${s.dealNumber}. Build tableau down in alternating colors. Move all cards to the foundations to win.`;
  s.tone = "info";
}

function cloneState(s: State): Snapshot {
  return {
    tableau: s.tableau.map((col) => col.map((c) => ({ ...c }))),
    free: s.free.map((c) => (c ? { ...c } : null)),
    foundations: s.foundations.map((f) => f.map((c) => ({ ...c }))),
    moves: s.moves,
  };
}

function save(s: State) {
  s.history.push(cloneState(s));
  if (s.history.length > 500) s.history.shift();
}

function undo(s: State) {
  const prev = s.history.pop();
  if (!prev) {
    s.message = "There is nothing to undo.";
    s.tone = "warn";
    return;
  }
  s.tableau = prev.tableau;
  s.free = prev.free;
  s.foundations = prev.foundations;
  s.moves = prev.moves;
  s.selection = null;
  if (s.status === "won" || s.status === "over") s.status = "playing";
  s.summary = "";
  s.message = "Move undone.";
  s.tone = "info";
}

function foundationCount(s: State): number {
  return s.foundations.reduce((sum, f) => sum + f.length, 0);
}

function canFoundation(s: State, card: Card, index: number): boolean {
  const pile = s.foundations[index];
  if (!pile.length) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

function tableauFits(card: Card, col: Card[]): boolean {
  if (!col.length) return true;
  const top = col[col.length - 1];
  return top.rank === card.rank + 1 && isRed(top) !== isRed(card);
}

function validSequence(cards: Card[]): boolean {
  for (let i = 1; i < cards.length; i++) {
    if (cards[i].rank !== cards[i - 1].rank - 1) return false;
    if (isRed(cards[i]) === isRed(cards[i - 1])) return false;
  }
  return true;
}

function supermoveLimit(s: State, toEmptyColumn: boolean, sourceCol: number): number {
  const freeEmpty = s.free.filter((c) => c === null).length;
  let emptyCols = s.tableau.filter((col, i) => col.length === 0 && i !== sourceCol).length;
  if (toEmptyColumn && emptyCols > 0) emptyCols -= 1;
  return (freeEmpty + 1) * Math.pow(2, emptyCols);
}

function selectedCards(s: State): Card[] {
  const sel = s.selection;
  if (!sel) return [];
  if (sel.kind === "tableau") return s.tableau[sel.col].slice(sel.index);
  if (sel.kind === "free") {
    const c = s.free[sel.index];
    return c ? [c] : [];
  }
  const pile = s.foundations[sel.index];
  return pile.length ? [pile[pile.length - 1]] : [];
}

function removeSelected(s: State) {
  const sel = s.selection!;
  if (sel.kind === "tableau") s.tableau[sel.col].splice(sel.index);
  else if (sel.kind === "free") s.free[sel.index] = null;
  else s.foundations[sel.index].pop();
}

function hasLegalMove(s: State): boolean {
  const sources: { card: Card; col: number }[] = [];
  s.tableau.forEach((col, c) => {
    for (let i = 0; i < col.length; i++) {
      if (validSequence(col.slice(i))) sources.push({ card: col[i], col: c });
    }
  });
  for (const col of s.tableau) {
    if (!col.length) continue;
    const top = col[col.length - 1];
    if (s.foundations.some((_, f) => canFoundation(s, top, f))) return true;
  }
  for (const card of s.free) {
    if (!card) continue;
    sources.push({ card, col: -1 });
    if (s.foundations.some((_, f) => canFoundation(s, card, f))) return true;
  }
  if (s.free.some((c) => c === null) && s.tableau.some((col) => col.length > 0)) return true;
  for (const src of sources) {
    for (let t = 0; t < 8; t++) {
      if (t === src.col) continue;
      const target = s.tableau[t];
      if (!tableauFits(src.card, target)) continue;
      if (target.length === 0 && src.col >= 0) {
        const col = s.tableau[src.col];
        const index = col.findIndex((c) => c.id === src.card.id);
        if (index === 0) continue;
      }
      const count = src.col >= 0 ? s.tableau[src.col].length - s.tableau[src.col].findIndex((c) => c.id === src.card.id) : 1;
      if (count <= supermoveLimit(s, target.length === 0, src.col)) return true;
    }
  }
  return false;
}

function checkStuck(s: State) {
  if (s.status !== "playing") return;
  if (foundationCount(s) === 52) return;
  if (hasLegalMove(s)) return;
  s.status = "over";
  s.summary = `No moves left • FreeCell deal #${s.dealNumber} • ${foundationCount(s)}/52 on foundations`;
  s.message = "No legal moves remain. Undo to try another line, restart this deal, or choose a new deal.";
  s.tone = "warn";
}

function checkWin(s: State) {
  if (foundationCount(s) === 52) {
    s.status = "won";
    s.summary = `You won • FreeCell deal #${s.dealNumber} • ${s.moves} moves`;
    s.message = `All 52 cards are on the foundations. Deal #${s.dealNumber} is solved in ${s.moves} moves.`;
    s.tone = "good";
  }
}

function tryMoveToTableau(s: State, col: number): boolean {
  const cards = selectedCards(s);
  const sel = s.selection;
  if (!sel || !cards.length) return false;
  if (sel.kind === "tableau" && sel.col === col) {
    s.selection = null;
    return true;
  }
  if (!validSequence(cards)) {
    s.message = "Only a descending sequence of alternating colors can move together.";
    s.tone = "warn";
    return false;
  }
  const target = s.tableau[col];
  if (!tableauFits(cards[0], target)) {
    s.message = target.length
      ? `${cardName(cards[0])} must go on a card one rank higher of the opposite color. Column ${col + 1} ends with ${cardName(target[target.length - 1])}.`
      : "That card cannot move there.";
    s.tone = "warn";
    return false;
  }
  const sourceCol = sel.kind === "tableau" ? sel.col : -1;
  const limit = supermoveLimit(s, target.length === 0, sourceCol);
  if (cards.length > limit) {
    s.message = `You can move at most ${limit} card${limit === 1 ? "" : "s"} together with the current free cells and empty columns. This sequence has ${cards.length}.`;
    s.tone = "warn";
    return false;
  }
  save(s);
  removeSelected(s);
  target.push(...cards);
  s.moves++;
  s.selection = null;
  s.message = `Moved ${cardName(cards[0])}${cards.length > 1 ? ` and ${cards.length - 1} more` : ""} to column ${col + 1}.`;
  s.tone = "info";
  autoFoundationSafe(s);
  checkStuck(s);
  return true;
}

function tryMoveToFree(s: State, index: number): boolean {
  const cards = selectedCards(s);
  const sel = s.selection;
  if (!sel || !cards.length) return false;
  if (sel.kind === "free" && sel.index === index) {
    s.selection = null;
    return true;
  }
  if (cards.length !== 1) {
    s.message = "A free cell holds only one card.";
    s.tone = "warn";
    return false;
  }
  if (s.free[index]) {
    // If occupied, try selecting that card instead? It's a destination; occupied means swap not allowed.
    s.message = "That free cell is occupied. Each free cell holds one card.";
    s.tone = "warn";
    s.selection = { kind: "free", index };
    return false;
  }
  save(s);
  removeSelected(s);
  s.free[index] = cards[0];
  s.moves++;
  s.selection = null;
  s.message = `Placed ${cardName(cards[0])} in a free cell.`;
  s.tone = "info";
  checkStuck(s);
  return true;
}

function tryMoveToFoundation(s: State, index: number): boolean {
  const cards = selectedCards(s);
  if (!cards.length || !s.selection) return false;
  if (cards.length !== 1) {
    s.message = "Only one card at a time can move to a foundation.";
    s.tone = "warn";
    return false;
  }
  const card = cards[0];
  let target = index;
  if (!canFoundation(s, card, target)) {
    const alternative = s.foundations.findIndex((_, i) => canFoundation(s, card, i));
    if (alternative >= 0 && !s.foundations[index].length) target = alternative;
    else {
      s.message = `${cardName(card)} cannot go on that foundation. Foundations build up by suit from ace to king.`;
      s.tone = "warn";
      return false;
    }
  }
  save(s);
  removeSelected(s);
  s.foundations[target].push(card);
  s.moves++;
  s.selection = null;
  s.message = `Moved ${cardName(card)} to its foundation.`;
  s.tone = "info";
  checkWin(s);
  if (s.status === "playing") autoFoundationSafe(s);
  checkStuck(s);
  return true;
}

function safeToFoundation(s: State, card: Card): boolean {
  if (card.rank <= 2) return true;
  // Safe if both opposite-color foundations have reached rank - 1.
  const opposite = s.foundations.filter((f) => {
    if (!f.length) return isRed(card) ? false : true;
    return isRed(f[0]) !== isRed(card);
  });
  const minOpp = Math.min(
    ...[0, 1, 2, 3]
      .filter((suit) => (suit === 1 || suit === 2) !== isRed(card))
      .map((suit) => {
        const f = s.foundations.find((pile) => pile.length && pile[0].suit === suit);
        return f ? f[f.length - 1].rank : 0;
      })
  );
  void opposite;
  return minOpp >= card.rank - 1;
}

function autoFoundationSafe(s: State) {
  let moved = true;
  while (moved && s.status === "playing") {
    moved = false;
    const candidates: { card: Card; from: () => void }[] = [];
    s.tableau.forEach((col) => {
      if (col.length) candidates.push({ card: col[col.length - 1], from: () => col.pop() });
    });
    s.free.forEach((card, i) => {
      if (card) candidates.push({ card, from: () => (s.free[i] = null) });
    });
    for (const cand of candidates) {
      const f = s.foundations.findIndex((_, i) => canFoundation(s, cand.card, i));
      if (f >= 0 && safeToFoundation(s, cand.card)) {
        cand.from();
        s.foundations[f].push(cand.card);
        moved = true;
        break;
      }
    }
  }
  checkWin(s);
}

function sendToFoundation(s: State) {
  let count = 0;
  let moved = true;
  save(s);
  while (moved) {
    moved = false;
    const sources: { card: Card; remove: () => void }[] = [];
    for (const col of s.tableau) if (col.length) sources.push({ card: col[col.length - 1], remove: () => col.pop() });
    s.free.forEach((card, i) => {
      if (card) sources.push({ card, remove: () => (s.free[i] = null) });
    });
    for (const src of sources) {
      const f = s.foundations.findIndex((_, i) => canFoundation(s, src.card, i));
      if (f >= 0) {
        src.remove();
        s.foundations[f].push(src.card);
        count++;
        moved = true;
        break;
      }
    }
  }
  if (!count) {
    s.history.pop();
    s.message = "No cards can currently move to the foundations.";
    s.tone = "warn";
    return;
  }
  s.moves += count;
  s.selection = null;
  s.message = `Sent ${count} card${count === 1 ? "" : "s"} to the foundations.`;
  s.tone = "good";
  checkWin(s);
  checkStuck(s);
}

function colX(i: number): number {
  return COL_X0 + i * COL_GAP;
}

function freeRect(i: number) {
  return { x: 48 + i * (CW + 12), y: TOP_Y, w: CW, h: CH };
}

function foundationRect(i: number) {
  return { x: W - 48 - (4 - i) * (CW + 12) + 12, y: TOP_Y, w: CW, h: CH };
}

function columnSpacing(col: Card[]): number {
  if (col.length <= 1) return 28;
  const available = 630 - COL_TOP - CH;
  return Math.min(28, available / (col.length - 1));
}

function locate(s: State, x: number, y: number): { loc: Location | null; area: "tableau" | "free" | "foundation" | null; index: number } {
  for (let i = 0; i < 4; i++) {
    if (inside(freeRect(i), x, y, 3)) return { loc: s.free[i] ? { kind: "free", index: i } : null, area: "free", index: i };
    if (inside(foundationRect(i), x, y, 3)) return { loc: s.foundations[i].length ? { kind: "foundation", index: i } : null, area: "foundation", index: i };
  }
  for (let c = 0; c < 8; c++) {
    const cx = colX(c);
    if (x < cx - 6 || x > cx + CW + 6 || y < COL_TOP - 6 || y > 640) continue;
    const col = s.tableau[c];
    if (!col.length) return { loc: null, area: "tableau", index: c };
    const gap = columnSpacing(col);
    let index = Math.floor((y - COL_TOP) / gap);
    index = Math.max(0, Math.min(col.length - 1, index));
    if (y > COL_TOP + (col.length - 1) * gap + CH) return { loc: { kind: "tableau", col: c, index: col.length - 1 }, area: "tableau", index: c };
    return { loc: { kind: "tableau", col: c, index }, area: "tableau", index: c };
  }
  return { loc: null, area: null, index: -1 };
}

function selectLocation(s: State, loc: Location) {
  if (loc.kind === "tableau") {
    const cards = s.tableau[loc.col].slice(loc.index);
    if (!validSequence(cards)) {
      // Select only the bottom card if sequence invalid? Explain.
      s.message = `${cardName(cards[0])} and the cards below it are not a descending alternating-color sequence, so they cannot move together. Select a lower card.`;
      s.tone = "warn";
      s.selection = null;
      return;
    }
  }
  if (loc.kind === "foundation") {
    s.message = "Cards on foundations stay there. Choose a tableau or free-cell card to move.";
    s.tone = "warn";
    return;
  }
  s.selection = loc;
  const cards = selectedCards(s);
  s.message = `Selected ${cardName(cards[0])}${cards.length > 1 ? ` with ${cards.length - 1} card(s)` : ""}. Click a column, free cell, or foundation. Click it again to send it to a foundation if legal.`;
  s.tone = "turn";
}

function clickAt(s: State, x: number, y: number) {
  const hit = locate(s, x, y);
  if (s.selection) {
    const cards = selectedCards(s);
    const same =
      hit.loc &&
      hit.loc.kind === s.selection.kind &&
      ((hit.loc.kind === "tableau" && s.selection.kind === "tableau" && hit.loc.col === s.selection.col && hit.loc.index === s.selection.index) ||
        (hit.loc.kind === "free" && s.selection.kind === "free" && hit.loc.index === s.selection.index));
    if (same && cards.length === 1) {
      const f = s.foundations.findIndex((_, i) => canFoundation(s, cards[0], i));
      if (f >= 0) {
        tryMoveToFoundation(s, f);
        return;
      }
      s.selection = null;
      s.message = "Selection cleared.";
      s.tone = "info";
      return;
    }
    if (hit.area === "tableau") {
      if (tryMoveToTableau(s, hit.index)) return;
      if (hit.loc && hit.loc.kind === "tableau" && !(s.selection.kind === "tableau" && s.selection.col === hit.index)) {
        // keep message, allow reselect if destination invalid and clicked card is bottom? keep selection
      }
      return;
    }
    if (hit.area === "free") {
      tryMoveToFree(s, hit.index);
      return;
    }
    if (hit.area === "foundation") {
      tryMoveToFoundation(s, hit.index);
      return;
    }
    s.selection = null;
    return;
  }
  if (hit.loc) selectLocation(s, hit.loc);
}

function buttons(s: State): Button[] {
  return [
    { id: "minus100", label: "−100", x: 420, y: 58, w: 58, h: 36 },
    { id: "minus", label: "−1", x: 482, y: 58, w: 50, h: 36 },
    { id: "plus", label: "+1", x: 650, y: 58, w: 50, h: 36 },
    { id: "plus100", label: "+100", x: 704, y: 58, w: 58, h: 36 },
    { id: "random", label: "New deal", x: 420, y: 106, w: 104, h: 36, primary: true },
    { id: "replay", label: "Restart deal", x: 530, y: 106, w: 116, h: 36 },
    { id: "undo", label: "Undo", x: 652, y: 106, w: 72, h: 36, enabled: s.history.length > 0 },
    { id: "auto", label: "To home", x: 730, y: 106, w: 76, h: 36 },
  ];
}

function onButton(s: State, id: string) {
  if (id === "undo") return undo(s);
  if (id === "auto") {
    if (s.status === "playing") sendToFoundation(s);
    return;
  }
  if (id === "minus100") startDeal(s, s.dealNumber - 100);
  if (id === "minus") startDeal(s, s.dealNumber - 1);
  if (id === "plus") startDeal(s, s.dealNumber + 1);
  if (id === "plus100") startDeal(s, s.dealNumber + 100);
  if (id === "random") startDeal(s, 1 + Math.floor(Math.random() * 32000));
  if (id === "replay") startDeal(s, s.dealNumber);
}

function update(s: State, input: FrameInput, dt: number) {
  void dt;
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing" && s.status !== "won" && s.status !== "over") return;
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (input.pressed("n")) startDeal(s, 1 + Math.floor(Math.random() * 32000));
  if (input.pressed("f") && s.status === "playing") sendToFoundation(s);
  const click = readClick(input);
  if (!click) return;
  const b = hitButton(buttons(s), click.x, click.y);
  if (b) {
    onButton(s, b.id);
    return;
  }
  if (s.status !== "playing") return;
  if (click.dragged) {
    const from = locate(s, click.sx, click.sy);
    if (from.loc && from.loc.kind !== "foundation") {
      s.selection = null;
      selectLocation(s, from.loc);
      if (s.selection) {
        const dest = locate(s, click.x, click.y);
        if (dest.area === "tableau") tryMoveToTableau(s, dest.index);
        else if (dest.area === "free") tryMoveToFree(s, dest.index);
        else if (dest.area === "foundation") tryMoveToFoundation(s, dest.index);
        return;
      }
    }
  }
  clickAt(s, click.x, click.y);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  void time;
  drawFelt(ctx, W, H, THEMES.teal, "FreeCell");

  for (let i = 0; i < 4; i++) {
    const r = freeRect(i);
    const card = s.free[i];
    const selected = s.selection?.kind === "free" && s.selection.index === i;
    const legal = !!s.selection && !card && selectedCards(s).length === 1;
    if (card) drawCard(ctx, card, r.x, r.y, r.w, r.h, { selected });
    else drawSlot(ctx, r.x, r.y, r.w, r.h, "Free", legal ? "legal" : "none");
  }
  drawText(ctx, "Free cells", 48 + 2 * (CW + 12) - 6, TOP_Y + CH + 16, 12, "rgba(240,232,214,0.7)");

  for (let i = 0; i < 4; i++) {
    const r = foundationRect(i);
    const pile = s.foundations[i];
    const cards = selectedCards(s);
    const legal = cards.length === 1 && !!s.selection && canFoundation(s, cards[0], i);
    if (pile.length) drawCard(ctx, pile[pile.length - 1], r.x, r.y, r.w, r.h, { legal });
    else drawSlot(ctx, r.x, r.y, r.w, r.h, "A", legal ? "legal" : "none");
  }
  drawText(ctx, "Foundations", W - 48 - 2 * (CW + 12) + 6, TOP_Y + CH + 16, 12, "rgba(240,232,214,0.7)");

  // Deal number
  drawPanelNumber(ctx, s.dealNumber);
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  const sel = s.selection;
  const cards = selectedCards(s);
  for (let c = 0; c < 8; c++) {
    const x = colX(c);
    const col = s.tableau[c];
    const legalTarget =
      !!sel && cards.length > 0 && validSequence(cards) && tableauFits(cards[0], col) && !(sel.kind === "tableau" && sel.col === c) &&
      cards.length <= supermoveLimit(s, col.length === 0, sel.kind === "tableau" ? sel.col : -1);
    if (!col.length) {
      drawSlot(ctx, x, COL_TOP, CW, CH, "", legalTarget ? "legal" : "none");
      continue;
    }
    const gap = columnSpacing(col);
    if (legalTarget) {
      ctx.save();
      roundRectPath(ctx, x - 4, COL_TOP - 4, CW + 8, (col.length - 1) * gap + CH + 8, 10);
      ctx.strokeStyle = "rgba(126, 224, 168, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    col.forEach((card, i) => {
      const selected = !!sel && sel.kind === "tableau" && sel.col === c && i >= sel.index;
      drawCard(ctx, card, x, COL_TOP + i * gap, CW, CH, { selected });
    });
  }

  drawText(ctx, `${foundationCount(s)}/52 on foundations  •  Moves ${s.moves}  •  Supermove limit depends on empty free cells and empty columns`, W / 2, 642, 12, "rgba(240,232,214,0.7)");
  drawMessageBar(ctx, 40, 656, 1000, 32, s.message, s.tone);

  if (s.status === "ready") drawBanner(ctx, W, H, "FreeCell", `Deal #${s.dealNumber}. Use four free cells to move every card to the foundations.`, "ready");
  else if (s.status === "won") drawBanner(ctx, W, H, "FreeCell solved!", `${s.summary}. Pick another deal number to continue.`, "won");
  else if (s.status === "over") drawBanner(ctx, W, H, "Game over", s.summary, "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

function drawPanelNumber(ctx: CanvasRenderingContext2D, n: number) {
  ctx.save();
  roundRectPath(ctx, 536, 54, 110, 44, 10);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fill();
  ctx.strokeStyle = "rgba(217,179,95,0.6)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawText(ctx, "Deal", 591, 66, 10, "rgba(240,232,214,0.65)");
  drawText(ctx, `#${n}`, 591, 84, 18, "#ffe39a", "center", 700, SERIF);
  ctx.restore();
}

export const freecell: VideoDefinition<State> = {
  slug: "freecell",
  width: W,
  height: H,
  hint: "Move cards between eight columns, four free cells, and four foundations. Build down in alternating colors. Numbered deals can be replayed.",
  startLabel: "Click to start FreeCell",
  touchButtons: [],
  mobileButtons: [
    { label: "Undo", key: "u" },
    { label: "To home", key: "f" },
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
      score: foundationCount(s) * 10 + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: "FreeCell",
      stats: [
        { label: "Deal", value: `#${s.dealNumber}` },
        { label: "Home", value: `${foundationCount(s)}/52` },
        { label: "Moves", value: String(s.moves) },
      ],
      message: s.message,
      summary: s.summary || `FreeCell deal #${s.dealNumber} • ${foundationCount(s)}/52 on foundations`,
    };
  },
};

void SUIT_SYMBOLS;
