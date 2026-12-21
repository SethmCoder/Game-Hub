import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  RANK_LABELS,
  SUIT_SYMBOLS,
  THEMES,
  cardName,
  drawBanner,
  drawButton,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawNamePlate,
  drawPanel,
  drawText,
  fanPositions,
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
const CW = 64;
const CH = 90;
const NAMES = ["You", "West", "North", "East"];
const PLAYERS = 4;

type Phase = "discard" | "play" | "done";

interface State {
  status: VideoStatus;
  phase: Phase;
  hands: Card[][];
  turn: number;
  removedQueen: Card | null;
  discarded: { cards: Card[]; owner: number }[];
  timer: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  log: string[];
  pointerX: number;
  pointerY: number;
  summary: string;
  safe: boolean[];
  loser: number;
  lastDrawn: { card: Card; to: number; from: number } | null;
  drawAnim: number;
  pairsByPlayer: number[];
}

function create(): State {
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  // Remove the queen of clubs so one queen, the queen of spades, remains unpaired.
  const queenIndex = deck.findIndex((c) => c.rank === 12 && c.suit === 3);
  const removedQueen = deck.splice(queenIndex, 1)[0];
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((card, i) => hands[i % PLAYERS].push(card));
  const s: State = {
    status: "ready",
    phase: "discard",
    hands,
    turn: 0,
    removedQueen,
    discarded: [],
    timer: 0,
    message: "One queen has been removed. Discard all pairs of matching rank from your hand.",
    tone: "turn",
    log: ["The queen of clubs was removed from the deck."],
    pointerX: -1,
    pointerY: -1,
    summary: "",
    safe: [false, false, false, false],
    loser: -1,
    lastDrawn: null,
    drawAnim: 0,
    pairsByPlayer: [0, 0, 0, 0],
  };
  // Computer players discard their pairs immediately; player discards manually.
  for (let p = 1; p < PLAYERS; p++) removePairs(s, p, false);
  sortHand(s.hands[0]);
  return s;
}

function addLog(s: State, text: string) {
  s.log.unshift(text);
  if (s.log.length > 7) s.log.length = 7;
}

function sortHand(hand: Card[]) {
  hand.sort((a, b) => a.rank - b.rank || a.suit - b.suit);
}

function removePairs(s: State, player: number, announce: boolean): number {
  const hand = s.hands[player];
  let removed = 0;
  const byRank = new Map<number, Card[]>();
  for (const c of hand) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  const removeIds = new Set<number>();
  for (const [rank, cards] of byRank) {
    const pairs = Math.floor(cards.length / 2);
    for (let i = 0; i < pairs * 2; i++) removeIds.add(cards[i].id);
    if (pairs > 0) {
      for (let i = 0; i < pairs; i++) {
        s.discarded.push({ cards: [cards[i * 2], cards[i * 2 + 1]], owner: player });
      }
      removed += pairs;
      if (announce) addLog(s, `${NAMES[player]} discarded a pair of ${RANK_LABELS[rank]}s.`);
    }
  }
  s.hands[player] = hand.filter((c) => !removeIds.has(c.id));
  s.pairsByPlayer[player] += removed;
  if (player !== 0) shuffle(s.hands[player]);
  else sortHand(s.hands[player]);
  return removed;
}

function playerPairs(s: State): [Card, Card][] {
  const pairs: [Card, Card][] = [];
  const byRank = new Map<number, Card[]>();
  for (const c of s.hands[0]) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  for (const cards of byRank.values()) {
    for (let i = 0; i + 1 < cards.length; i += 2) pairs.push([cards[i], cards[i + 1]]);
  }
  return pairs;
}

/** The player from whom `player` draws: the next player to the left who still has cards. */
function sourceFor(s: State, player: number): number {
  for (let step = 1; step < PLAYERS; step++) {
    const candidate = (player + step) % PLAYERS;
    if (s.hands[candidate].length > 0) return candidate;
  }
  return -1;
}

function updateSafe(s: State) {
  for (let p = 0; p < PLAYERS; p++) {
    if (s.hands[p].length === 0 && !s.safe[p]) {
      s.safe[p] = true;
      addLog(s, `${NAMES[p]} ${p === 0 ? "have" : "has"} no cards left and ${p === 0 ? "are" : "is"} safe.`);
    }
  }
}

function checkEnd(s: State): boolean {
  updateSafe(s);
  const holders = s.hands.map((h, i) => ({ h, i })).filter((x) => x.h.length > 0);
  const total = s.hands.reduce((sum, h) => sum + h.length, 0);
  if (total === 1 && holders.length === 1) {
    const loser = holders[0].i;
    s.loser = loser;
    s.phase = "done";
    s.status = loser === 0 ? "over" : "won";
    const card = holders[0].h[0];
    if (loser === 0) {
      s.summary = `You lost • left with the Old Maid ${cardName(card)}`;
      s.message = `You are left holding the Old Maid, ${cardName(card)}. You lose.`;
      s.tone = "warn";
    } else {
      s.summary = `You won • ${NAMES[loser]} holds the Old Maid`;
      s.message = `${NAMES[loser]} is left holding the Old Maid, ${cardName(card)}. You are safe and win!`;
      s.tone = "good";
    }
    addLog(s, s.message);
    return true;
  }
  return false;
}

function nextTurn(s: State, from: number) {
  if (checkEnd(s)) return;
  for (let step = 1; step <= PLAYERS; step++) {
    const p = (from + step) % PLAYERS;
    if (s.hands[p].length === 0) continue;
    if (sourceFor(s, p) < 0) continue;
    s.turn = p;
    s.timer = 1.0;
    const src = sourceFor(s, p);
    if (p === 0) {
      s.message = `Your turn. Click a face-down card in ${NAMES[src]}'s hand to draw it.`;
      s.tone = "turn";
    } else {
      s.message = `${NAMES[p]}'s turn to draw from ${NAMES[src]}.`;
      s.tone = "info";
    }
    return;
  }
  checkEnd(s);
}

function drawCardFrom(s: State, player: number, source: number, index: number) {
  const card = s.hands[source][index];
  if (!card) return;
  s.hands[source].splice(index, 1);
  s.hands[player].push(card);
  s.lastDrawn = { card, to: player, from: source };
  s.drawAnim = 1;
  addLog(s, `${NAMES[player]} drew a card from ${NAMES[source]}${player === 0 ? `: ${cardName(card)}` : ""}.`);
  const before = s.hands[player].length;
  const pairs = removePairs(s, player, true);
  if (pairs > 0) {
    addLog(s, `${NAMES[player]} discarded ${pairs} new pair${pairs === 1 ? "" : "s"}.`);
  }
  void before;
  if (player !== 0) shuffle(s.hands[player]);
  if (player === 0) {
    s.message = pairs > 0 ? `You drew ${cardName(card)} and discarded a matching pair.` : `You drew ${cardName(card)}. No pair was formed.`;
  }
  s.timer = 1.1;
  nextTurn(s, player);
}

function finishInitialDiscard(s: State) {
  const pairs = removePairs(s, 0, true);
  s.phase = "play";
  addLog(s, `You discarded ${pairs} pair${pairs === 1 ? "" : "s"}.`);
  // First turn: player left of dealer; start with the user for clarity.
  s.turn = 0;
  nextTurn(s, PLAYERS - 1);
  if (s.turn !== 0 && s.phase === "play") {
    // nextTurn chose someone; fine
  }
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  if (s.status === "playing" && s.phase === "discard") {
    const count = playerPairs(s).length;
    list.push({ id: "discard", label: `Discard ${count} pair${count === 1 ? "" : "s"}`, x: 800, y: 640, w: 230, h: 44, primary: true });
  }
  return list;
}

function opponentLayout(player: number): { x: number; y: number; vertical: boolean } {
  if (player === 1) return { x: 250, y: 270, vertical: true };
  if (player === 2) return { x: 540, y: 92, vertical: false };
  return { x: 830, y: 270, vertical: true };
}

function opponentCardRects(s: State, player: number): { x: number; y: number; w: number; h: number }[] {
  const hand = s.hands[player];
  const layout = opponentLayout(player);
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  if (layout.vertical) {
    const w = 84;
    const h = 58;
    const gap = Math.min(30, hand.length > 1 ? 300 / (hand.length - 1) : 30);
    const total = h + gap * (hand.length - 1);
    const start = layout.y - total / 2 + 40;
    hand.forEach((_, i) => rects.push({ x: layout.x - w / 2, y: start + i * gap, w, h }));
  } else {
    const w = 58;
    const h = 82;
    const gap = Math.min(34, hand.length > 1 ? 420 / (hand.length - 1) : 34);
    const total = w + gap * (hand.length - 1);
    const start = layout.x - total / 2;
    hand.forEach((_, i) => rects.push({ x: start + i * gap, y: layout.y, w, h }));
  }
  return rects;
}

function playerPositions(s: State) {
  return fanPositions(s.hands[0].length, 540, 500, CW, 760, CW + 6);
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.id === "discard") finishInitialDiscard(s);
    return;
  }
  if (s.phase === "discard") {
    const pos = playerPositions(s);
    for (let i = pos.length - 1; i >= 0; i--) {
      if (inside({ x: pos[i].x, y: 500, w: CW, h: CH }, x, y)) {
        const card = s.hands[0][i];
        const match = s.hands[0].filter((c) => c.rank === card.rank);
        if (match.length >= 2) {
          const pair = match.slice(0, 2);
          s.hands[0] = s.hands[0].filter((c) => !pair.some((p) => p.id === c.id));
          s.discarded.push({ cards: pair, owner: 0 });
          s.pairsByPlayer[0]++;
          s.message = `Discarded a pair of ${RANK_LABELS[card.rank]}s. ${playerPairs(s).length ? "Discard the remaining pairs." : "All pairs are discarded. Press the button to begin."}`;
          s.tone = "good";
          addLog(s, `You discarded a pair of ${RANK_LABELS[card.rank]}s.`);
        } else {
          s.message = `${cardName(card)} has no matching rank in your hand, so it is not part of a pair.`;
          s.tone = "warn";
        }
        return;
      }
    }
    return;
  }
  if (s.phase !== "play") return;
  if (s.turn !== 0) {
    s.message = `It is ${NAMES[s.turn]}'s turn. Wait until it is your turn to draw.`;
    s.tone = "warn";
    return;
  }
  const source = sourceFor(s, 0);
  for (let p = 1; p < PLAYERS; p++) {
    const rects = opponentCardRects(s, p);
    for (let i = rects.length - 1; i >= 0; i--) {
      if (inside(rects[i], x, y, 2)) {
        if (p !== source) {
          s.message = `You draw from ${NAMES[source]}, the next player on your left who still has cards. ${NAMES[p]} is not that player.`;
          s.tone = "warn";
          return;
        }
        drawCardFrom(s, 0, p, i);
        return;
      }
    }
  }
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  s.drawAnim = Math.max(0, s.drawAnim - dt * 1.5);
  if (s.status !== "playing") return;
  if (input.pressed("d") && s.phase === "discard") finishInitialDiscard(s);
  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
  if (s.status !== "playing" || s.phase !== "play") return;
  s.timer -= dt;
  if (s.timer > 0) return;
  if (s.turn !== 0) {
    const source = sourceFor(s, s.turn);
    if (source < 0 || s.hands[s.turn].length === 0) {
      nextTurn(s, s.turn);
      return;
    }
    const index = Math.floor(Math.random() * s.hands[source].length);
    drawCardFrom(s, s.turn, source, index);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.walnut, "Old Maid");

  // Removed queen
  drawPanel(ctx, 34, 56, 150, 150);
  drawText(ctx, "Removed", 109, 74, 12, "rgba(240,232,214,0.7)");
  if (s.removedQueen) drawCard(ctx, s.removedQueen, 109 - 27, 88, 54, 76, { dim: true });
  drawText(ctx, "Q♣ is out", 109, 184, 12, "#f0d590");

  drawPanel(ctx, 896, 56, 150, 190);
  drawText(ctx, "Pairs", 971, 76, 13, "#f0d590", "center", 700, SERIF);
  s.log.slice(0, 6).forEach((line, i) => {
    ctx.save();
    ctx.font = "600 10px ui-sans-serif, system-ui, sans-serif";
    let text = line;
    while (text.length > 4 && ctx.measureText(text).width > 136) text = text.slice(0, -2);
    if (text !== line) text += "…";
    drawText(ctx, text, 904, 100 + i * 23, 10, i === 0 ? "#fff4d6" : "rgba(240,232,214,0.68)", "left", 600);
    ctx.restore();
  });

  const source = s.phase === "play" && s.turn === 0 ? sourceFor(s, 0) : -1;
  for (let p = 1; p < PLAYERS; p++) {
    const layout = opponentLayout(p);
    const active = s.phase === "play" && s.turn === p;
    if (p === 2) drawNamePlate(ctx, 540, 70, `${NAMES[p]}${s.safe[p] ? " • safe" : ""}`, `${s.hands[p].length} cards`, active || source === p);
    if (p === 1) drawNamePlate(ctx, 250, 460, `${NAMES[p]}${s.safe[p] ? " • safe" : ""}`, `${s.hands[p].length} cards • opponent`, active || source === p);
    if (p === 3) drawNamePlate(ctx, 830, 460, `${NAMES[p]}${s.safe[p] ? " • safe" : ""}`, `${s.hands[p].length} cards • opponent`, active || source === p);
    const rects = opponentCardRects(s, p);
    const reveal = s.phase === "done";
    rects.forEach((r, i) => {
      const card = s.hands[p][i];
      const hover = source === p && inside(r, s.pointerX, s.pointerY);
      drawCard(ctx, reveal ? { ...card, faceUp: true } : { ...card, faceUp: false }, r.x, r.y - (hover ? 6 : 0), r.w, r.h, {
        back: p === 2 ? "navy" : "burgundy",
        legal: source === p && !reveal,
        rotation: layout.vertical ? 0 : 0,
        glow: card.rank === 12 && reveal ? "#ff8b96" : undefined,
      });
    });
    if (!s.hands[p].length) drawText(ctx, "Safe", layout.x, layout.y + (layout.vertical ? 40 : 40), 16, "#9ff0bf", "center", 700, SERIF);
  }

  // Discarded pairs pile in center
  drawPanel(ctx, 350, 250, 380, 190, "rgba(0,0,0,0.18)", "rgba(255,255,255,0.1)");
  drawText(ctx, `Discarded pairs: ${s.discarded.length}`, 540, 270, 14, "rgba(240,232,214,0.8)", "center", 700, SERIF);
  const recent = s.discarded.slice(-6);
  recent.forEach((pair, i) => {
    const x = 372 + i * 58;
    drawCard(ctx, pair.cards[0], x, 292, 44, 62);
    drawCard(ctx, pair.cards[1], x + 8, 330, 44, 62);
  });
  if (s.lastDrawn && s.drawAnim > 0 && s.lastDrawn.to === 0) {
    drawText(ctx, `You drew ${cardName(s.lastDrawn.card)}`, 540, 420, 14, "#ffe39a");
  }
  void time;

  // Player hand
  const pairs = new Set<number>();
  if (s.phase === "discard") for (const [a, b] of playerPairs(s)) {
    pairs.add(a.id);
    pairs.add(b.id);
  }
  drawNamePlate(ctx, 120, 540, `You${s.safe[0] ? " • safe" : ""}`, `${s.hands[0].length} cards`, s.turn === 0 && s.phase === "play");
  const pos = playerPositions(s);
  s.hands[0].forEach((card, i) => {
    const oldMaid = s.phase === "done" && card.rank === 12;
    drawCard(ctx, card, pos[i].x, 500, CW, CH, {
      legal: pairs.has(card.id),
      glow: oldMaid ? "#ff6b7a" : card.rank === 12 && card.suit === 0 ? undefined : undefined,
      lift: inside({ x: pos[i].x, y: 500, w: CW, h: CH }, s.pointerX, s.pointerY) && s.phase === "discard" ? 5 : 0,
    });
  });
  if (s.hands[0].some((c) => c.rank === 12)) {
    const queens = s.hands[0].filter((c) => c.rank === 12).map((c) => `${SUIT_SYMBOLS[c.suit]}`).join(" ");
    drawText(ctx, `Queens in your hand: ${queens}`, 540, 626, 12, "rgba(255, 190, 196, 0.85)");
  }

  drawMessageBar(ctx, 150, 642, 620, 42, s.message, s.tone);
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  if (s.status === "ready") drawBanner(ctx, W, H, "Old Maid", "Discard pairs and draw from your neighbor. Avoid being left with the unpaired queen.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "You avoided the Old Maid!" : "You hold the Old Maid", s.summary, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const oldMaid: VideoDefinition<State> = {
  slug: "old-maid",
  width: W,
  height: H,
  hint: "Discard matching pairs, then draw a hidden card from the player on your left. The player left with the unpaired queen loses.",
  startLabel: "Click to deal Old Maid",
  touchButtons: [],
  mobileButtons: [{ label: "Discard pairs", key: "d" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.status === "won" ? 100 + s.pairsByPlayer[0] * 5 : s.pairsByPlayer[0] * 5,
      status: s.status,
      title: "Old Maid",
      stats: [
        { label: "Your cards", value: String(s.hands[0].length) },
        { label: "Turn", value: s.phase === "play" ? NAMES[s.turn] : "—" },
        { label: "Pairs", value: String(s.discarded.length) },
      ],
      message: s.message,
      summary: s.summary || `Old Maid • ${s.hands[0].length} cards in your hand`,
    };
  },
};
