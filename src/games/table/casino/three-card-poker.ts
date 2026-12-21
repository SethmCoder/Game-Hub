import {
  burst,
  updateParticles,
  type FrameInput,
  type Particle,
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
  drawChipStack,
  drawEndCard,
  drawFelt,
  drawPanel,
  drawSparkles,
  drawTitle,
  endedStatus,
  fitText,
  formatChips,
  freshDeck,
  inside,
  rankLabel,
  sessionOutcome,
  shuffle,
  text,
  type PlayingCard,
  type Rect,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_HANDS = 15;

export type HandCategory = "straight-flush" | "three-kind" | "straight" | "flush" | "pair" | "high-card";

export const CATEGORY_RANK: Record<HandCategory, number> = {
  "straight-flush": 6,
  "three-kind": 5,
  straight: 4,
  flush: 3,
  pair: 2,
  "high-card": 1,
};

export const CATEGORY_NAME: Record<HandCategory, string> = {
  "straight-flush": "Straight Flush",
  "three-kind": "Three of a Kind",
  straight: "Straight",
  flush: "Flush",
  pair: "Pair",
  "high-card": "High Card",
};

export interface HandValue {
  category: HandCategory;
  /** Tie-break ranks, highest first. */
  ranks: number[];
  name: string;
}

function isStraight(ranksDesc: number[]): { straight: boolean; high: number } {
  const [a, b, c] = ranksDesc;
  if (a === 14 && b === 3 && c === 2) return { straight: true, high: 3 };
  if (a - 1 === b && b - 1 === c) return { straight: true, high: a };
  return { straight: false, high: a };
}

export function evaluateThreeCard(cards: PlayingCard[]): HandValue {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const { straight, high } = isStraight(ranks);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);

  let category: HandCategory;
  let order = ranks;
  if (straight && flush) category = "straight-flush";
  else if ([...counts.values()].includes(3)) category = "three-kind";
  else if (straight) category = "straight";
  else if (flush) category = "flush";
  else if ([...counts.values()].includes(2)) {
    category = "pair";
    const pairRank = [...counts.entries()].find(([, count]) => count === 2)![0];
    const kicker = ranks.find((r) => r !== pairRank)!;
    order = [pairRank, kicker];
  } else category = "high-card";

  if (straight) order = [high, ...ranks.filter((r) => r !== high)];
  if (category === "straight-flush" || category === "straight") {
    // Wheel A-2-3 ranks below every other straight, with 3 as its high card.
    order = high === 3 && ranks[0] === 14 ? [3, 2, 1] : [high];
  }

  let name = CATEGORY_NAME[category];
  if (category === "high-card") name = `${rankLabel(ranks[0])} High`;
  if (category === "pair") name = `Pair of ${rankLabel(order[0])}s`;
  if (category === "three-kind") name = `Three ${rankLabel(ranks[0])}s`;
  return { category, ranks: order, name };
}

export function compareHands(a: HandValue, b: HandValue): number {
  const diff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
  if (diff !== 0) return diff;
  const len = Math.max(a.ranks.length, b.ranks.length);
  for (let i = 0; i < len; i++) {
    const d = (a.ranks[i] ?? 0) - (b.ranks[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function dealerQualifies(hand: HandValue): boolean {
  if (hand.category !== "high-card") return true;
  return hand.ranks[0] >= 12;
}

/** Ante bonus profit multiplier. Paid when the player plays, regardless of the dealer. */
export function anteBonusMultiplier(category: HandCategory): number {
  if (category === "straight-flush") return 5;
  if (category === "three-kind") return 4;
  if (category === "straight") return 1;
  return 0;
}

/** Pair Plus profit multiplier. */
export function pairPlusMultiplier(category: HandCategory): number {
  switch (category) {
    case "straight-flush":
      return 40;
    case "three-kind":
      return 30;
    case "straight":
      return 6;
    case "flush":
      return 3;
    case "pair":
      return 1;
    default:
      return 0;
  }
}

export interface HandSettlement {
  returned: number;
  anteResult: string;
  playResult: string;
  bonus: number;
  pairPlus: number;
  outcome: "win" | "lose" | "push" | "fold";
}

export function settleThreeCard(
  player: PlayingCard[],
  dealer: PlayingCard[],
  ante: number,
  play: number,
  pairPlusBet: number,
  folded: boolean
): HandSettlement {
  const p = evaluateThreeCard(player);
  const d = evaluateThreeCard(dealer);
  let returned = 0;
  const ppMult = pairPlusMultiplier(p.category);
  const pairPlus = pairPlusBet > 0 && ppMult > 0 ? pairPlusBet * (ppMult + 1) : 0;
  returned += pairPlus;

  if (folded) {
    return {
      returned,
      anteResult: "Ante lost",
      playResult: "Folded",
      bonus: 0,
      pairPlus,
      outcome: "fold",
    };
  }

  const bonusMult = anteBonusMultiplier(p.category);
  const bonus = ante * bonusMult;
  returned += bonus;

  let anteResult: string;
  let playResult: string;
  let outcome: HandSettlement["outcome"];
  if (!dealerQualifies(d)) {
    returned += ante * 2 + play;
    anteResult = "Ante wins 1:1";
    playResult = "Play pushes";
    outcome = "win";
  } else {
    const cmp = compareHands(p, d);
    if (cmp > 0) {
      returned += ante * 2 + play * 2;
      anteResult = "Ante wins 1:1";
      playResult = "Play wins 1:1";
      outcome = "win";
    } else if (cmp < 0) {
      anteResult = "Ante lost";
      playResult = "Play lost";
      outcome = "lose";
    } else {
      returned += ante + play;
      anteResult = "Ante pushes";
      playResult = "Play pushes";
      outcome = "push";
    }
  }
  return { returned, anteResult, playResult, bonus, pairPlus, outcome };
}

type Phase = "betting" | "dealing" | "decision" | "reveal" | "result";

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  ante: number;
  pairPlus: number;
  play: number;
  lastAnte: number;
  lastPairPlus: number;
  player: PlayingCard[];
  dealer: PlayingCard[];
  phase: Phase;
  dealT: number;
  revealT: number;
  hands: number;
  message: string;
  tone: "neutral" | "win" | "lose";
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  lastNet: number;
  settlement: HandSettlement | null;
  history: string[];
}

const CHIPS = chipSelectorLayout(32, 610, 46, 7);

const ANTE_SPOT: Rect = { x: 392, y: 456, w: 130, h: 78 };
const PLAY_SPOT: Rect = { x: 578, y: 456, w: 130, h: 78 };
const PAIR_SPOT: Rect = { x: 206, y: 456, w: 130, h: 78 };

const BUTTONS: UiButton[] = [
  { id: "deal", label: "Deal", sub: "Space", x: 760, y: 604, w: 120, h: 54, tone: "green" },
  { id: "play", label: "Play", sub: "Space", x: 760, y: 604, w: 120, h: 54, tone: "green" },
  { id: "fold", label: "Fold", sub: "F", x: 890, y: 604, w: 100, h: 54, tone: "red" },
  { id: "clear", label: "Clear", sub: "C", x: 650, y: 604, w: 96, h: 54, tone: "dark" },
  { id: "repeat", label: "Repeat", sub: "R", x: 540, y: 604, w: 96, h: 54, tone: "dark" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 26, w: 120, h: 44, tone: "red" },
];

function onTable(s: State): number {
  return s.ante + s.pairPlus + s.play;
}

function wealth(s: State): number {
  return s.bankroll + onTable(s);
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 10,
    ante: 0,
    pairPlus: 0,
    play: 0,
    lastAnte: 0,
    lastPairPlus: 0,
    player: [],
    dealer: [],
    phase: "betting",
    dealT: 0,
    revealT: 0,
    hands: 0,
    message: "Place an Ante bet, and optionally Pair Plus, then deal.",
    tone: "neutral",
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    lastNet: 0,
    settlement: null,
    history: [],
  };
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  if (s.phase === "betting") {
    s.bankroll += onTable(s);
    s.ante = 0;
    s.pairPlus = 0;
    s.play = 0;
  }
  const chips = wealth(s);
  s.status = sessionOutcome(chips);
  s.endDetail = detail;
  s.message =
    s.status === "won"
      ? `You finished ahead with ${formatChips(chips)} chips.`
      : chips <= 0
        ? "You ran out of chips. Session over."
        : `Session finished with ${formatChips(chips)} chips.`;
}

function clearBets(s: State): void {
  if (s.phase !== "betting" && s.phase !== "result") return;
  s.bankroll += s.ante + s.pairPlus;
  s.ante = 0;
  s.pairPlus = 0;
  s.message = "Bets cleared.";
  s.tone = "neutral";
}

function addToSpot(s: State, spot: "ante" | "pairPlus"): void {
  if (s.bankroll < s.chip) {
    s.message = "Not enough chips for that chip.";
    s.tone = "lose";
    return;
  }
  s.bankroll -= s.chip;
  if (spot === "ante") s.ante += s.chip;
  else s.pairPlus += s.chip;
  s.message = `${spot === "ante" ? "Ante" : "Pair Plus"}: ${formatChips(spot === "ante" ? s.ante : s.pairPlus)} chips.`;
  s.tone = "neutral";
  if (spot === "ante" && s.bankroll < s.ante) {
    s.message += " You will need the same amount again to Play.";
  }
}

function repeat(s: State): void {
  if (s.phase !== "betting" && s.phase !== "result") return;
  if (s.lastAnte <= 0) {
    s.message = "No previous bet to repeat.";
    return;
  }
  clearBets(s);
  const cost = s.lastAnte + s.lastPairPlus;
  if (cost > s.bankroll) {
    s.message = "Not enough chips to repeat the previous bets.";
    s.tone = "lose";
    return;
  }
  s.ante = s.lastAnte;
  s.pairPlus = s.lastPairPlus;
  s.bankroll -= cost;
  s.message = "Previous bets repeated.";
}

function deal(s: State): void {
  if (s.phase !== "betting" && s.phase !== "result") return;
  if (s.ante <= 0 && s.pairPlus <= 0) {
    s.message = "Place an Ante or Pair Plus bet before dealing.";
    s.tone = "lose";
    return;
  }
  if (s.ante <= 0) {
    s.message = "An Ante bet is required to play against the dealer. Pair Plus can be added beside it.";
    s.tone = "lose";
    return;
  }
  s.lastAnte = s.ante;
  s.lastPairPlus = s.pairPlus;
  const deck = shuffle(freshDeck());
  s.player = [deck[0], deck[2], deck[4]];
  s.dealer = [deck[1], deck[3], deck[5]];
  s.play = 0;
  s.phase = "dealing";
  s.dealT = 0;
  s.revealT = 0;
  s.settlement = null;
  s.message = "Dealing…";
  s.tone = "neutral";
}

function decide(s: State, action: "play" | "fold"): void {
  if (s.phase !== "decision") return;
  if (action === "play") {
    if (s.bankroll < s.ante) {
      s.message = `You need ${formatChips(s.ante)} chips to match the Ante with a Play bet. You can Fold.`;
      s.tone = "lose";
      return;
    }
    s.bankroll -= s.ante;
    s.play = s.ante;
  }
  s.phase = "reveal";
  s.revealT = 0;
  s.message = action === "play" ? "Dealer reveals…" : "You folded. Dealer reveals…";
  (s as State & { folded?: boolean }).folded = action === "fold";
}

function settle(s: State): void {
  const folded = Boolean((s as State & { folded?: boolean }).folded);
  const staked = s.ante + s.play + s.pairPlus;
  const result = settleThreeCard(s.player, s.dealer, s.ante, s.play, s.pairPlus, folded);
  s.bankroll += result.returned;
  s.settlement = result;
  s.lastNet = result.returned - staked;
  s.ante = 0;
  s.play = 0;
  s.pairPlus = 0;
  s.hands += 1;
  s.phase = "result";
  const p = evaluateThreeCard(s.player);
  const d = evaluateThreeCard(s.dealer);
  const parts = [
    folded ? "Folded" : `You: ${p.name} vs Dealer: ${d.name}${dealerQualifies(d) ? "" : " (dealer does not qualify)"}`,
    result.anteResult,
  ];
  if (!folded) parts.push(result.playResult);
  if (result.bonus > 0) parts.push(`Ante bonus +${formatChips(result.bonus)}`);
  if (s.lastPairPlus > 0) parts.push(result.pairPlus > 0 ? `Pair Plus returns ${formatChips(result.pairPlus)}` : "Pair Plus lost");
  parts.push(`Net ${s.lastNet >= 0 ? "+" : ""}${formatChips(s.lastNet)}`);
  s.message = parts.join(" • ");
  s.tone = s.lastNet > 0 ? "win" : s.lastNet < 0 ? "lose" : "neutral";
  s.history.unshift(`${p.name}${folded ? " (fold)" : ""}: ${s.lastNet >= 0 ? "+" : ""}${formatChips(s.lastNet)}`);
  if (s.history.length > 5) s.history.length = 5;
  if (s.lastNet > 0) burst(s.particles, 550, 380, "#ffe08a", 30, 220);
  (s as State & { folded?: boolean }).folded = false;

  if (s.bankroll <= 0) finish(s, "The bankroll reached 0 chips.");
  else if (s.hands >= MAX_HANDS) finish(s, `All ${MAX_HANDS} hands are complete.`);
}

function click(s: State, x: number, y: number): void {
  if (s.status !== "playing") return;
  for (const chip of CHIPS) {
    if (inside(chip.rect, x, y, 3)) {
      s.chip = chip.value;
      s.message = `Selected ${chip.value}-chip.`;
      return;
    }
  }
  for (const b of BUTTONS) {
    if (!inside(b, x, y)) continue;
    if (b.id === "cash") {
      if (s.phase === "dealing" || s.phase === "decision" || s.phase === "reveal") {
        s.message = "Finish the current hand before cashing out.";
        return;
      }
      finish(s, "You cashed out.");
      return;
    }
    if (b.id === "deal" && (s.phase === "betting" || s.phase === "result")) deal(s);
    else if (b.id === "play" && s.phase === "decision") decide(s, "play");
    else if (b.id === "fold" && s.phase === "decision") decide(s, "fold");
    else if (b.id === "clear") clearBets(s);
    else if (b.id === "repeat") repeat(s);
    return;
  }

  if (s.phase === "decision") {
    if (inside(PLAY_SPOT, x, y)) decide(s, "play");
    return;
  }
  if (s.phase !== "betting" && s.phase !== "result") return;
  if (s.phase === "result") {
    s.phase = "betting";
    s.settlement = null;
  }
  if (inside(ANTE_SPOT, x, y)) addToSpot(s, "ante");
  else if (inside(PAIR_SPOT, x, y)) addToSpot(s, "pairPlus");
  else if (inside(PLAY_SPOT, x, y)) {
    s.message = "The Play bet is placed after the cards are dealt, and it equals the Ante.";
  }
}

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  updateParticles(s.particles, dt);
  if (s.status !== "playing") return;
  if ((s.phase === "betting" || s.phase === "result") && wealth(s) < 1) {
    finish(s, "The bankroll reached 0 chips.");
    return;
  }
  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);

  if (s.phase === "betting" || s.phase === "result") {
    if (input.pressed("space") || input.pressed("enter")) deal(s);
    if (input.pressed("c")) clearBets(s);
    if (input.pressed("r")) repeat(s);
    if (input.pressed("x")) finish(s, "You cashed out.");
  } else if (s.phase === "decision") {
    if (input.pressed("space") || input.pressed("enter") || input.pressed("y")) decide(s, "play");
    if (input.pressed("f")) decide(s, "fold");
  }

  if (s.phase === "dealing") {
    s.dealT += dt;
    if (s.dealT >= 1.5) {
      s.phase = "decision";
      const hand = evaluateThreeCard(s.player);
      s.message = `You have ${hand.name}. Play by matching your Ante, or Fold.`;
      s.tone = "neutral";
    }
  } else if (s.phase === "reveal") {
    s.revealT += dt;
    if (s.revealT >= 1.1) settle(s);
  }
}

function drawBettingSpot(ctx: CanvasRenderingContext2D, s: State, r: Rect, label: string, amount: number, sub: string): void {
  const hover = inside(r, s.pointerX, s.pointerY) && s.status === "playing";
  ctx.save();
  ctx.fillStyle = hover ? "rgba(255,255,255,0.10)" : "rgba(0, 30, 16, 0.25)";
  ctx.beginPath();
  ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 226, 170, 0.9)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  if (amount > 0) {
    drawChipStack(ctx, r.x + r.w / 2, r.y + r.h / 2 - 8, amount, 18);
  } else {
    text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 - 6, 18, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
    text(ctx, sub, r.x + r.w / 2, r.y + r.h / 2 + 16, 11, "rgba(247,240,220,0.7)", "center", 600);
  }
  if (amount > 0) text(ctx, label, r.x + r.w / 2, r.y + 12, 11, GOLD, "center", 800);
}

function cardFlip(progress: number): { faceUp: boolean; scale: number } {
  const t = Math.max(0, Math.min(1, progress));
  return { faceUp: t >= 0.5, scale: Math.cos(t * Math.PI) };
}

function drawHands(ctx: CanvasRenderingContext2D, s: State): void {
  const cardW = 88;
  const cardH = 124;
  const gap = 14;
  const startX = 550 - (cardW * 3 + gap * 2) / 2;

  text(ctx, "DEALER", 550, 104, 14, GOLD, "center", 800);
  text(ctx, "Dealer plays with Queen high or better", 550, 124, 12, "rgba(247,240,220,0.7)", "center", 600);
  text(ctx, "PLAYER", 550, 286, 14, GOLD, "center", 800);

  const showDealer = s.phase === "reveal" || s.phase === "result";
  for (let i = 0; i < 3; i++) {
    const x = startX + i * (cardW + gap);
    // dealer
    if (s.dealer[i] && s.phase !== "betting") {
      const dealt = s.phase === "dealing" ? s.dealT >= 0.15 + i * 0.4 + 0.18 : true;
      if (dealt) {
        if (showDealer) {
          const flip = cardFlip((s.revealT - i * 0.18) / 0.4);
          if (s.phase === "result") drawCard(ctx, s.dealer[i], x, 138, cardW, cardH, true, 1);
          else drawCard(ctx, s.dealer[i], x, 138, cardW, cardH, flip.faceUp, flip.scale);
        } else {
          const slide = s.phase === "dealing" ? Math.min(1, (s.dealT - (0.15 + i * 0.4 + 0.18)) / 0.25) : 1;
          drawCard(ctx, s.dealer[i], x + (1 - slide) * 300, 138 - (1 - slide) * 40, cardW, cardH, false);
        }
      }
    } else if (s.phase === "betting" || s.phase === "result") {
      if (s.phase === "betting") {
        ctx.strokeStyle = "rgba(232,197,106,0.3)";
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x, 138, cardW, cardH, 8);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (s.player[i] && s.phase !== "betting") {
      const delay = 0.15 + i * 0.4;
      const dealt = s.phase !== "dealing" || s.dealT >= delay;
      if (dealt) {
        const local = s.phase === "dealing" ? (s.dealT - delay) / 0.35 : 1;
        const slide = Math.min(1, local);
        if (s.phase === "dealing" && local < 0.8) {
          const flip = cardFlip(local / 0.8);
          drawCard(ctx, s.player[i], x + (1 - slide) * 300, 304 - (1 - slide) * 180, cardW, cardH, flip.faceUp, flip.faceUp ? flip.scale : -flip.scale);
        } else {
          drawCard(ctx, s.player[i], x, 304, cardW, cardH, true, 1);
        }
      }
    } else if (s.phase === "betting") {
      ctx.strokeStyle = "rgba(232,197,106,0.3)";
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, 304, cardW, cardH, 8);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (s.player.length === 3 && s.phase !== "betting" && s.phase !== "dealing") {
    text(ctx, evaluateThreeCard(s.player).name, 760, 370, 18, "#ffe7a0", "left", 800);
  } else if (s.player.length === 3 && s.phase === "dealing" && s.dealT > 1.2) {
    text(ctx, evaluateThreeCard(s.player).name, 760, 370, 18, "#ffe7a0", "left", 800);
  }
  if (s.dealer.length === 3 && s.phase === "result") {
    const d = evaluateThreeCard(s.dealer);
    text(ctx, `${d.name}${dealerQualifies(d) ? " • qualifies" : " • does not qualify"}`, 760, 204, 16, CREAM, "left", 700);
  }
}

function drawPaytables(ctx: CanvasRenderingContext2D): void {
  const left = { x: 26, y: 96, w: 190, h: 250 };
  drawPanel(ctx, left, "rgba(3, 28, 15, 0.7)", GOLD, 12);
  text(ctx, "ANTE BONUS", left.x + left.w / 2, left.y + 22, 15, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  const bonus: [string, string][] = [
    ["Straight Flush", "5 to 1"],
    ["Three of a Kind", "4 to 1"],
    ["Straight", "1 to 1"],
  ];
  bonus.forEach(([a, b], i) => {
    text(ctx, a, left.x + 12, left.y + 56 + i * 26, 13, CREAM, "left", 600);
    text(ctx, b, left.x + left.w - 12, left.y + 56 + i * 26, 13, "#ffe7a0", "right", 800);
  });
  text(ctx, "PAIR PLUS", left.x + left.w / 2, left.y + 146, 15, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  const pp: [string, string][] = [
    ["Straight Flush", "40 to 1"],
    ["Three of a Kind", "30 to 1"],
    ["Straight", "6 to 1"],
    ["Flush", "3 to 1"],
    ["Pair", "1 to 1"],
  ];
  pp.forEach(([a, b], i) => {
    text(ctx, a, left.x + 12, left.y + 172 + i * 16, 12, CREAM, "left", 600);
    text(ctx, b, left.x + left.w - 12, left.y + 172 + i * 16, 12, "#ffe7a0", "right", 800);
  });

  const right = { x: 884, y: 290, w: 190, h: 250 };
  drawPanel(ctx, right, "rgba(3, 28, 15, 0.7)", GOLD, 12);
  text(ctx, "HAND RANKINGS", right.x + right.w / 2, right.y + 22, 15, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  const ranks = ["Straight Flush", "Three of a Kind", "Straight", "Flush", "Pair", "High Card"];
  ranks.forEach((name, i) => {
    text(ctx, `${i + 1}.  ${name}`, right.x + 18, right.y + 54 + i * 25, 14, CREAM, "left", 600);
  });
  fitText(ctx, "Three of a Kind beats a Straight", right.x + right.w / 2, right.y + 214, right.w - 16, 11, "rgba(247,240,220,0.7)");
  fitText(ctx, "Ante & Play pay 1 to 1", right.x + right.w / 2, right.y + 234, right.w - 16, 11, "rgba(247,240,220,0.7)");
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Three-Card Poker", "Ante and Play  •  optional Pair Plus", 760);

  // semicircle table marking
  ctx.strokeStyle = "rgba(232,197,106,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(550, 330, 330, 235, 0, 0, Math.PI * 2);
  ctx.stroke();

  drawPanel(ctx, { x: 690, y: 24, w: 250, h: 48 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 10);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 704, 40, 15, "#ffe7a0", "left", 800);
  text(ctx, `On table ${formatChips(onTable(s))}  •  Hand ${Math.min(s.hands + (s.phase !== "betting" && s.phase !== "result" ? 1 : 0), MAX_HANDS)}/${MAX_HANDS}`, 704, 59, 12, CREAM, "left", 600);
  const cash = BUTTONS.find((b) => b.id === "cash")!;
  const canCash = s.status === "playing" && (s.phase === "betting" || s.phase === "result");
  drawButton(ctx, { ...cash, enabled: canCash }, inside(cash, s.pointerX, s.pointerY));

  drawPaytables(ctx);
  drawHands(ctx, s);

  drawBettingSpot(ctx, s, PAIR_SPOT, "PAIR PLUS", s.pairPlus, "optional");
  drawBettingSpot(ctx, s, ANTE_SPOT, "ANTE", s.ante, "required");
  drawBettingSpot(ctx, s, PLAY_SPOT, "PLAY", s.play, s.phase === "decision" ? "click to play" : "= ante");

  if (s.history.length > 0) {
    drawPanel(ctx, { x: 26, y: 360, w: 190, h: 150 }, "rgba(3, 28, 15, 0.55)", "rgba(232,197,106,0.45)", 12);
    text(ctx, "RECENT HANDS", 40, 380, 11, GOLD, "left", 800);
    s.history.forEach((h, i) => fitText(ctx, h, 40, 406 + i * 22, 164, 12, CREAM, "left", 600));
  }

  drawBanner(ctx, s.message, 206, 544, 868, s.tone, 42);

  text(ctx, "CHIP", 32, 600, 10, GOLD, "left", 800);
  drawChipSelector(ctx, CHIPS, s.chip, s.pointerX, s.pointerY, s.bankroll);

  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    const betting = s.phase === "betting" || s.phase === "result";
    if (b.id === "deal" && !betting) continue;
    if (b.id === "play" && betting) continue;
    let enabled = s.status === "playing";
    if (b.id === "deal" || b.id === "clear" || b.id === "repeat") enabled = enabled && betting;
    if (b.id === "play" || b.id === "fold") enabled = enabled && s.phase === "decision";
    if (b.id === "play") enabled = enabled && s.bankroll >= s.ante;
    const label = b.id === "play" ? "Play" : b.label;
    drawButton(ctx, { ...b, label, enabled, sub: b.id === "play" ? `bet ${formatChips(s.ante)}` : b.sub }, inside(b, s.pointerX, s.pointerY));
  }

  drawSparkles(ctx, s.particles);
  drawEndCard(ctx, W, H, s.status, wealth(s), `${s.endDetail} Win the session by finishing with more than 1,000 chips.`);
}

export const threeCardPoker: VideoDefinition<State> = {
  slug: "three-card-poker",
  width: W,
  height: H,
  hint: "Place an Ante, deal, then Play or Fold. Beat the dealer if the dealer qualifies with Queen high or better. Play 15 hands or cash out.",
  startLabel: "Click to sit at the table",
  touchButtons: [
    { label: "Deal / Play", key: "space" },
    { label: "Fold", key: "f" },
    { label: "Clear", key: "c" },
    { label: "Repeat", key: "r" },
    { label: "Cash out", key: "x" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const chips = Math.round(wealth(s));
    return {
      score: chips,
      status: s.status,
      title:
        s.status === "won" ? "Three-Card Poker session won" : s.status === "over" ? "Three-Card Poker session over" : "Three-Card Poker",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "On table", value: formatChips(onTable(s)) },
        { label: "Hands", value: `${s.hands}/${MAX_HANDS}` },
        { label: "Last net", value: `${s.lastNet >= 0 ? "+" : ""}${formatChips(s.lastNet)}` },
      ],
      message: s.message,
      summary: `Three-Card Poker • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.hands} hands`,
    };
  },
};
