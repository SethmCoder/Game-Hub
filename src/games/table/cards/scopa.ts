import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  THEMES,
  drawBanner,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawText,
  shuffle,
  type Card,
  makeCard,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 62;
const CH = 88;

interface State {
  status: VideoStatus;
  deck: Card[];
  table: Card[];
  player: Card[];
  cpu: Card[];
  playerTake: Card[];
  cpuTake: Card[];
  playerScope: number;
  cpuScope: number;
  playerScore: number;
  cpuScore: number;
  turn: "player" | "computer";
  dealer: "player" | "computer";
  selected: number;
  think: number;
  lastTaker: "player" | "computer" | null;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  handOver: boolean;
}

function scopaDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of [0, 1, 2, 3] as const) {
    for (const rank of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) deck.push(makeCard(rank, suit, true));
  }
  return deck;
}

function valueOf(card: Card): number {
  return card.rank;
}

function dealHand(s: State): void {
  if (s.deck.length < 6) {
    scoreHand(s);
    return;
  }
  s.player = s.deck.splice(0, 3);
  s.cpu = s.deck.splice(0, 3);
  s.turn = s.dealer === "player" ? "computer" : "player";
  s.selected = -1;
  s.message = s.turn === "player" ? "Play a card. Match a table card, or capture cards that add up to it." : "Computer is playing…";
  s.think = 0.6;
}

function create(): State {
  const s: State = {
    status: "ready",
    deck: [],
    table: [],
    player: [],
    cpu: [],
    playerTake: [],
    cpuTake: [],
    playerScope: 0,
    cpuScope: 0,
    playerScore: 0,
    cpuScore: 0,
    turn: "player",
    dealer: "computer",
    selected: -1,
    think: 0,
    lastTaker: null,
    message: "",
    tone: "info",
    handOver: false,
  };
  startRound(s);
  s.status = "ready";
  return s;
}

function startRound(s: State): void {
  s.deck = shuffle(scopaDeck());
  s.table = s.deck.splice(0, 4);
  s.playerTake = [];
  s.cpuTake = [];
  s.playerScope = 0;
  s.cpuScope = 0;
  s.lastTaker = null;
  s.handOver = false;
  dealHand(s);
}

function combinations(cards: Card[], target: number): Card[][] {
  const out: Card[][] = [];
  const walk = (start: number, picked: Card[], sum: number) => {
    if (sum === target && picked.length) {
      out.push(picked.slice());
      return;
    }
    if (sum >= target) return;
    for (let i = start; i < cards.length; i++) {
      picked.push(cards[i]);
      walk(i + 1, picked, sum + valueOf(cards[i]));
      picked.pop();
    }
  };
  walk(0, [], 0);
  return out;
}

function capturesFor(table: Card[], card: Card): Card[][] {
  const matches = table.filter((c) => valueOf(c) === valueOf(card)).map((c) => [c]);
  if (matches.length) return matches;
  return combinations(table, valueOf(card));
}

function removeCards(table: Card[], taken: Card[]): Card[] {
  const ids = new Set(taken.map((c) => c.id));
  return table.filter((c) => !ids.has(c.id));
}

function playCard(s: State, who: "player" | "computer", index: number, chosen: Card[] | null): void {
  const hand = who === "player" ? s.player : s.cpu;
  const card = hand[index];
  if (!card) return;
  const options = capturesFor(s.table, card);
  hand.splice(index, 1);
  if (options.length) {
    const take = chosen && options.some((opt) => opt.length === chosen.length && opt.every((c) => chosen.some((x) => x.id === c.id))) ? chosen : options[0];
    s.table = removeCards(s.table, take);
    const pile = who === "player" ? s.playerTake : s.cpuTake;
    pile.push(card, ...take);
    s.lastTaker = who;
    const lastCards = s.deck.length === 0 && s.player.length === 0 && s.cpu.length === 0;
    if (s.table.length === 0 && !lastCards) {
      if (who === "player") s.playerScope += 1;
      else s.cpuScope += 1;
      s.message = who === "player" ? "Scopa!" : "Computer scored a scopa.";
      s.tone = "good";
    } else s.message = who === "player" ? "Captured." : "Computer captured.";
  } else {
    s.table.push(card);
    s.message = who === "player" ? "Card placed on the table." : "Computer placed a card.";
  }
  s.selected = -1;
  if (s.player.length === 0 && s.cpu.length === 0) {
    if (s.deck.length === 0) {
      if (s.lastTaker === "player") s.playerTake.push(...s.table.splice(0));
      else if (s.lastTaker === "computer") s.cpuTake.push(...s.table.splice(0));
      scoreHand(s);
      return;
    }
    dealHand(s);
    return;
  }
  s.turn = who === "player" ? "computer" : "player";
  s.think = 0.55;
}

function primiera(cards: Card[]): number {
  const best = [0, 0, 0, 0];
  const points = (rank: number) => (rank === 7 ? 21 : rank === 6 ? 18 : rank === 1 ? 16 : rank === 5 ? 15 : rank === 4 ? 14 : rank === 3 ? 13 : rank === 2 ? 12 : 10);
  for (const card of cards) best[card.suit] = Math.max(best[card.suit], points(card.rank));
  return best.reduce((a, b) => a + b, 0);
}

function scoreHand(s: State): void {
  const p = s.playerTake;
  const c = s.cpuTake;
  let ps = s.playerScope;
  let cs = s.cpuScope;
  if (p.length > c.length) ps += 1;
  else if (c.length > p.length) cs += 1;
  const pCoins = p.filter((card) => card.suit === 2).length;
  const cCoins = c.filter((card) => card.suit === 2).length;
  if (pCoins > cCoins) ps += 1;
  else if (cCoins > pCoins) cs += 1;
  if (p.some((card) => card.suit === 2 && card.rank === 7)) ps += 1;
  if (c.some((card) => card.suit === 2 && card.rank === 7)) cs += 1;
  if (primiera(p) > primiera(c)) ps += 1;
  else if (primiera(c) > primiera(p)) cs += 1;
  s.playerScore += ps;
  s.cpuScore += cs;
  s.handOver = true;
  s.message = `Hand scored. You ${ps}, computer ${cs}.`;
  if (s.playerScore >= 11 || s.cpuScore >= 11) {
    if (s.playerScore === s.cpuScore) {
      s.dealer = s.dealer === "player" ? "computer" : "player";
      startRound(s);
      s.message = "Tied at 11 or more. Another hand.";
      return;
    }
    s.status = s.playerScore > s.cpuScore ? "won" : "over";
    s.message = s.status === "won" ? `You won ${s.playerScore} to ${s.cpuScore}.` : `Computer won ${s.cpuScore} to ${s.playerScore}.`;
    return;
  }
  s.dealer = s.dealer === "player" ? "computer" : "player";
}

function cpuPlay(s: State): void {
  let best = 0;
  let bestScore = -1;
  let bestTake: Card[] | null = null;
  s.cpu.forEach((card, index) => {
    const options = capturesFor(s.table, card);
    const take = options.sort((a, b) => b.length - a.length)[0] ?? null;
    let score = take ? take.length * 3 : 0;
    if (take?.some((c) => c.suit === 2 && c.rank === 7)) score += 8;
    if (take?.some((c) => c.rank === 7)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = index;
      bestTake = take;
    }
  });
  playCard(s, "computer", best, bestTake);
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  if (s.handOver) {
    if (input.pointer.released || input.pressed("space")) startRound(s);
    return;
  }
  if (s.turn === "computer") {
    s.think -= dt;
    if (s.think <= 0) cpuPlay(s);
    return;
  }
  if (!input.pointer.released) return;
  for (let i = 0; i < s.player.length; i++) {
    const x = 360 + i * 80;
    const y = 560;
    if (input.pointer.x >= x && input.pointer.x <= x + CW && input.pointer.y >= y && input.pointer.y <= y + CH) {
      s.selected = i;
      const options = capturesFor(s.table, s.player[i]);
      if (options.length <= 1) playCard(s, "player", i, options[0] ?? null);
      else s.message = "Click the table cards to capture, or click the card again to take the first set.";
      return;
    }
  }
  if (s.selected >= 0) {
    const card = s.player[s.selected];
    const options = capturesFor(s.table, card);
    const clicked = s.table.find((tableCard, i) => {
      const x = 180 + i * 74;
      return input.pointer.x >= x && input.pointer.x <= x + CW && input.pointer.y >= 300 && input.pointer.y <= 300 + CH;
    });
    if (clicked) {
      const match = options.find((opt) => opt.some((c) => c.id === clicked.id));
      if (match) playCard(s, "player", s.selected, match);
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawFelt(ctx, W, H, THEMES.olive, "Scopa");
  drawText(ctx, `You ${s.playerScore}  ·  Computer ${s.cpuScore}`, W / 2, 42, 16, "#f6e7c1");
  s.cpu.forEach((_, i) => drawCard(ctx, { id: -2, rank: 1, suit: 0, faceUp: false, joker: false, redJoker: false }, 400 + i * 70, 64, CW, CH));
  s.table.forEach((card, i) => drawCard(ctx, card, 180 + i * 74, 300, CW, CH, { highlight: s.selected >= 0 }));
  s.player.forEach((card, i) => drawCard(ctx, card, 360 + i * 80, 560, CW, CH, { selected: s.selected === i }));
  drawText(ctx, `Captured ${s.playerTake.length} · Scope ${s.playerScope}`, 40, 660, 13, "#f6e7c1", "left");
  drawMessageBar(ctx, 250, 656, 700, 26, s.message, s.tone);
  if (s.handOver && s.status === "playing") drawBanner(ctx, W, H, "Hand over", `${s.message} Click to deal the next hand.`, "ready");
  if (s.status === "ready") drawBanner(ctx, W, H, "Scopa", "Capture a matching card, or cards that add up to your card. Clear the table for a scopa. First to 11 wins.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "You won Scopa" : "Computer won Scopa", s.message, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const scopa: VideoDefinition<State> = {
  slug: "scopa",
  width: W,
  height: H,
  hint: "Play a card to capture a table card of the same value, or a set of cards that add up to it. If a match exists, you must take a match. Clearing the table scores a scopa. First to 11 points wins.",
  startLabel: "Click to deal Scopa",
  touchButtons: [],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.playerScore * 40 + (s.status === "won" ? 300 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Scopa",
      message: s.message,
      stats: [
        { label: "You", value: String(s.playerScore) },
        { label: "CPU", value: String(s.cpuScore) },
      ],
      summary: s.message,
    };
  },
};
