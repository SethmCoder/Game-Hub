import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  START_BANKROLL,
  chipSelectorLayout,
  drawBanner,
  drawButton,
  drawCard,
  drawChipSelector,
  drawEndCard,
  drawFelt,
  drawTitle,
  endedStatus,
  formatChips,
  freshDeck,
  inside,
  rankLabel,
  sessionOutcome,
  shuffle,
  text,
  type PlayingCard,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 700;
const CW = 72;
const CH = 100;

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  bet: number;
  phase: "betting" | "setting" | "result";
  player: PlayingCard[];
  dealer: PlayingCard[];
  high: number[];
  low: number[];
  message: string;
  pointerX: number;
  pointerY: number;
  result: string;
  hands: number;
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 25,
    bet: 0,
    phase: "betting",
    player: [],
    dealer: [],
    high: [],
    low: [],
    message: "Place a bet, then deal seven cards.",
    pointerX: -1,
    pointerY: -1,
    result: "",
    hands: 0,
  };
}

function rankValue(card: PlayingCard): number {
  return card.rank;
}

function evaluateFive(cards: PlayingCard[]): number {
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const suits = cards.map((c) => c.suit);
  const flush = suits.every((s) => s === suits[0]);
  const unique = [...new Set(ranks)];
  const counts = unique.map((r) => ranks.filter((x) => x === r).length).sort((a, b) => b - a);
  const wheel = ranks.join(",") === "14,5,4,3,2";
  const straight = unique.length === 5 && (ranks[0] - ranks[4] === 4 || wheel);
  const top = wheel ? 5 : ranks[0];
  let cat = 0;
  if (straight && flush) cat = 8;
  else if (counts[0] === 4) cat = 7;
  else if (counts[0] === 3 && counts[1] === 2) cat = 6;
  else if (flush) cat = 5;
  else if (straight) cat = 4;
  else if (counts[0] === 3) cat = 3;
  else if (counts[0] === 2 && counts[1] === 2) cat = 2;
  else if (counts[0] === 2) cat = 1;
  const ordered = unique.sort((a, b) => {
    const ca = ranks.filter((x) => x === a).length;
    const cb = ranks.filter((x) => x === b).length;
    return cb - ca || b - a;
  });
  return cat * 1e8 + (straight ? top : 0) * 1e6 + ordered.reduce((sum, r, i) => sum + r * 20 ** (4 - i), 0);
}

function evaluateTwo(cards: PlayingCard[]): number {
  const a = Math.max(cards[0].rank, cards[1].rank);
  const b = Math.min(cards[0].rank, cards[1].rank);
  if (cards[0].rank === cards[1].rank) return 1000 + a;
  return a * 20 + b;
}

function compareHands(playerHigh: PlayingCard[], playerLow: PlayingCard[], dealerHigh: PlayingCard[], dealerLow: PlayingCard[]): "win" | "lose" | "push" {
  const ph = evaluateFive(playerHigh);
  const dh = evaluateFive(dealerHigh);
  const pl = evaluateTwo(playerLow);
  const dl = evaluateTwo(dealerLow);
  const high = ph === dh ? 0 : ph > dh ? 1 : -1;
  const low = pl === dl ? 0 : pl > dl ? 1 : -1;
  if (high > 0 && low > 0) return "win";
  if (high < 0 && low < 0) return "lose";
  if (high === 0 && low === 0) return "lose";
  if ((high >= 0 && low <= 0) || (high <= 0 && low >= 0)) return "push";
  return high + low > 0 ? "win" : "lose";
}

function houseWay(cards: PlayingCard[]): { high: PlayingCard[]; low: PlayingCard[] } {
  let best: { high: PlayingCard[]; low: PlayingCard[]; score: number } | null = null;
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const low = [cards[i], cards[j]];
      const high = cards.filter((_, idx) => idx !== i && idx !== j);
      if (evaluateTwo(low) > bestTwoInFive(high)) continue;
      const score = evaluateFive(high) + evaluateTwo(low) * 10;
      if (!best || score > best.score) best = { high, low, score };
    }
  }
  if (best) return best;
  const sorted = cards.slice().sort((a, b) => b.rank - a.rank);
  return { high: sorted.slice(0, 5), low: sorted.slice(5) };
}

function bestTwoInFive(cards: PlayingCard[]): number {
  let best = 0;
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) best = Math.max(best, evaluateTwo([cards[i], cards[j]]));
  }
  return best;
}

function deal(s: State): void {
  if (s.bet <= 0 || s.bet > s.bankroll) {
    s.message = "Place a bet within your bankroll.";
    return;
  }
  s.bankroll -= s.bet;
  const deck = shuffle(freshDeck());
  s.player = deck.splice(0, 7);
  s.dealer = deck.splice(0, 7);
  s.high = [];
  s.low = [];
  s.phase = "setting";
  s.message = "Choose five cards for the high hand. The other two become the low hand.";
}

function settle(s: State): void {
  if (s.high.length !== 5 || s.low.length !== 2) return;
  const playerHigh = s.high.map((i) => s.player[i]);
  const playerLow = s.low.map((i) => s.player[i]);
  if (evaluateTwo(playerLow) > bestTwoInFive(playerHigh)) {
    s.message = "The low hand cannot beat the high hand.";
    return;
  }
  const house = houseWay(s.dealer);
  const outcome = compareHands(playerHigh, playerLow, house.high, house.low);
  if (outcome === "win") {
    s.bankroll += s.bet * 2;
    s.result = `You won ${formatChips(s.bet)}. Dealer high ${handName(house.high)}.`;
  } else if (outcome === "push") {
    s.bankroll += s.bet;
    s.result = "Split decision. Bet returned.";
  } else {
    s.result = "Dealer wins. Copies go to the house.";
  }
  s.phase = "result";
  s.hands += 1;
  s.message = s.result;
  if (s.bankroll <= 0) finish(s, "You ran out of chips.");
}

function handName(cards: PlayingCard[]): string {
  const score = evaluateFive(cards);
  const cat = Math.floor(score / 1e8);
  return ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"][cat];
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  if (s.phase === "betting") s.bankroll += 0;
  const chips = s.bankroll + (s.phase === "betting" ? s.bet : 0);
  if (s.phase !== "betting" && s.phase !== "result") s.bankroll += s.bet;
  s.status = sessionOutcome(s.bankroll);
  s.message = detail;
  void chips;
}

const BUTTONS: UiButton[] = [
  { id: "deal", label: "Deal", sub: "Space", x: 760, y: 620, w: 120, h: 50, tone: "green" },
  { id: "set", label: "Set hand", sub: "Enter", x: 760, y: 620, w: 130, h: 50, tone: "green" },
  { id: "house", label: "House way", sub: "H", x: 620, y: 620, w: 120, h: 50, tone: "dark" },
  { id: "next", label: "Next hand", sub: "Space", x: 760, y: 620, w: 130, h: 50, tone: "green" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 24, w: 120, h: 44, tone: "red" },
];

function visibleButtons(s: State): UiButton[] {
  if (s.phase === "betting") return [BUTTONS[0], BUTTONS[4]];
  if (s.phase === "setting") return [BUTTONS[1], BUTTONS[2], BUTTONS[4]];
  return [BUTTONS[3], BUTTONS[4]];
}

function update(s: State, input: FrameInput): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  const click = input.pointer.released;
  if ((click && inside(BUTTONS[4], s.pointerX, s.pointerY)) || input.pressed("x")) {
    if (s.phase === "setting") s.bankroll += s.bet;
    finish(s, "You left the table.");
    return;
  }
  if (s.phase === "betting") {
    const chips = chipSelectorLayout(40, 620);
    if (click) {
      for (const chip of chips) {
        if (inside(chip.rect, s.pointerX, s.pointerY) && chip.value <= s.bankroll) s.chip = chip.value;
      }
      if (inside({ x: 430, y: 430, w: 240, h: 80 }, s.pointerX, s.pointerY) && s.bet + s.chip <= s.bankroll) {
        s.bet += s.chip;
      }
    }
    if (input.pressed("c")) s.bet = 0;
    if ((click && inside(BUTTONS[0], s.pointerX, s.pointerY)) || input.pressed("space")) deal(s);
    return;
  }
  if (s.phase === "setting") {
    if (click) {
      s.player.forEach((_, i) => {
        const x = 180 + i * 86;
        const y = 430;
        if (inside({ x, y, w: CW, h: CH }, s.pointerX, s.pointerY)) {
          if (s.high.includes(i)) s.high = s.high.filter((n) => n !== i);
          else if (s.low.includes(i)) s.low = s.low.filter((n) => n !== i);
          else if (s.high.length < 5) s.high.push(i);
          else if (s.low.length < 2) s.low.push(i);
        }
      });
    }
    if ((click && inside(BUTTONS[2], s.pointerX, s.pointerY)) || input.pressed("h")) {
      const set = houseWay(s.player);
      s.high = set.high.map((card) => s.player.indexOf(card));
      s.low = set.low.map((card) => s.player.indexOf(card));
    }
    if ((click && inside(BUTTONS[1], s.pointerX, s.pointerY)) || input.pressed("enter")) {
      if (s.high.length !== 5) {
        const rest = s.player.map((_, i) => i).filter((i) => !s.high.includes(i));
        s.low = rest.slice(0, 2);
      }
      settle(s);
    }
    return;
  }
  if (s.phase === "result" && ((click && inside(BUTTONS[3], s.pointerX, s.pointerY)) || input.pressed("space"))) {
    s.bet = 0;
    s.phase = "betting";
    s.player = [];
    s.dealer = [];
    s.message = "Place a bet, then deal seven cards.";
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Pai Gow Poker", "Virtual chips · split seven cards into a high hand and a low hand", W);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 36, 36, 16, CREAM, "left", 700);
  text(ctx, `Bet ${formatChips(s.bet)}`, 36, 60, 14, GOLD, "left", 700);

  s.dealer.forEach((card, i) => drawCard(ctx, card, 200 + i * 86, 110, CW, CH, s.phase === "result"));
  if (s.phase !== "result") text(ctx, "Dealer", W / 2, 96, 14, CREAM);

  if (s.phase === "setting" || s.phase === "result") {
    const highCards = s.phase === "result" ? s.high.map((i) => s.player[i]) : [];
    const lowCards = s.phase === "result" ? s.low.map((i) => s.player[i]) : [];
    if (s.phase === "result") {
      highCards.forEach((card, i) => drawCard(ctx, card, 180 + i * 80, 280, CW, CH, true));
      lowCards.forEach((card, i) => drawCard(ctx, card, 640 + i * 80, 280, CW, CH, true));
      text(ctx, "Your high", 340, 400, 13, GOLD);
      text(ctx, "Your low", 720, 400, 13, GOLD);
    } else {
      s.player.forEach((card, i) => {
        const y = s.high.includes(i) ? 400 : s.low.includes(i) ? 418 : 430;
        drawCard(ctx, card, 180 + i * 86, y, CW, CH, true);
      });
      text(ctx, `High ${s.high.length}/5 · Low ${s.low.length}/2`, W / 2, 400, 14, CREAM);
    }
  }

  if (s.phase === "betting") {
    drawChipSelector(ctx, chipSelectorLayout(40, 620), s.chip, s.pointerX, s.pointerY, s.bankroll);
    ctx.strokeStyle = GOLD;
    ctx.strokeRect(430, 430, 240, 80);
    text(ctx, "Click to add the selected chip", 550, 470, 14, CREAM);
  }
  for (const b of visibleButtons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));
  text(ctx, s.message, W / 2, 590, 15, CREAM);
  if (s.status === "ready") drawBanner(ctx, "Bet with virtual chips, then split seven cards into a high hand and a low hand.", 180, 250, 740);
  drawEndCard(ctx, W, H, s.status, s.bankroll, s.message);
  void rankLabel;
}

export const paiGowPoker: VideoDefinition<State> = {
  slug: "pai-gow-poker",
  width: W,
  height: H,
  hint: "Place a virtual-chip bet and deal. Choose five cards for the high hand and two for the low hand. The low hand must not beat the high hand. Win both comparisons to collect. Cash out to finish the session.",
  startLabel: "Click to sit at Pai Gow Poker",
  touchButtons: [
    { label: "Deal", key: "space" },
    { label: "House way", key: "h" },
    { label: "Cash out", key: "x" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: Math.max(0, Math.round(s.bankroll)),
      status: s.status,
      title: s.status === "won" ? "Session won" : s.status === "over" ? "Session over" : "Pai Gow Poker",
      message: s.message,
      stats: [
        { label: "Chips", value: formatChips(s.bankroll) },
        { label: "Bet", value: formatChips(s.bet) },
        { label: "Hands", value: String(s.hands) },
      ],
      summary: `Pai Gow Poker • ${formatChips(s.bankroll)} chips`,
    };
  },
};
