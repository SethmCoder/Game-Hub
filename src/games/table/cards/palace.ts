import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  THEMES,
  drawBanner,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawText,
  shuffle,
  standardDeck,
  type Card,
} from "./shared";

const W = 1040;
const H = 700;
const CW = 64;
const CH = 90;

interface State {
  status: VideoStatus;
  stock: Card[];
  pile: Card[];
  playerHand: Card[];
  cpuHand: Card[];
  playerUp: Card[];
  cpuUp: Card[];
  playerDown: Card[];
  cpuDown: Card[];
  turn: "player" | "computer";
  think: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  selected: number;
}

function deal(): State {
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  const take = (n: number) => deck.splice(0, n);
  const playerDown = take(3).map((c) => ({ ...c, faceUp: false }));
  const cpuDown = take(3).map((c) => ({ ...c, faceUp: false }));
  const playerUp = take(3);
  const cpuUp = take(3);
  const playerHand = take(4);
  const cpuHand = take(4);
  return {
    status: "ready",
    stock: deck,
    pile: [],
    playerHand,
    cpuHand,
    playerUp,
    cpuUp,
    playerDown,
    cpuDown,
    turn: "player",
    think: 0,
    message: "Play a card equal or higher than the pile. A 2 resets, and a 10 burns.",
    tone: "info",
    selected: -1,
  };
}

function create(): State {
  return deal();
}

function rankValue(card: Card): number {
  return card.rank === 1 ? 14 : card.rank;
}

function top(s: State): Card | null {
  return s.pile.length ? s.pile[s.pile.length - 1] : null;
}

function canPlay(s: State, card: Card): boolean {
  if (card.rank === 2 || card.rank === 10) return true;
  const current = top(s);
  if (!current || current.rank === 2) return true;
  return rankValue(card) >= rankValue(current);
}

function source(s: State, who: "player" | "computer"): Card[] {
  if (who === "player") {
    if (s.playerHand.length) return s.playerHand;
    if (s.playerUp.length) return s.playerUp;
    return s.playerDown;
  }
  if (s.cpuHand.length) return s.cpuHand;
  if (s.cpuUp.length) return s.cpuUp;
  return s.cpuDown;
}

function refill(s: State, who: "player" | "computer"): void {
  const hand = who === "player" ? s.playerHand : s.cpuHand;
  const up = who === "player" ? s.playerUp : s.cpuUp;
  const down = who === "player" ? s.playerDown : s.cpuDown;
  while (hand.length < 4 && s.stock.length && (up.length > 0 || down.length > 0 || hand.length > 0)) {
    const card = s.stock.pop();
    if (card) hand.push(card);
  }
}

function burned(s: State): boolean {
  if (s.pile.length < 4) return false;
  const last = s.pile.slice(-4);
  return last.every((c) => c.rank === last[0].rank);
}

function checkWin(s: State): void {
  const playerDone = !s.playerHand.length && !s.playerUp.length && !s.playerDown.length;
  const cpuDone = !s.cpuHand.length && !s.cpuUp.length && !s.cpuDown.length;
  if (playerDone) {
    s.status = "won";
    s.message = "You cleared every card.";
  } else if (cpuDone) {
    s.status = "over";
    s.message = "The computer cleared every card.";
  }
}

function playCard(s: State, who: "player" | "computer", index: number, blind: boolean): void {
  const pileSource = source(s, who);
  const card = pileSource[index];
  if (!card) return;
  if (blind) card.faceUp = true;
  if (!canPlay(s, card)) {
    if (blind) {
      pileSource.splice(index, 1);
      const taken = s.pile.splice(0);
      const hand = who === "player" ? s.playerHand : s.cpuHand;
      hand.push(card, ...taken);
      s.message = `${who === "player" ? "Your" : "The computer's"} face-down card did not fit. The pile was picked up.`;
      s.turn = who === "player" ? "computer" : "player";
      s.think = 0.55;
    }
    return;
  }
  pileSource.splice(index, 1);
  s.pile.push(card);
  refill(s, who);
  if (card.rank === 10 || burned(s)) {
    s.pile = [];
    s.message = "The pile burned. Same player leads again.";
    s.tone = "good";
    checkWin(s);
    return;
  }
  s.message = card.rank === 2 ? "A 2 reset the pile." : `${who === "player" ? "You" : "Computer"} played.`;
  s.tone = "info";
  checkWin(s);
  if (s.status !== "playing") return;
  s.turn = who === "player" ? "computer" : "player";
  s.think = 0.55;
}

function pickup(s: State, who: "player" | "computer"): void {
  const hand = who === "player" ? s.playerHand : s.cpuHand;
  hand.push(...s.pile.splice(0));
  s.message = who === "player" ? "You picked up the pile." : "The computer picked up the pile.";
  s.turn = who === "player" ? "computer" : "player";
  s.think = 0.55;
}

function cpuTurn(s: State): void {
  const cards = source(s, "computer");
  const blind = s.cpuHand.length === 0 && s.cpuUp.length === 0;
  const options = cards
    .map((card, index) => ({ card, index }))
    .filter((item) => blind || canPlay(s, item.card));
  if (!options.length) {
    pickup(s, "computer");
    return;
  }
  options.sort((a, b) => rankValue(a.card) - rankValue(b.card));
  const choice = options.find((item) => item.card.rank !== 2 && item.card.rank !== 10) ?? options[0];
  playCard(s, "computer", blind ? Math.floor(Math.random() * cards.length) : choice.index, blind);
}

function handLayout(cards: Card[], y: number): { card: Card; x: number; y: number; i: number }[] {
  const gap = Math.min(72, 620 / Math.max(1, cards.length));
  const start = W / 2 - ((cards.length - 1) * gap) / 2 - CW / 2;
  return cards.map((card, i) => ({ card, x: start + i * gap, y, i }));
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status === "ready") return;
  if (s.status !== "playing") return;
  if (s.turn === "computer") {
    s.think -= dt;
    if (s.think <= 0) cpuTurn(s);
    return;
  }
  if (input.pressed("u") && s.pile.length) {
    const cards = source(s, "player");
    const blind = !s.playerHand.length && !s.playerUp.length;
    if (!blind && !cards.some((c) => canPlay(s, c))) pickup(s, "player");
    return;
  }
  if (!input.pointer.released) return;
  const cards = source(s, "player");
  const blind = !s.playerHand.length && !s.playerUp.length;
  const y = s.playerHand.length ? 560 : 470;
  const layout = handLayout(cards, y);
  for (const item of layout) {
    if (input.pointer.x >= item.x && input.pointer.x <= item.x + CW && input.pointer.y >= item.y && input.pointer.y <= item.y + CH) {
      if (!blind && !canPlay(s, item.card)) {
        s.message = "That card is too low. Play higher, use a 2 or 10, or pick up.";
        s.tone = "warn";
        return;
      }
      playCard(s, "player", item.i, blind);
      return;
    }
  }
  if (input.pointer.y > 300 && input.pointer.y < 430 && s.pile.length) {
    const blindTurn = !s.playerHand.length && !s.playerUp.length;
    if (!blindTurn && !cards.some((c) => canPlay(s, c))) pickup(s, "player");
  }
}

function drawRow(ctx: CanvasRenderingContext2D, cards: Card[], y: number, face: boolean): void {
  handLayout(cards, y).forEach((item) => {
    drawCard(ctx, face ? item.card : { ...item.card, faceUp: false }, item.x, item.y, CW, CH);
  });
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawFelt(ctx, W, H, THEMES.burgundy, "Palace");
  drawText(ctx, `Stock ${s.stock.length}`, 40, 48, 14, "#f6e7c1", "left");
  drawRow(ctx, s.cpuDown, 78, false);
  drawRow(ctx, s.cpuUp, 120, true);
  drawText(ctx, `Computer hand ${s.cpuHand.length}`, W / 2, 230, 13, "#f6e7c1");

  if (s.pile.length) {
    const shown = s.pile.slice(-3);
    shown.forEach((card, i) => drawCard(ctx, card, W / 2 - CW / 2 + i * 8, 300, CW, CH));
  } else {
    drawText(ctx, "Pile empty", W / 2, 340, 16, "#f6e7c1");
  }

  drawRow(ctx, s.playerDown, 430, false);
  if (!s.playerHand.length) drawRow(ctx, s.playerUp, 470, true);
  else {
    drawRow(ctx, s.playerUp, 455, true);
    drawRow(ctx, s.playerHand, 560, true);
  }
  drawMessageBar(ctx, 140, 662, 760, 26, s.message, s.tone);
  if (s.status === "ready") drawBanner(ctx, W, H, "Palace", "Clear your hand, face-up cards, and face-down cards. Play equal or higher. A 2 resets and a 10 burns.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "You cleared the palace" : "Computer cleared the palace", s.message, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const palace: VideoDefinition<State> = {
  slug: "palace",
  width: W,
  height: H,
  hint: "Play a card equal or higher than the pile. A 2 can be played anytime and resets the rank. A 10, or four of a kind, burns the pile and you lead again. If you cannot play, click the pile to pick it up. Clear your hand, then face-up cards, then face-down cards.",
  startLabel: "Click to deal Palace",
  touchButtons: [{ label: "Pick up", key: "u" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const left = s.playerHand.length + s.playerUp.length + s.playerDown.length;
    return {
      score: Math.max(0, 30 - left) * 20 + (s.status === "won" ? 400 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Palace",
      message: s.message,
      stats: [
        { label: "You", value: String(left) },
        { label: "CPU", value: String(s.cpuHand.length + s.cpuUp.length + s.cpuDown.length) },
        { label: "Pile", value: String(s.pile.length) },
      ],
      summary: s.message,
    };
  },
};
