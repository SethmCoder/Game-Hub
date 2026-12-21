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
  drawNamePlate,
  drawPanel,
  drawSlot,
  drawText,
  fanPositions,
  hitButton,
  hitRow,
  inside,
  makeCard,
  readClick,
  shuffle,
  sortBySuitRank,
  SERIF,
  type Button,
  type Card,
  type Suit,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 68;
const CH = 96;
const TARGET = 10;

const NAMES = ["You", "West", "Partner", "East"];

type Phase = "bid1" | "bid2" | "discard" | "play" | "trick" | "handEnd" | "done";

interface TrickCard {
  player: number;
  card: Card;
}

interface State {
  status: VideoStatus;
  phase: Phase;
  hands: Card[][];
  dealer: number;
  upcard: Card | null;
  trump: Suit | null;
  turnedDown: Suit | null;
  maker: number;
  alone: boolean;
  sittingOut: number;
  turn: number;
  bidTurn: number;
  trick: TrickCard[];
  leader: number;
  tricks: [number, number];
  scores: [number, number];
  selected: number | null;
  timer: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  log: string[];
  handNumber: number;
  aloneChoice: boolean;
  pointerX: number;
  pointerY: number;
  summary: string;
  lastTrickWinner: number;
  handResult: string;
  trickWinner: number;
}

function team(player: number): 0 | 1 {
  return (player % 2) as 0 | 1;
}

function euchreDeck(): Card[] {
  const deck: Card[] = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 9; rank <= 14; rank++) {
      // ranks stored as 9,10,11,12,13,14 where 14 is ace
      deck.push(makeCard(rank === 14 ? 1 : rank, suit as Suit, true));
    }
  }
  return deck;
}

function sameColorSuit(suit: Suit): Suit {
  return ([3, 2, 1, 0] as Suit[])[suit];
}

function isRightBower(card: Card, trump: Suit): boolean {
  return card.rank === 11 && card.suit === trump;
}

function isLeftBower(card: Card, trump: Suit): boolean {
  return card.rank === 11 && card.suit === sameColorSuit(trump);
}

function effectiveSuit(card: Card, trump: Suit | null): Suit {
  if (trump !== null && isLeftBower(card, trump)) return trump;
  return card.suit;
}

function trumpStrength(card: Card, trump: Suit): number {
  if (isRightBower(card, trump)) return 100;
  if (isLeftBower(card, trump)) return 99;
  const order: Record<number, number> = { 1: 6, 13: 5, 12: 4, 10: 2, 9: 1 };
  return order[card.rank] ?? 0;
}

function plainStrength(card: Card): number {
  const order: Record<number, number> = { 1: 6, 13: 5, 12: 4, 11: 3, 10: 2, 9: 1 };
  return order[card.rank] ?? 0;
}

function cardPower(card: Card, trump: Suit, led: Suit | null): number {
  if (effectiveSuit(card, trump) === trump) return 100 + trumpStrength(card, trump);
  if (led !== null && card.suit === led) return 20 + plainStrength(card);
  return plainStrength(card);
}

function trickWinner(trick: TrickCard[], trump: Suit): number {
  const led = effectiveSuit(trick[0].card, trump);
  let best = trick[0];
  let bestPower = cardPower(best.card, trump, led);
  for (const play of trick.slice(1)) {
    const power = cardPower(play.card, trump, led);
    if (power > bestPower) {
      best = play;
      bestPower = power;
    }
  }
  return best.player;
}

function legalCards(hand: Card[], trick: TrickCard[], trump: Suit): Card[] {
  if (!trick.length) return hand;
  const led = effectiveSuit(trick[0].card, trump);
  const following = hand.filter((c) => effectiveSuit(c, trump) === led);
  return following.length ? following : hand;
}

function create(): State {
  const s: State = {
    status: "ready",
    phase: "bid1",
    hands: [[], [], [], []],
    dealer: 3,
    upcard: null,
    trump: null,
    turnedDown: null,
    maker: -1,
    alone: false,
    sittingOut: -1,
    turn: 0,
    bidTurn: 0,
    trick: [],
    leader: 0,
    tricks: [0, 0],
    scores: [0, 0],
    selected: null,
    timer: 0,
    message: "",
    tone: "info",
    log: [],
    handNumber: 0,
    aloneChoice: false,
    pointerX: -1,
    pointerY: -1,
    summary: "",
    lastTrickWinner: -1,
    handResult: "",
    trickWinner: -1,
  };
  deal(s);
  return s;
}

function addLog(s: State, text: string) {
  s.log.unshift(text);
  if (s.log.length > 8) s.log.length = 8;
}

function sortHand(hand: Card[], trump: Suit | null): Card[] {
  return [...hand].sort((a, b) => {
    const sa = effectiveSuit(a, trump);
    const sb = effectiveSuit(b, trump);
    if (sa !== sb) return sa - sb;
    if (trump !== null && sa === trump) return trumpStrength(b, trump) - trumpStrength(a, trump);
    return plainStrength(b) - plainStrength(a);
  });
}

function deal(s: State) {
  s.handNumber++;
  s.dealer = (s.dealer + 1) % 4;
  const deck = shuffle(euchreDeck());
  s.hands = [[], [], [], []];
  for (let i = 0; i < 5; i++) {
    for (let p = 0; p < 4; p++) s.hands[(s.dealer + 1 + p) % 4].push(deck.pop()!);
  }
  s.upcard = deck.pop()!;
  s.upcard.faceUp = true;
  s.trump = null;
  s.turnedDown = null;
  s.maker = -1;
  s.alone = false;
  s.sittingOut = -1;
  s.trick = [];
  s.tricks = [0, 0];
  s.selected = null;
  s.aloneChoice = false;
  s.handResult = "";
  s.phase = "bid1";
  s.bidTurn = (s.dealer + 1) % 4;
  s.hands = s.hands.map((h) => sortBySuitRank(h));
  s.timer = 0.8;
  addLog(s, `Hand ${s.handNumber}. ${NAMES[s.dealer]} deals. Upcard ${cardName(s.upcard)}.`);
  describeBid(s);
}

function describeBid(s: State) {
  if (s.phase === "bid1") {
    const suit = s.upcard ? SUIT_NAMES[s.upcard.suit] : "";
    s.message =
      s.bidTurn === 0
        ? `Your bid: order up ${suit} as trump, or pass. ${NAMES[s.dealer]} is dealer.`
        : `${NAMES[s.bidTurn]} is deciding whether to order up ${suit}.`;
  } else if (s.phase === "bid2") {
    s.message =
      s.bidTurn === 0
        ? `Second round: name a trump suit other than ${s.turnedDown !== null ? SUIT_NAMES[s.turnedDown] : "the turned suit"}, or pass.`
        : `${NAMES[s.bidTurn]} is choosing trump in the second round.`;
  }
  s.tone = s.bidTurn === 0 ? "turn" : "info";
}

function handStrength(hand: Card[], trump: Suit, upcard: Card | null): number {
  const cards = upcard ? [...hand, upcard] : hand;
  let strength = 0;
  for (const c of cards) {
    if (isRightBower(c, trump)) strength += 3.2;
    else if (isLeftBower(c, trump)) strength += 2.6;
    else if (c.suit === trump) strength += c.rank === 1 ? 2 : c.rank === 13 ? 1.4 : c.rank === 12 ? 1 : 0.7;
    else if (c.rank === 1) strength += 0.8;
  }
  const trumpCount = cards.filter((c) => effectiveSuit(c, trump) === trump).length;
  strength += trumpCount >= 3 ? 1 : 0;
  const suits = new Set(cards.filter((c) => effectiveSuit(c, trump) !== trump).map((c) => c.suit));
  if (suits.size <= 1) strength += 0.6;
  return strength;
}

function nextBidder(s: State) {
  s.bidTurn = (s.bidTurn + 1) % 4;
  s.timer = 0.85;
}

function pass(s: State, player: number) {
  addLog(s, `${NAMES[player]} passes.`);
  if (s.phase === "bid1") {
    if (player === s.dealer) {
      s.turnedDown = s.upcard ? s.upcard.suit : null;
      if (s.upcard) s.upcard.faceUp = false;
      s.phase = "bid2";
      s.bidTurn = (s.dealer + 1) % 4;
      addLog(s, `Upcard turned down. ${s.turnedDown !== null ? SUIT_NAMES[s.turnedDown] : ""} cannot be named.`);
      s.timer = 0.85;
      describeBid(s);
      return;
    }
    nextBidder(s);
    describeBid(s);
    return;
  }
  // Second round. Stick the dealer.
  if (player === s.dealer) {
    const suit = bestSuit(s, player);
    callTrump(s, player, suit, false);
    return;
  }
  nextBidder(s);
  describeBid(s);
}

function bestSuit(s: State, player: number): Suit {
  let best: Suit = 0;
  let bestScore = -1;
  for (let suit = 0; suit < 4; suit++) {
    if (suit === s.turnedDown) continue;
    const score = handStrength(s.hands[player], suit as Suit, null);
    if (score > bestScore) {
      bestScore = score;
      best = suit as Suit;
    }
  }
  return best;
}

function orderUp(s: State, player: number, alone: boolean) {
  if (!s.upcard) return;
  const trump = s.upcard.suit;
  addLog(s, `${NAMES[player]} orders up ${SUIT_NAMES[trump]}${alone ? " and goes alone" : ""}.`);
  s.maker = player;
  s.trump = trump;
  s.alone = alone;
  s.sittingOut = alone ? (player + 2) % 4 : -1;
  // Dealer takes the upcard and discards.
  s.hands[s.dealer].push(s.upcard);
  s.upcard = null;
  if (s.dealer === 0) {
    s.phase = "discard";
    s.hands[0] = sortHand(s.hands[0], trump);
    s.message = "You picked up the upcard. Click a card to discard it.";
    s.tone = "turn";
    s.selected = null;
    return;
  }
  dealerDiscardAI(s);
  startPlay(s);
}

function dealerDiscardAI(s: State) {
  const hand = s.hands[s.dealer];
  const trump = s.trump!;
  let worst = hand[0];
  let worstValue = Infinity;
  for (const c of hand) {
    let v = cardPower(c, trump, null);
    if (effectiveSuit(c, trump) === trump) v += 50;
    // Prefer discarding from a short suit to create a void.
    const suitCount = hand.filter((o) => effectiveSuit(o, trump) === effectiveSuit(c, trump)).length;
    v += suitCount * 0.3;
    if (v < worstValue) {
      worstValue = v;
      worst = c;
    }
  }
  s.hands[s.dealer] = hand.filter((c) => c.id !== worst.id);
  addLog(s, `${NAMES[s.dealer]} picks up the upcard and discards.`);
}

function callTrump(s: State, player: number, suit: Suit, alone: boolean) {
  if (suit === s.turnedDown) return;
  s.maker = player;
  s.trump = suit;
  s.alone = alone;
  s.sittingOut = alone ? (player + 2) % 4 : -1;
  s.upcard = null;
  addLog(s, `${NAMES[player]} names ${SUIT_NAMES[suit]} as trump${alone ? " and goes alone" : ""}.`);
  startPlay(s);
}

function startPlay(s: State) {
  s.phase = "play";
  s.hands = s.hands.map((h) => sortHand(h, s.trump));
  s.leader = (s.dealer + 1) % 4;
  if (s.leader === s.sittingOut) s.leader = (s.leader + 1) % 4;
  s.turn = s.leader;
  s.trick = [];
  s.timer = 0.8;
  s.message = `Trump is ${SUIT_NAMES[s.trump!]}. ${NAMES[s.maker]} ${team(s.maker) === 0 ? "(your team)" : "(opponents)"} made it${s.alone ? " alone" : ""}. ${s.turn === 0 ? "You lead." : `${NAMES[s.turn]} leads.`}`;
  s.tone = s.turn === 0 ? "turn" : "info";
}

function nextActive(s: State, player: number): number {
  let n = (player + 1) % 4;
  if (n === s.sittingOut) n = (n + 1) % 4;
  return n;
}

function activeCount(s: State): number {
  return s.sittingOut >= 0 ? 3 : 4;
}

function aiChooseCard(s: State, player: number): Card {
  const trump = s.trump!;
  const hand = s.hands[player];
  const legal = legalCards(hand, s.trick, trump);
  const led = s.trick.length ? effectiveSuit(s.trick[0].card, trump) : null;
  const power = (c: Card) => cardPower(c, trump, led);

  if (!s.trick.length) {
    // Lead.
    const trumps = legal.filter((c) => effectiveSuit(c, trump) === trump);
    if (player === s.maker && trumps.length >= 2) {
      return [...trumps].sort((a, b) => trumpStrength(b, trump) - trumpStrength(a, trump))[0];
    }
    const offAces = legal.filter((c) => c.rank === 1 && effectiveSuit(c, trump) !== trump);
    if (offAces.length) return offAces[0];
    const nonTrump = legal.filter((c) => effectiveSuit(c, trump) !== trump);
    const pool = nonTrump.length ? nonTrump : legal;
    return [...pool].sort((a, b) => power(a) - power(b))[0];
  }

  const winner = trickWinner(s.trick, trump);
  const partnerWinning = team(winner) === team(player) && winner !== player;
  const currentBest = Math.max(...s.trick.map((t) => power(t.card)));
  const winners = legal.filter((c) => power(c) > currentBest && (effectiveSuit(c, trump) === trump || effectiveSuit(c, trump) === led));
  const sortedLow = [...legal].sort((a, b) => power(a) - power(b));

  // Last to play and partner winning: throw low, unless...
  if (partnerWinning) {
    const winnerCard = s.trick.find((t) => t.player === winner)!.card;
    const winnerIsStrong = cardPower(winnerCard, trump, led) >= 100 + 4 || (effectiveSuit(winnerCard, trump) !== trump && winnerCard.rank === 1 && !s.trick.some((t) => effectiveSuit(t.card, trump) === trump));
    if (winnerIsStrong || s.trick.length === activeCount(s) - 1) return sortedLow[0];
  }

  if (winners.length) {
    return [...winners].sort((a, b) => power(a) - power(b))[0];
  }
  // Cannot win: discard lowest, avoid trump if possible.
  const nonTrump = sortedLow.filter((c) => effectiveSuit(c, trump) !== trump);
  return nonTrump.length && !legal.every((c) => effectiveSuit(c, trump) === led) ? nonTrump[0] : sortedLow[0];
}

function playCard(s: State, player: number, card: Card) {
  s.hands[player] = s.hands[player].filter((c) => c.id !== card.id);
  s.trick.push({ player, card });
  addLog(s, `${NAMES[player]} plays ${cardName(card)}${s.trump !== null && isLeftBower(card, s.trump) ? " (left bower)" : ""}.`);
  if (s.trick.length >= activeCount(s)) {
    s.trickWinner = trickWinner(s.trick, s.trump!);
    s.phase = "trick";
    s.timer = 1.25;
    s.message = `${NAMES[s.trickWinner]} win${s.trickWinner === 0 ? "" : "s"} the trick with ${cardName(s.trick.find((t) => t.player === s.trickWinner)!.card)}.`;
    s.tone = team(s.trickWinner) === 0 ? "good" : "info";
    return;
  }
  s.turn = nextActive(s, player);
  s.timer = 0.75;
  s.message = s.turn === 0 ? "Your turn. Play a card. You must follow suit if you can." : `${NAMES[s.turn]} is playing.`;
  s.tone = s.turn === 0 ? "turn" : "info";
}

function collectTrick(s: State) {
  const winner = s.trickWinner;
  s.tricks[team(winner)]++;
  s.lastTrickWinner = winner;
  s.trick = [];
  const total = s.tricks[0] + s.tricks[1];
  if (total >= 5) {
    scoreHand(s);
    return;
  }
  s.phase = "play";
  s.leader = winner;
  s.turn = winner;
  s.timer = 0.7;
  s.message = `${NAMES[winner]} lead${winner === 0 ? "" : "s"} the next trick. Tricks: your team ${s.tricks[0]}, opponents ${s.tricks[1]}.`;
  s.tone = winner === 0 ? "turn" : "info";
}

function scoreHand(s: State) {
  const makerTeam = team(s.maker);
  const defenderTeam: 0 | 1 = makerTeam === 0 ? 1 : 0;
  const makerTricks = s.tricks[makerTeam];
  let points = 0;
  let scorer = makerTeam;
  let text = "";
  if (makerTricks >= 5) {
    points = s.alone ? 4 : 2;
    text = `${NAMES[s.maker]}'s team ${s.alone ? "marched alone" : "marched"} with all 5 tricks: +${points}.`;
  } else if (makerTricks >= 3) {
    points = 1;
    text = `${NAMES[s.maker]}'s team took ${makerTricks} tricks: +1.`;
  } else {
    points = 2;
    scorer = defenderTeam;
    text = `${NAMES[s.maker]}'s team was euchred with only ${makerTricks} trick${makerTricks === 1 ? "" : "s"}. Defenders +2.`;
  }
  s.scores[scorer] = Math.min(TARGET, s.scores[scorer] + points);
  s.handResult = text;
  addLog(s, text);
  if (s.scores[0] >= TARGET || s.scores[1] >= TARGET) {
    s.phase = "done";
    const won = s.scores[0] >= TARGET;
    s.status = won ? "won" : "over";
    s.summary = won
      ? `You won • ${s.scores[0]}–${s.scores[1]}`
      : `Opponents won • ${s.scores[1]}–${s.scores[0]}`;
    s.message = `${text} ${won ? "Your partnership reached 10." : "The opponents reached 10."}`;
    s.tone = won ? "good" : "warn";
    return;
  }
  s.phase = "handEnd";
  s.message = `${text} Score: your team ${s.scores[0]}, opponents ${s.scores[1]}. Press Next Hand.`;
  s.tone = scorer === 0 ? "good" : "warn";
}

function computerBid(s: State) {
  const p = s.bidTurn;
  if (s.phase === "bid1" && s.upcard) {
    const trump = s.upcard.suit;
    const pickup = p === s.dealer ? s.upcard : null;
    let strength = handStrength(s.hands[p], trump, pickup);
    // Ordering partner up is slightly less attractive if weak; dealer gains card.
    const partnerIsDealer = (p + 2) % 4 === s.dealer;
    if (partnerIsDealer) strength += 0.4;
    if (team(p) !== team(s.dealer) && p !== s.dealer) strength -= 0.2;
    if (strength >= 5.2) {
      orderUp(s, p, strength >= 9.5);
      return;
    }
    pass(s, p);
    return;
  }
  if (s.phase === "bid2") {
    const suit = bestSuit(s, p);
    const strength = handStrength(s.hands[p], suit, null);
    const threshold = p === s.dealer ? 0 : 5.0;
    if (strength >= threshold) {
      callTrump(s, p, suit, strength >= 9);
      return;
    }
    pass(s, p);
  }
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  if (s.status !== "playing") return list;
  const y = 604;
  if ((s.phase === "bid1" || s.phase === "bid2") && s.bidTurn === 0) {
    list.push({ id: "alone", label: s.aloneChoice ? "Alone: on" : "Alone: off", x: 250, y, w: 120, h: 42, active: s.aloneChoice });
    if (s.phase === "bid1" && s.upcard) {
      list.push({ id: "order", label: `Order up ${SUIT_SYMBOLS[s.upcard.suit]}`, x: 382, y, w: 170, h: 42, primary: true });
    }
    if (s.phase === "bid2") {
      let x = 382;
      for (let suit = 0; suit < 4; suit++) {
        if (suit === s.turnedDown) continue;
        list.push({ id: `suit-${suit}`, label: `${SUIT_SYMBOLS[suit]} ${SUIT_NAMES[suit]}`, x, y, w: 120, h: 42, primary: true });
        x += 128;
      }
    }
    const canPass = !(s.phase === "bid2" && s.dealer === 0);
    list.push({ id: "pass", label: canPass ? "Pass" : "Must call", x: 790, y, w: 110, h: 42, enabled: canPass });
  }
  if (s.phase === "handEnd") {
    list.push({ id: "next", label: "Next Hand", x: W / 2 - 90, y, w: 180, h: 42, primary: true });
  }
  return list;
}

function playerHandPositions(s: State) {
  const count = s.hands[0].length;
  return fanPositions(count, 540, 500, CW, 520, CW + 16);
}

function onButton(s: State, id: string) {
  if (id === "alone") {
    s.aloneChoice = !s.aloneChoice;
    s.message = s.aloneChoice
      ? "Going alone is on. Your partner will sit out if you make trump. A lone march scores 4."
      : "Going alone is off. Your partner plays with you.";
    return;
  }
  if (id === "order" && s.phase === "bid1") orderUp(s, 0, s.aloneChoice);
  else if (id.startsWith("suit-") && s.phase === "bid2") callTrump(s, 0, Number(id.slice(5)) as Suit, s.aloneChoice);
  else if (id === "pass") {
    if (s.phase === "bid2" && s.dealer === 0) {
      s.message = "The dealer must name trump when everyone else passes in the second round.";
      s.tone = "warn";
      return;
    }
    pass(s, 0);
  } else if (id === "next") deal(s);
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    if (b.enabled === false) {
      onButton(s, "pass");
      return;
    }
    onButton(s, b.id);
    return;
  }
  const pos = playerHandPositions(s);
  const i = hitRow(pos, 500, CW, CH, x, y);
  if (i < 0) return;
  const card = s.hands[0][i];

  if (s.phase === "discard") {
    s.hands[0] = s.hands[0].filter((c) => c.id !== card.id);
    addLog(s, `You discard ${cardName(card)}.`);
    startPlay(s);
    return;
  }

  if (s.phase !== "play") {
    if (s.phase === "bid1" || s.phase === "bid2") {
      s.message = s.bidTurn === 0 ? "Use the bidding buttons to order up, name trump, or pass." : `Wait for ${NAMES[s.bidTurn]} to bid.`;
      s.tone = "warn";
    }
    return;
  }
  if (s.turn !== 0) {
    s.message = `It is ${NAMES[s.turn]}'s turn. Wait for them to play.`;
    s.tone = "warn";
    return;
  }
  const legal = legalCards(s.hands[0], s.trick, s.trump!);
  if (!legal.some((c) => c.id === card.id)) {
    const led = effectiveSuit(s.trick[0].card, s.trump!);
    s.message = `You must follow suit. ${SUIT_NAMES[led]} was led${isLeftBower(s.trick[0].card, s.trump!) ? " (the left bower counts as trump)" : ""}, and you hold ${SUIT_NAMES[led]}.`;
    if (s.trump !== null && led === s.trump) s.message = "You must follow trump. The left bower counts as a trump card.";
    s.tone = "warn";
    return;
  }
  playCard(s, 0, card);
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
  if (input.pressed("n") && s.phase === "handEnd") deal(s);
  if (s.status !== "playing") return;

  s.timer -= dt;
  if (s.timer > 0) return;

  if ((s.phase === "bid1" || s.phase === "bid2") && s.bidTurn !== 0) {
    computerBid(s);
    return;
  }
  if (s.phase === "play" && s.turn !== 0) {
    if (s.turn === s.sittingOut) {
      s.turn = nextActive(s, s.turn);
      return;
    }
    playCard(s, s.turn, aiChooseCard(s, s.turn));
    return;
  }
  if (s.phase === "trick") collectTrick(s);
}

function trickPosition(player: number): { x: number; y: number } {
  switch (player) {
    case 0:
      return { x: 540 - CW / 2, y: 350 };
    case 1:
      return { x: 540 - CW - 70, y: 270 };
    case 2:
      return { x: 540 - CW / 2, y: 190 };
    default:
      return { x: 540 + 70, y: 270 };
  }
}

function drawOpponentHand(ctx: CanvasRenderingContext2D, cards: Card[], cx: number, cy: number, vertical: boolean, out: boolean) {
  if (out) {
    drawText(ctx, "Sitting out", cx, cy, 14, "rgba(255,255,255,0.5)");
    return;
  }
  cards.forEach((_, i) => {
    const hidden = { id: -i - 1, rank: 1, suit: 0 as Suit, faceUp: false, joker: false, redJoker: false };
    if (vertical) drawCard(ctx, hidden, cx - 24, cy - 50 + i * 22, 48, 68, { back: "navy", rotation: Math.PI / 2 });
    else drawCard(ctx, hidden, cx - (cards.length * 26) / 2 + i * 26, cy, 50, 70, { back: "navy" });
  });
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  void time;
  drawFelt(ctx, W, H, THEMES.burgundy, "Euchre");

  // Scoreboard
  drawPanel(ctx, 30, 60, 200, 120);
  drawText(ctx, "First to 10", 130, 80, 13, "rgba(240,232,214,0.7)", "center", 600, SERIF);
  drawText(ctx, "You & Partner", 130, 106, 14, "#f3d36b");
  drawText(ctx, String(s.scores[0]), 130, 132, 26, "#fff4d6", "center", 700, SERIF);
  drawText(ctx, `Opponents  ${s.scores[1]}`, 130, 162, 15, "#f0d0d0");

  drawPanel(ctx, 850, 60, 200, 190);
  drawText(ctx, "Table talk", 950, 80, 13, "#f0d590", "center", 700, SERIF);
  s.log.slice(0, 6).forEach((line, i) => {
    ctx.save();
    ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
    let text = line;
    while (text.length > 4 && ctx.measureText(text).width > 180) text = text.slice(0, -2);
    if (text !== line) text += "…";
    drawText(ctx, text, 860, 104 + i * 24, 11, i === 0 ? "#fff4d6" : "rgba(240,232,214,0.68)", "left", 600);
    ctx.restore();
  });

  // Trump indicator
  drawPanel(ctx, 30, 196, 200, 112);
  drawText(ctx, "Trump", 130, 216, 13, "rgba(240,232,214,0.7)");
  if (s.trump !== null) {
    const red = s.trump === 1 || s.trump === 2;
    drawText(ctx, `${SUIT_SYMBOLS[s.trump]} ${SUIT_NAMES[s.trump]}`, 130, 246, 24, red ? "#ff8b96" : "#f7f1e3", "center", 700, SERIF);
    drawText(ctx, `Right bower J${SUIT_SYMBOLS[s.trump]} • Left bower J${SUIT_SYMBOLS[sameColorSuit(s.trump)]}`, 130, 276, 10, "rgba(240,232,214,0.75)");
    drawText(ctx, `Maker: ${NAMES[s.maker]}${s.alone ? " (alone)" : ""}`, 130, 294, 11, "#f0d590");
  } else if (s.upcard) {
    drawText(ctx, s.phase === "bid2" ? "Upcard turned down" : "Upcard", 130, 238, 12, "rgba(240,232,214,0.7)");
    drawText(ctx, `${SUIT_SYMBOLS[s.upcard.suit]} ${cardName(s.upcard)}`, 130, 266, 22, s.upcard.suit === 1 || s.upcard.suit === 2 ? "#ff8b96" : "#f7f1e3", "center", 700, SERIF);
  } else {
    drawText(ctx, "—", 130, 256, 22, "rgba(255,255,255,0.4)");
  }

  drawPanel(ctx, 30, 324, 200, 80);
  drawText(ctx, "Tricks this hand", 130, 344, 12, "rgba(240,232,214,0.7)");
  drawText(ctx, `Your team ${s.tricks[0]}  •  Opponents ${s.tricks[1]}`, 130, 374, 14, "#fff4d6");

  // Players
  const activeBid = s.phase === "bid1" || s.phase === "bid2";
  const isActive = (p: number) => (activeBid ? s.bidTurn === p : s.phase === "play" && s.turn === p);
  drawNamePlate(ctx, 540, 92, `Partner${s.dealer === 2 ? " • Dealer" : ""}`, `${s.hands[2].length} cards`, isActive(2));
  drawOpponentHand(ctx, s.hands[2], 540, 112, false, s.sittingOut === 2);

  drawNamePlate(ctx, 292, 430, `West${s.dealer === 1 ? " • Dealer" : ""}`, "Opponent", isActive(1));
  drawOpponentHand(ctx, s.hands[1], 292, 270, true, s.sittingOut === 1);

  drawNamePlate(ctx, 788, 430, `East${s.dealer === 3 ? " • Dealer" : ""}`, "Opponent", isActive(3));
  drawOpponentHand(ctx, s.hands[3], 788, 270, true, s.sittingOut === 3);

  // Upcard in center during bidding
  if (s.upcard && (s.phase === "bid1" || s.phase === "bid2")) {
    drawCard(ctx, { ...s.upcard, faceUp: s.phase === "bid1" }, 540 - CW / 2, 250, CW, CH, { highlight: s.phase === "bid1", back: "burgundy" });
    drawText(ctx, s.phase === "bid1" ? "Upcard" : "Turned down", 540, 250 + CH + 14, 12, "#f0d590");
    drawText(ctx, `${NAMES[s.dealer]} deals`, 540, 220, 13, "rgba(240,232,214,0.75)");
  }

  // Trick
  if (s.phase === "play" || s.phase === "trick") {
    if (!s.trick.length) drawSlot(ctx, 540 - CW / 2, 268, CW, CH);
    for (const play of s.trick) {
      const p = trickPosition(play.player);
      const winner = s.phase === "trick" && play.player === s.trickWinner;
      drawCard(ctx, play.card, p.x, p.y, CW, CH, { highlight: winner, glow: winner ? "#f6d36b" : undefined });
    }
  }

  if (s.phase === "handEnd") {
    drawPanel(ctx, 330, 240, 420, 120, "rgba(8,8,10,0.7)", "rgba(217,179,95,0.6)");
    drawText(ctx, "Hand complete", 540, 270, 20, "#f3d58a", "center", 700, SERIF);
    ctx.save();
    ctx.font = "600 14px ui-sans-serif, system-ui, sans-serif";
    drawText(ctx, s.handResult.length > 62 ? s.handResult.slice(0, 60) + "…" : s.handResult, 540, 306, 14, "#f5ecd8");
    drawText(ctx, `Your team ${s.scores[0]} — Opponents ${s.scores[1]}`, 540, 334, 15, "#ffe39a");
    ctx.restore();
  }

  // Player hand
  drawNamePlate(ctx, 150, 560, `You${s.dealer === 0 ? " • Dealer" : ""}`, s.sittingOut === 0 ? "Sitting out" : "Partner across", isActive(0) || s.phase === "discard");
  const pos = playerHandPositions(s);
  const legal = s.phase === "play" && s.turn === 0 && s.trump !== null ? legalCards(s.hands[0], s.trick, s.trump) : [];
  s.hands[0].forEach((card, i) => {
    const isLegal = legal.some((c) => c.id === card.id);
    const hover = inside({ x: pos[i].x, y: 500, w: CW, h: CH }, s.pointerX, s.pointerY);
    const bower = s.trump !== null && (isRightBower(card, s.trump) || isLeftBower(card, s.trump));
    drawCard(ctx, card, pos[i].x, 500, CW, CH, {
      legal: isLegal,
      dim: s.phase === "play" && s.turn === 0 && !isLegal,
      lift: hover && (isLegal || s.phase === "discard") ? 8 : 0,
      glow: s.phase === "discard" && hover ? "#f6d36b" : bower && s.phase !== "play" ? "rgba(246,211,107,0.55)" : undefined,
    });
  });

  drawMessageBar(ctx, 250, 654, 800, 32, s.message, s.tone);
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  if (s.status === "ready") drawBanner(ctx, W, H, "Euchre", "You and your partner across the table play against West and East. First to 10 wins.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Your partnership wins!" : "Opponents win", s.summary, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const euchre: VideoDefinition<State> = {
  slug: "euchre",
  width: W,
  height: H,
  hint: "Bid on trump with your partner, follow suit, and win tricks. Right and left bowers are the top trumps. First partnership to 10 wins.",
  startLabel: "Click to deal euchre",
  touchButtons: [],
  mobileButtons: [{ label: "Next hand", key: "n" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.scores[0],
      status: s.status,
      title: "Euchre",
      stats: [
        { label: "Us", value: String(s.scores[0]) },
        { label: "Them", value: String(s.scores[1]) },
        { label: "Tricks", value: `${s.tricks[0]}–${s.tricks[1]}` },
        { label: "Trump", value: s.trump === null ? "—" : SUIT_NAMES[s.trump] },
      ],
      message: s.message,
      summary: s.summary || `Euchre • your team ${s.scores[0]}, opponents ${s.scores[1]}`,
    };
  },
};
