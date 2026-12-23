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
  sessionOutcome,
  shuffle,
  text,
  type PlayingCard,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 700;
const CW = 74;
const CH = 104;

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  unit: number;
  bets: [number, number, number];
  phase: "betting" | "decide1" | "decide2" | "result";
  player: PlayingCard[];
  community: PlayingCard[];
  revealed: number;
  message: string;
  pointerX: number;
  pointerY: number;
  hands: number;
  lastWin: number;
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 10,
    unit: 0,
    bets: [0, 0, 0],
    phase: "betting",
    player: [],
    community: [],
    revealed: 0,
    message: "Choose a chip and place three equal bets.",
    pointerX: -1,
    pointerY: -1,
    hands: 0,
    lastWin: 0,
  };
}

function evaluate(cards: PlayingCard[]): { name: string; pay: number } {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const unique = [...new Set(ranks)];
  const counts = unique.map((r) => ranks.filter((x) => x === r).length).sort((a, b) => b - a);
  const wheel = ranks.join(",") === "14,5,4,3,2";
  const straight = unique.length === 5 && (ranks[0] - ranks[4] === 4 || wheel);
  const pairRank = unique.find((r) => ranks.filter((x) => x === r).length === 2) ?? 0;
  if (straight && flush && (ranks[0] === 14 && ranks[1] === 13 || wheel && false)) return { name: "Royal flush", pay: 1000 };
  if (straight && flush && ranks[0] === 14 && ranks[4] === 10) return { name: "Royal flush", pay: 1000 };
  if (straight && flush) return { name: "Straight flush", pay: 200 };
  if (counts[0] === 4) return { name: "Four of a kind", pay: 50 };
  if (counts[0] === 3 && counts[1] === 2) return { name: "Full house", pay: 11 };
  if (flush) return { name: "Flush", pay: 8 };
  if (straight) return { name: "Straight", pay: 5 };
  if (counts[0] === 3) return { name: "Three of a kind", pay: 3 };
  if (counts[0] === 2 && counts[1] === 2) return { name: "Two pair", pay: 2 };
  if (counts[0] === 2 && pairRank >= 10) return { name: "Pair of tens or better", pay: 1 };
  return { name: "No payout", pay: 0 };
}

function deal(s: State): void {
  const total = s.unit * 3;
  if (s.unit <= 0 || total > s.bankroll) {
    s.message = "Place three equal bets within your bankroll.";
    return;
  }
  s.bankroll -= total;
  s.bets = [s.unit, s.unit, s.unit];
  const deck = shuffle(freshDeck());
  s.player = deck.splice(0, 3);
  s.community = deck.splice(0, 2);
  s.revealed = 0;
  s.phase = "decide1";
  s.message = "Pull the first bet back, or let it ride.";
}

function settle(s: State): void {
  const hand = [...s.player, ...s.community];
  const result = evaluate(hand);
  let payout = 0;
  for (const bet of s.bets) {
    if (bet <= 0) continue;
    payout += result.pay > 0 ? bet * (result.pay + 1) : 0;
  }
  s.bankroll += payout;
  s.lastWin = payout;
  s.revealed = 2;
  s.phase = "result";
  s.hands += 1;
  s.message = `${result.name}. ${payout > 0 ? `Returned ${formatChips(payout)}.` : "Bets lost."}`;
  if (s.bankroll <= 0) {
    s.status = "over";
    s.message = "You ran out of chips. Session over.";
  }
}

const BUTTONS: UiButton[] = [
  { id: "deal", label: "Deal", sub: "Space", x: 780, y: 620, w: 120, h: 50, tone: "green" },
  { id: "ride", label: "Let it ride", sub: "R", x: 620, y: 620, w: 140, h: 50, tone: "green" },
  { id: "pull", label: "Pull bet", sub: "U", x: 780, y: 620, w: 130, h: 50, tone: "dark" },
  { id: "next", label: "Next hand", sub: "Space", x: 780, y: 620, w: 130, h: 50, tone: "green" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 24, w: 120, h: 44, tone: "red" },
];

function finish(s: State): void {
  if (endedStatus(s.status)) return;
  if (s.phase === "betting") s.bankroll += 0;
  if (s.phase === "decide1" || s.phase === "decide2") s.bankroll += s.bets[0] + s.bets[1] + s.bets[2];
  s.status = sessionOutcome(s.bankroll);
}

function update(s: State, input: FrameInput): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  const click = input.pointer.released;
  if ((click && inside(BUTTONS[4], s.pointerX, s.pointerY)) || input.pressed("x")) {
    finish(s);
    return;
  }
  if (s.phase === "betting") {
    if (click) {
      for (const chip of chipSelectorLayout(40, 620)) {
        if (inside(chip.rect, s.pointerX, s.pointerY) && chip.value * 3 <= s.bankroll) {
          s.chip = chip.value;
          s.unit = chip.value;
        }
      }
    }
    if ((click && inside(BUTTONS[0], s.pointerX, s.pointerY)) || input.pressed("space")) deal(s);
    return;
  }
  if (s.phase === "decide1" || s.phase === "decide2") {
    const pull = (click && inside(BUTTONS[2], s.pointerX, s.pointerY)) || input.pressed("u");
    const ride = (click && inside(BUTTONS[1], s.pointerX, s.pointerY)) || input.pressed("r") || input.pressed("space");
    if (!pull && !ride) return;
    const slot = s.phase === "decide1" ? 0 : 1;
    if (pull) {
      s.bankroll += s.bets[slot];
      s.bets[slot] = 0;
    }
    if (s.phase === "decide1") {
      s.revealed = 1;
      s.phase = "decide2";
      s.message = "Pull the second bet back, or let it ride.";
    } else settle(s);
    return;
  }
  if (s.phase === "result" && ((click && inside(BUTTONS[3], s.pointerX, s.pointerY)) || input.pressed("space"))) {
    s.unit = 0;
    s.phase = "betting";
    s.player = [];
    s.community = [];
    s.message = "Choose a chip and place three equal bets.";
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Let It Ride", "Virtual chips · three bets, two chances to pull one back", W);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 36, 36, 16, CREAM, "left", 700);

  s.community.forEach((card, i) => drawCard(ctx, card, 430 + i * 90, 150, CW, CH, s.revealed > i || s.phase === "result"));
  s.player.forEach((card, i) => drawCard(ctx, card, 390 + i * 90, 340, CW, CH, s.phase !== "betting"));

  const labels = ["Bet 1", "Bet 2", "Bet 3"];
  labels.forEach((label, i) => {
    text(ctx, `${label} ${formatChips(s.phase === "betting" ? s.unit : s.bets[i])}`, 250 + i * 200, 500, 14, GOLD);
  });

  if (s.phase === "betting") drawChipSelector(ctx, chipSelectorLayout(40, 620), s.chip, s.pointerX, s.pointerY, Math.floor(s.bankroll / 3));
  const buttons =
    s.phase === "betting" ? [BUTTONS[0], BUTTONS[4]] : s.phase === "result" ? [BUTTONS[3], BUTTONS[4]] : [BUTTONS[1], BUTTONS[2], BUTTONS[4]];
  for (const b of buttons) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));
  text(ctx, s.message, W / 2, 580, 15, CREAM);
  text(ctx, "Pays 1:1 for tens or better, up to 1000:1 for a royal flush.", W / 2, 92, 13, "rgba(247,240,220,0.75)");
  if (s.status === "ready") drawBanner(ctx, "Place three equal virtual-chip bets, then choose which bets ride.", 180, 250, 740);
  drawEndCard(ctx, W, H, s.status, s.bankroll, s.message);
}

export const letItRide: VideoDefinition<State> = {
  slug: "let-it-ride",
  width: W,
  height: H,
  hint: "Place three equal bets with virtual chips. After seeing your three cards, pull the first bet or let it ride. After the first community card, decide on the second bet. The third bet always stays. Cash out to finish.",
  startLabel: "Click to sit at Let It Ride",
  touchButtons: [
    { label: "Ride", key: "r" },
    { label: "Pull", key: "u" },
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
      title: s.status === "won" ? "Session won" : s.status === "over" ? "Session over" : "Let It Ride",
      message: s.message,
      stats: [
        { label: "Chips", value: formatChips(s.bankroll) },
        { label: "Hands", value: String(s.hands) },
      ],
      summary: `Let It Ride • ${formatChips(s.bankroll)} chips`,
    };
  },
};
