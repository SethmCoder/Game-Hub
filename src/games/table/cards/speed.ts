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
const H = 680;
const CW = 70;
const CH = 98;

interface State {
  status: VideoStatus;
  stockPlayer: Card[];
  stockCpu: Card[];
  handPlayer: Card[];
  handCpu: Card[];
  left: Card[];
  right: Card[];
  leftStock: Card[];
  rightStock: Card[];
  cpuTimer: number;
  stuck: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
}

function rankOf(card: Card): number {
  return card.rank;
}

function adjacent(a: Card, b: Card): boolean {
  const d = Math.abs(rankOf(a) - rankOf(b));
  return d === 1 || d === 12;
}

function drawUp(hand: Card[], stock: Card[]): void {
  while (hand.length < 5 && stock.length) {
    const card = stock.pop();
    if (card) hand.push(card);
  }
}

function create(): State {
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  const stockPlayer = deck.splice(0, 15);
  const stockCpu = deck.splice(0, 15);
  const leftStock = deck.splice(0, 10);
  const rightStock = deck.splice(0, 10);
  const handPlayer: Card[] = [];
  const handCpu: Card[] = [];
  drawUp(handPlayer, stockPlayer);
  drawUp(handCpu, stockCpu);
  return {
    status: "ready",
    stockPlayer,
    stockCpu,
    handPlayer,
    handCpu,
    left: [leftStock.pop()!],
    right: [rightStock.pop()!],
    leftStock,
    rightStock,
    cpuTimer: 0.7,
    stuck: 0,
    message: "Play a card one rank above or below either center pile.",
    tone: "info",
  };
}

function refillCenters(s: State): void {
  if (s.leftStock.length) s.left.push(s.leftStock.pop()!);
  if (s.rightStock.length) s.right.push(s.rightStock.pop()!);
  s.message = "New center cards.";
  s.stuck = 0;
}

function canPlay(card: Card, pile: Card[]): boolean {
  const top = pile[pile.length - 1];
  return !!top && adjacent(card, top);
}

function play(s: State, who: "player" | "computer", index: number, side: "left" | "right"): boolean {
  const hand = who === "player" ? s.handPlayer : s.handCpu;
  const card = hand[index];
  const pile = side === "left" ? s.left : s.right;
  if (!card || !canPlay(card, pile)) return false;
  hand.splice(index, 1);
  pile.push(card);
  drawUp(hand, who === "player" ? s.stockPlayer : s.stockCpu);
  s.stuck = 0;
  s.message = who === "player" ? "Your card." : "Computer played.";
  return true;
}

function finished(s: State): void {
  const playerLeft = s.handPlayer.length + s.stockPlayer.length;
  const cpuLeft = s.handCpu.length + s.stockCpu.length;
  if (playerLeft === 0) {
    s.status = "won";
    s.message = "You emptied your cards first.";
  } else if (cpuLeft === 0) {
    s.status = "over";
    s.message = "The computer emptied its cards first.";
  }
}

function anyMove(hand: Card[], s: State): boolean {
  return hand.some((card) => canPlay(card, s.left) || canPlay(card, s.right));
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  finished(s);
  if (s.status !== "playing") return;

  s.cpuTimer -= dt;
  if (s.cpuTimer <= 0) {
    s.cpuTimer = 0.55 + Math.random() * 0.35;
    let played = false;
    for (let i = 0; i < s.handCpu.length && !played; i++) {
      if (canPlay(s.handCpu[i], s.left)) played = play(s, "computer", i, "left");
      else if (canPlay(s.handCpu[i], s.right)) played = play(s, "computer", i, "right");
    }
    finished(s);
  }

  if (!anyMove(s.handPlayer, s) && !anyMove(s.handCpu, s)) {
    s.stuck += dt;
    if (s.stuck > 1.1) {
      if (s.leftStock.length || s.rightStock.length) refillCenters(s);
      else {
        const playerLeft = s.handPlayer.length + s.stockPlayer.length;
        const cpuLeft = s.handCpu.length + s.stockCpu.length;
        s.status = playerLeft < cpuLeft ? "won" : "over";
        s.message = playerLeft === cpuLeft ? "No moves left. The cards are tied." : playerLeft < cpuLeft ? "No moves left. You have fewer cards." : "No moves left. The computer has fewer cards.";
      }
    }
  } else s.stuck = 0;

  if (!input.pointer.released) return;
  const gap = 78;
  const start = 70;
  for (let i = 0; i < s.handPlayer.length; i++) {
    const x = start + i * gap;
    const y = 540;
    if (input.pointer.x >= x && input.pointer.x <= x + CW && input.pointer.y >= y && input.pointer.y <= y + CH) {
      const card = s.handPlayer[i];
      const side = input.pointer.x < W / 2 ? "left" : "right";
      const first = canPlay(card, side === "left" ? s.left : s.right) ? side : canPlay(card, s.left) ? "left" : canPlay(card, s.right) ? "right" : null;
      if (!first || !play(s, "player", i, first)) {
        s.message = "That card does not fit either pile.";
        s.tone = "warn";
      }
      finished(s);
      return;
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawFelt(ctx, W, H, THEMES.navy, "Speed");
  drawText(ctx, `Computer ${s.handCpu.length + s.stockCpu.length}`, W / 2, 46, 14, "#f6e7c1");
  s.handCpu.forEach((_, i) => drawCard(ctx, { id: -1, rank: 1, suit: 0, faceUp: false, joker: false, redJoker: false }, 300 + i * 78, 64, CW, CH));

  if (s.left.length) drawCard(ctx, s.left[s.left.length - 1], 390, 270, CW, CH, { highlight: true });
  if (s.right.length) drawCard(ctx, s.right[s.right.length - 1], 580, 270, CW, CH, { highlight: true });
  drawText(ctx, "Left", 425, 384, 13, "#f6e7c1");
  drawText(ctx, "Right", 615, 384, 13, "#f6e7c1");

  s.handPlayer.forEach((card, i) => {
    const fit = canPlay(card, s.left) || canPlay(card, s.right);
    drawCard(ctx, card, 70 + i * 78, 540, CW, CH, { legal: fit });
  });
  drawText(ctx, `You ${s.handPlayer.length + s.stockPlayer.length}`, W / 2, 520, 14, "#f6e7c1");
  drawMessageBar(ctx, 160, 646, 720, 24, s.message, s.tone);
  if (s.status === "ready") drawBanner(ctx, W, H, "Speed", "Race the computer. Play a card one rank higher or lower than a center pile. Aces and kings connect.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "You won the race" : "Computer won the race", s.message, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const speed: VideoDefinition<State> = {
  slug: "speed",
  width: W,
  height: H,
  hint: "Click a card to play it on a center pile if it is one rank higher or lower. Aces and kings connect. Empty your hand and stock before the computer does.",
  startLabel: "Click to start Speed",
  touchButtons: [],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const left = s.handPlayer.length + s.stockPlayer.length;
    return {
      score: Math.max(0, 20 - left) * 25 + (s.status === "won" ? 400 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Speed",
      message: s.message,
      stats: [
        { label: "You", value: String(left) },
        { label: "CPU", value: String(s.handCpu.length + s.stockCpu.length) },
      ],
      summary: s.message,
    };
  },
};
