import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  RANK_LABELS,
  SUIT_SYMBOLS,
  THEMES,
  cardName,
  combinations,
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
  hitRow,
  fanPositions,
  inside,
  makeCard,
  readClick,
  roundRectPath,
  shuffle,
  sortBySuitRank,
  standardDeck,
  SERIF,
  type Button,
  type Card,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 66;
const CH = 92;
const GOAL = 121;
const HAND_Y = 520;

type Phase =
  | "discard"
  | "cut"
  | "pegging"
  | "show"
  | "between"
  | "done";

interface ShowEntry {
  title: string;
  owner: 0 | 1;
  cards: Card[];
  starter: Card;
  lines: string[];
  points: number;
}

interface State {
  status: VideoStatus;
  phase: Phase;
  scores: [number, number];
  previous: [number, number];
  dealer: 0 | 1;
  hands: [Card[], Card[]];
  kept: [Card[], Card[]];
  crib: Card[];
  starter: Card | null;
  deck: Card[];
  selected: number[];
  played: { card: Card; owner: 0 | 1 }[];
  pegHands: [Card[], Card[]];
  count: number;
  turn: 0 | 1;
  lastPlayer: 0 | 1 | null;
  goSaid: [boolean, boolean];
  timer: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  log: string[];
  showQueue: ShowEntry[];
  showIndex: number;
  handNumber: number;
  pointerX: number;
  pointerY: number;
  summary: string;
  seriesReset: boolean;
  pegEvents: string[];
}

function value(card: Card): number {
  return Math.min(card.rank, 10);
}

function create(): State {
  const s: State = {
    status: "ready",
    phase: "discard",
    scores: [0, 0],
    previous: [0, 0],
    dealer: Math.random() < 0.5 ? 0 : 1,
    hands: [[], []],
    kept: [[], []],
    crib: [],
    starter: null,
    deck: [],
    selected: [],
    played: [],
    pegHands: [[], []],
    count: 0,
    turn: 0,
    lastPlayer: null,
    goSaid: [false, false],
    timer: 0,
    message: "Race the computer to 121. Each hand, discard two cards to the crib.",
    tone: "info",
    log: [],
    showQueue: [],
    showIndex: 0,
    handNumber: 0,
    pointerX: -1,
    pointerY: -1,
    summary: "",
    seriesReset: false,
    pegEvents: [],
  };
  deal(s);
  return s;
}

function deal(s: State) {
  s.handNumber++;
  s.deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  s.hands = [[], []];
  for (let i = 0; i < 6; i++) {
    s.hands[0].push(s.deck.pop()!);
    s.hands[1].push(s.deck.pop()!);
  }
  s.hands[0] = sortBySuitRank(s.hands[0]);
  s.hands[1] = sortBySuitRank(s.hands[1]);
  s.kept = [[], []];
  s.crib = [];
  s.starter = null;
  s.selected = [];
  s.played = [];
  s.pegHands = [[], []];
  s.count = 0;
  s.goSaid = [false, false];
  s.lastPlayer = null;
  s.showQueue = [];
  s.showIndex = 0;
  s.pegEvents = [];
  s.phase = "discard";
  s.timer = 0;
  s.seriesReset = false;
  const cribOwner = s.dealer === 0 ? "your crib" : "the computer's crib";
  s.message = `Hand ${s.handNumber}. ${s.dealer === 0 ? "You deal" : "Computer deals"}, so it is ${cribOwner}. Choose two cards to discard.`;
  s.tone = "turn";
}

function addLog(s: State, text: string) {
  s.log.unshift(text);
  if (s.log.length > 7) s.log.length = 7;
}

function addScore(s: State, who: 0 | 1, points: number, reason: string): boolean {
  if (points <= 0 || s.status === "won" || s.status === "over") return s.status === "won" || s.status === "over";
  s.previous[who] = s.scores[who];
  s.scores[who] = Math.min(GOAL, s.scores[who] + points);
  const name = who === 0 ? "You" : "Computer";
  addLog(s, `${name} +${points}: ${reason}`);
  s.pegEvents.push(`${name} peg${who === 0 ? "" : "s"} ${points} for ${reason}`);
  if (s.scores[who] >= GOAL) {
    finish(s, who);
    return true;
  }
  return false;
}

function finish(s: State, winner: 0 | 1) {
  s.phase = "done";
  s.status = winner === 0 ? "won" : "over";
  const skunk = Math.min(s.scores[0], s.scores[1]) < 91 ? " Skunk!" : "";
  if (winner === 0) {
    s.summary = `You won • ${s.scores[0]}–${s.scores[1]}${skunk}`;
    s.message = `You reached 121 first, ${s.scores[0]}–${s.scores[1]}.${skunk}`;
  } else {
    s.summary = `Computer won • ${s.scores[0]}–${s.scores[1]}${skunk}`;
    s.message = `The computer reached 121 first, ${s.scores[1]}–${s.scores[0]}.${skunk}`;
  }
  s.tone = winner === 0 ? "good" : "warn";
}

// ---------------------------------------------------------------------------
// Hand scoring
// ---------------------------------------------------------------------------

export interface HandScore {
  total: number;
  lines: string[];
}

function runPoints(cards: Card[]): { points: number; label: string } {
  const ranks = [...new Set(cards.map((c) => c.rank))].sort((a, b) => a - b);
  let best = 0;
  let bestLabel = "";
  // Find runs among subsets of distinct ranks; multiplicity from duplicates.
  const n = ranks.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const chosen: number[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) chosen.push(ranks[i]);
    if (chosen.length < 3) continue;
    let consecutive = true;
    for (let i = 1; i < chosen.length; i++) if (chosen[i] !== chosen[i - 1] + 1) consecutive = false;
    if (!consecutive) continue;
    // Only maximal runs count: skip if extendable.
    if (ranks.includes(chosen[0] - 1) || ranks.includes(chosen[chosen.length - 1] + 1)) continue;
    let mult = 1;
    for (const r of chosen) mult *= cards.filter((c) => c.rank === r).length;
    const pts = chosen.length * mult;
    best += pts;
    const kind = mult === 1 ? "run" : mult === 2 ? "double run" : mult === 3 ? "triple run" : "double double run";
    bestLabel += `${bestLabel ? ", " : ""}${kind} of ${chosen.length}`;
  }
  return { points: best, label: bestLabel };
}

export function scoreCribbageHand(hand: Card[], starter: Card, crib: boolean): HandScore {
  const cards = [...hand, starter];
  const lines: string[] = [];
  let total = 0;

  let fifteens = 0;
  for (let size = 2; size <= 5; size++) {
    for (const combo of combinations(cards, size)) {
      if (combo.reduce((sum, c) => sum + value(c), 0) === 15) fifteens++;
    }
  }
  if (fifteens) {
    total += fifteens * 2;
    lines.push(`Fifteens: ${fifteens} × 2 = ${fifteens * 2}`);
  }

  let pairPts = 0;
  const pairLabels: string[] = [];
  for (let r = 1; r <= 13; r++) {
    const count = cards.filter((c) => c.rank === r).length;
    if (count === 2) {
      pairPts += 2;
      pairLabels.push(`pair of ${RANK_LABELS[r]}s`);
    } else if (count === 3) {
      pairPts += 6;
      pairLabels.push(`three ${RANK_LABELS[r]}s`);
    } else if (count === 4) {
      pairPts += 12;
      pairLabels.push(`four ${RANK_LABELS[r]}s`);
    }
  }
  if (pairPts) {
    total += pairPts;
    lines.push(`Pairs: ${pairLabels.join(", ")} = ${pairPts}`);
  }

  const runs = runPoints(cards);
  if (runs.points) {
    total += runs.points;
    lines.push(`Runs: ${runs.label} = ${runs.points}`);
  }

  const suit = hand[0]?.suit;
  const handFlush = hand.length === 4 && hand.every((c) => c.suit === suit);
  if (crib) {
    if (handFlush && starter.suit === suit) {
      total += 5;
      lines.push(`Crib flush of five ${SUIT_SYMBOLS[suit]} = 5`);
    }
  } else if (handFlush) {
    if (starter.suit === suit) {
      total += 5;
      lines.push(`Flush of five ${SUIT_SYMBOLS[suit]} = 5`);
    } else {
      total += 4;
      lines.push(`Flush of four ${SUIT_SYMBOLS[suit]} = 4`);
    }
  }

  const nobs = hand.find((c) => c.rank === 11 && c.suit === starter.suit);
  if (nobs) {
    total += 1;
    lines.push(`His nobs (J${SUIT_SYMBOLS[nobs.suit]} matches starter) = 1`);
  }

  if (total === 0) lines.push("No score");
  return { total, lines };
}

// ---------------------------------------------------------------------------
// Pegging scoring
// ---------------------------------------------------------------------------

function peggingPoints(sequence: Card[]): { points: number; reasons: string[] } {
  const reasons: string[] = [];
  let points = 0;
  const count = sequence.reduce((sum, c) => sum + value(c), 0);
  if (count === 15) {
    points += 2;
    reasons.push("fifteen");
  }
  if (count === 31) {
    points += 2;
    reasons.push("thirty-one");
  }
  const last = sequence[sequence.length - 1];
  let same = 1;
  for (let i = sequence.length - 2; i >= 0; i--) {
    if (sequence[i].rank === last.rank) same++;
    else break;
  }
  if (same === 2) {
    points += 2;
    reasons.push("pair");
  } else if (same === 3) {
    points += 6;
    reasons.push("pair royal");
  } else if (same >= 4) {
    points += 12;
    reasons.push("double pair royal");
  }

  for (let k = sequence.length; k >= 3; k--) {
    const tail = sequence.slice(sequence.length - k);
    const ranks = tail.map((c) => c.rank);
    const distinct = [...new Set(ranks)];
    if (distinct.length < 3) continue;
    const min = Math.min(...distinct);
    const max = Math.max(...distinct);
    if (max - min + 1 !== distinct.length) continue;
    let mult = 1;
    for (const r of distinct) mult *= ranks.filter((x) => x === r).length;
    const pts = distinct.length * mult;
    points += pts;
    reasons.push(mult > 1 ? `run of ${distinct.length} × ${mult}` : `run of ${distinct.length}`);
    break;
  }
  return { points, reasons };
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

function evaluateKeep(keep: Card[]): number {
  let total = 0;
  let n = 0;
  for (let suit = 0 as SuitLoop; suit < 4; suit++) {
    for (let rank = 1; rank <= 13; rank++) {
      if (keep.some((c) => c.rank === rank && c.suit === suit)) continue;
      const starter = makeCard(rank, suit as 0 | 1 | 2 | 3, true);
      total += scoreCribbageHand(keep, starter, false).total;
      n++;
    }
  }
  return total / Math.max(1, n);
}
type SuitLoop = number;

function cribPotential(cards: Card[], own: boolean): number {
  let v = 0;
  const [a, b] = cards;
  if (a.rank === b.rank) v += 2;
  if (value(a) + value(b) === 15) v += 2;
  if (Math.abs(a.rank - b.rank) === 1) v += 1;
  if (Math.abs(a.rank - b.rank) === 2) v += 0.4;
  if (a.suit === b.suit) v += 0.5;
  for (const c of cards) if (c.rank === 5) v += 1.5;
  return own ? v : -v * 1.1;
}

function computerDiscard(s: State) {
  const hand = s.hands[1];
  let bestScore = -Infinity;
  let best: Card[] = [];
  for (const disc of combinations(hand, 2)) {
    const keep = hand.filter((c) => !disc.includes(c));
    const score = evaluateKeep(keep) + cribPotential(disc, s.dealer === 1);
    if (score > bestScore) {
      bestScore = score;
      best = disc;
    }
  }
  s.crib.push(...best);
  s.hands[1] = hand.filter((c) => !best.includes(c));
  s.kept[1] = [...s.hands[1]];
}

function canPlay(card: Card, count: number): boolean {
  return count + value(card) <= 31;
}

function computerPeg(s: State): Card | null {
  const options = s.pegHands[1].filter((c) => canPlay(c, s.count));
  if (!options.length) return null;
  const seq = s.played.map((p) => p.card);
  let best = options[0];
  let bestScore = -Infinity;
  for (const card of options) {
    const result = peggingPoints([...seq, card]);
    const next = s.count + value(card);
    let score = result.points * 10;
    // Avoid leaving counts the opponent can turn into 15 or 31.
    if (next === 5 || next === 21) score -= 4;
    if (next < 5) score -= 1;
    if (next === 15 || next === 31) score += 1;
    // Avoid leading a card that pairs easily? Prefer keeping pairs for response if leading.
    if (s.count === 0 && card.rank === 5) score -= 5;
    if (s.count === 0 && value(card) === 10) score -= 0.5;
    // Keep low cards for flexibility late.
    score -= value(card) * 0.08;
    // If opponent has cards that could pair, avoid playing a rank... unknown, mild.
    score += Math.random() * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Flow
// ---------------------------------------------------------------------------

function playerDiscard(s: State) {
  if (s.selected.length !== 2) {
    s.message = "Select exactly two cards to put into the crib, then press Discard.";
    s.tone = "warn";
    return;
  }
  const disc = s.selected.map((id) => s.hands[0].find((c) => c.id === id)!).filter(Boolean);
  s.crib.push(...disc);
  s.hands[0] = s.hands[0].filter((c) => !s.selected.includes(c.id));
  s.kept[0] = [...s.hands[0]];
  s.selected = [];
  computerDiscard(s);
  s.phase = "cut";
  s.message =
    s.dealer === 1
      ? "You are the non-dealer. Click the deck to cut the starter card."
      : "The computer is the non-dealer and will cut the starter card.";
  s.tone = "turn";
  s.timer = 0.9;
  addLog(s, "Both players discarded two cards to the crib.");
}

function cutStarter(s: State) {
  const index = Math.floor(Math.random() * s.deck.length);
  const starter = s.deck[index];
  starter.faceUp = true;
  s.starter = starter;
  addLog(s, `Starter cut: ${cardName(starter)}.`);
  if (starter.rank === 11) {
    if (addScore(s, s.dealer, 2, "his heels (starter is a jack)")) return;
    s.message = `${s.dealer === 0 ? "You" : "Computer"} score${s.dealer === 0 ? "" : "s"} 2 for his heels.`;
  }
  s.pegHands = [[...s.kept[0]], [...s.kept[1]]];
  s.phase = "pegging";
  s.turn = s.dealer === 0 ? 1 : 0;
  s.count = 0;
  s.played = [];
  s.lastPlayer = null;
  s.goSaid = [false, false];
  s.timer = 0.8;
  if (starter.rank !== 11) {
    s.message = `Starter is ${cardName(starter)}. ${s.turn === 0 ? "You lead the pegging." : "Computer leads the pegging."}`;
  } else {
    s.message += ` ${s.turn === 0 ? "You lead the pegging." : "Computer leads the pegging."}`;
  }
  s.tone = "turn";
  checkPegTurn(s);
}

function seriesCards(): never {
  throw new Error("unused");
}
void seriesCards;

function remainingCards(s: State): number {
  return s.pegHands[0].length + s.pegHands[1].length;
}

function playable(s: State, who: 0 | 1): Card[] {
  return s.pegHands[who].filter((c) => canPlay(c, s.count));
}

function resetSeries(s: State) {
  const leader: 0 | 1 = s.lastPlayer === null ? s.turn : s.lastPlayer === 0 ? 1 : 0;
  s.played = [];
  s.count = 0;
  s.goSaid = [false, false];
  s.lastPlayer = null;
  s.turn = leader;
  if (remainingCards(s) > 0) {
    if (playable(s, leader).length === 0 && s.pegHands[leader].length > 0) {
      s.turn = leader === 0 ? 1 : 0;
    }
    if (s.pegHands[s.turn].length === 0) s.turn = s.turn === 0 ? 1 : 0;
  }
}

function endSeriesIfNeeded(s: State, endedBy31: boolean): boolean {
  if (remainingCards(s) === 0) {
    if (!endedBy31 && s.lastPlayer !== null && s.count !== 31) {
      if (addScore(s, s.lastPlayer, 1, "last card")) return true;
    }
    beginShow(s);
    return true;
  }
  return false;
}

/** Resolve go situations and whose turn it is. Returns true if pegging ended. */
function checkPegTurn(s: State): boolean {
  if (s.phase !== "pegging") return true;
  if (endSeriesIfNeeded(s, false)) return true;

  for (let guard = 0; guard < 6; guard++) {
    const me = s.turn;
    const other: 0 | 1 = me === 0 ? 1 : 0;
    if (playable(s, me).length > 0) {
      s.message = `${me === 0 ? "Your turn" : "Computer's turn"} to play. Count is ${s.count}. ${
        me === 0 ? "Click a card that keeps the count at 31 or less." : ""
      }`;
      s.tone = me === 0 ? "turn" : "info";
      return false;
    }
    // Current player cannot play.
    if (s.pegHands[me].length > 0 || !s.goSaid[me]) {
      if (!s.goSaid[me] && s.count > 0) {
        s.goSaid[me] = true;
        addLog(s, `${me === 0 ? "You say" : "Computer says"} “Go”.`);
      } else {
        s.goSaid[me] = true;
      }
    }
    if (playable(s, other).length > 0) {
      s.turn = other;
      continue;
    }
    // Neither can play: series ends.
    if (s.lastPlayer !== null && s.count !== 31) {
      if (addScore(s, s.lastPlayer, 1, "go")) return true;
    }
    resetSeries(s);
    if (remainingCards(s) === 0) {
      beginShow(s);
      return true;
    }
  }
  return false;
}

function playPegCard(s: State, who: 0 | 1, card: Card) {
  s.pegHands[who] = s.pegHands[who].filter((c) => c.id !== card.id);
  s.played.push({ card, owner: who });
  s.count += value(card);
  s.lastPlayer = who;
  const result = peggingPoints(s.played.map((p) => p.card));
  addLog(s, `${who === 0 ? "You play" : "Computer plays"} ${cardName(card)}. Count ${s.count}.`);
  if (result.points > 0) {
    if (addScore(s, who, result.points, result.reasons.join(" and "))) return;
    s.message = `${who === 0 ? "You score" : "Computer scores"} ${result.points} for ${result.reasons.join(" and ")}. Count ${s.count}.`;
  }
  const endedBy31 = s.count === 31;
  if (endedBy31) {
    if (remainingCards(s) === 0) {
      beginShow(s);
      return;
    }
    resetSeries(s);
    s.timer = 1.1;
    checkPegTurn(s);
    return;
  }
  s.turn = who === 0 ? 1 : 0;
  s.timer = 0.75;
  checkPegTurn(s);
}

function beginShow(s: State) {
  if (s.phase === "done") return;
  if (!s.starter) return;
  const nonDealer: 0 | 1 = s.dealer === 0 ? 1 : 0;
  const dealer = s.dealer;
  const entries: ShowEntry[] = [];
  const make = (title: string, owner: 0 | 1, cards: Card[], crib: boolean): ShowEntry => {
    const score = scoreCribbageHand(cards, s.starter!, crib);
    return { title, owner, cards: [...cards], starter: s.starter!, lines: score.lines, points: score.total };
  };
  entries.push(make(nonDealer === 0 ? "Your hand" : "Computer's hand", nonDealer, s.kept[nonDealer], false));
  entries.push(make(dealer === 0 ? "Your hand" : "Computer's hand", dealer, s.kept[dealer], false));
  entries.push(make(dealer === 0 ? "Your crib" : "Computer's crib", dealer, s.crib, true));
  s.showQueue = entries;
  s.showIndex = 0;
  s.phase = "show";
  s.timer = 0;
  s.message = "Pegging is over. Count the hands: non-dealer first, then dealer, then the crib.";
  s.tone = "info";
}

function scoreCurrentShow(s: State) {
  const entry = s.showQueue[s.showIndex];
  if (!entry) return;
  if (addScore(s, entry.owner, entry.points, `${entry.title.toLowerCase()} (${entry.lines.join("; ")})`)) return;
  s.showIndex++;
  if (s.showIndex >= s.showQueue.length) {
    s.phase = "between";
    s.dealer = s.dealer === 0 ? 1 : 0;
    s.message = `Hand counted. Score: you ${s.scores[0]}, computer ${s.scores[1]}. Press Next Hand to deal again.`;
    s.tone = "info";
    s.timer = 0;
  } else {
    const next = s.showQueue[s.showIndex];
    s.message = `Next: ${next.title}. Press Count to score it.`;
  }
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  const y = 632;
  if (s.phase === "discard" && s.status === "playing") {
    list.push({
      id: "discard",
      label: `Discard to crib (${s.selected.length}/2)`,
      x: 800,
      y,
      w: 240,
      h: 44,
      enabled: s.selected.length === 2,
      primary: true,
    });
  } else if (s.phase === "cut" && s.dealer === 1 && s.status === "playing") {
    list.push({ id: "cut", label: "Cut starter", x: 800, y, w: 180, h: 44, primary: true });
  } else if (s.phase === "show" && s.status === "playing") {
    const entry = s.showQueue[s.showIndex];
    list.push({
      id: "count",
      label: entry ? `Count ${entry.title} (+${entry.points})` : "Count",
      x: 740,
      y,
      w: 300,
      h: 44,
      primary: true,
    });
  } else if (s.phase === "between" && s.status === "playing") {
    list.push({ id: "next", label: "Next Hand", x: 800, y, w: 200, h: 44, primary: true });
  } else if (s.phase === "pegging" && s.turn === 0 && s.status === "playing" && playable(s, 0).length === 0) {
    list.push({ id: "go", label: "Say Go", x: 800, y, w: 160, h: 44, primary: true });
  }
  return list;
}

function handPositions(s: State) {
  return fanPositions(s.hands[0].length, 520, HAND_Y, CW, 520, CW + 14);
}

function pegHandPositions(s: State) {
  return fanPositions(s.pegHands[0].length, 520, HAND_Y, CW, 480, CW + 18);
}

function handleAction(s: State, id: string) {
  if (id === "discard") playerDiscard(s);
  else if (id === "cut") cutStarter(s);
  else if (id === "count") scoreCurrentShow(s);
  else if (id === "next") deal(s);
  else if (id === "go") {
    s.goSaid[0] = true;
    checkPegTurn(s);
  }
}

function handleClick(s: State, x: number, y: number) {
  const button = hitButton(buttons(s), x, y);
  if (button) {
    if (button.enabled === false) {
      s.message = "Select exactly two cards before discarding to the crib.";
      s.tone = "warn";
      return;
    }
    handleAction(s, button.id);
    return;
  }

  if (s.phase === "discard") {
    const pos = handPositions(s);
    const i = hitRow(pos, HAND_Y, CW, CH, x, y);
    if (i >= 0) {
      const card = s.hands[0][i];
      if (s.selected.includes(card.id)) s.selected = s.selected.filter((id) => id !== card.id);
      else if (s.selected.length < 2) s.selected.push(card.id);
      else {
        s.message = "You can discard only two cards. Click a selected card to unselect it.";
        s.tone = "warn";
        return;
      }
      s.message =
        s.selected.length === 2
          ? "Two cards selected. Press Discard to crib to send them to the crib."
          : `Selected ${s.selected.length} of 2 cards for ${s.dealer === 0 ? "your" : "the computer's"} crib.`;
      s.tone = "turn";
    }
    return;
  }

  if (s.phase === "cut") {
    if (inside({ x: 930, y: 250, w: CW, h: CH }, x, y)) {
      if (s.dealer === 1) cutStarter(s);
      else {
        s.message = "The computer is the non-dealer, so it cuts the starter.";
        s.tone = "warn";
      }
    }
    return;
  }

  if (s.phase === "pegging") {
    const pos = pegHandPositions(s);
    const i = hitRow(pos, HAND_Y, CW, CH, x, y);
    if (i < 0) return;
    const card = s.pegHands[0][i];
    if (s.turn !== 0) {
      s.message = "It is the computer's turn to play. Wait for its card.";
      s.tone = "warn";
      return;
    }
    if (!canPlay(card, s.count)) {
      s.message = `${cardName(card)} would make the count ${s.count + value(card)}, which is over 31. Choose a card worth ${31 - s.count} or less.`;
      s.tone = "warn";
      return;
    }
    playPegCard(s, 0, card);
  }
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;

  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
  if (s.status !== "playing") return;

  if (input.pressed("d") && s.phase === "discard" && s.selected.length === 2) playerDiscard(s);
  if (input.pressed("c") && s.phase === "show") scoreCurrentShow(s);
  if (input.pressed("n") && s.phase === "between") deal(s);

  s.timer -= dt;
  if (s.timer > 0) return;

  if (s.phase === "cut" && s.dealer === 0 && !s.starter) {
    cutStarter(s);
    return;
  }

  if (s.phase === "pegging" && s.turn === 1) {
    const card = computerPeg(s);
    if (card) playPegCard(s, 1, card);
    else {
      s.timer = 0.5;
      checkPegTurn(s);
    }
  }
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function holePosition(index: number, lane: number): { x: number; y: number } {
  // Each player has an outward row of 60 holes and a return row of 60 holes.
  const startX = 318;
  const laneY = 62 + lane * 66;
  const clamped = Math.max(0, Math.min(121, index));
  if (clamped === 0) return { x: startX - 24, y: laneY + 8 };
  if (clamped >= 121) return { x: startX + 690, y: laneY + 20 };
  const i = clamped - 1;
  const row = i < 60 ? 0 : 1;
  let pos = i % 60;
  if (row === 1) pos = 59 - pos;
  const group = Math.floor(pos / 5);
  const within = pos % 5;
  const x = startX + group * 56 + within * 10;
  const y = laneY + 8 + row * 24;
  return { x, y };
}

function drawBoard(ctx: CanvasRenderingContext2D, s: State) {
  const x = 236;
  const y = 44;
  const w = 814;
  const h = 164;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 14);
  const wood = ctx.createLinearGradient(0, y, 0, y + h);
  wood.addColorStop(0, "#a56a3c");
  wood.addColorStop(0.45, "#7c4a27");
  wood.addColorStop(1, "#4e2c16");
  ctx.fillStyle = wood;
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(240, 205, 140, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = "#2a1408";
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 10 + i * 13);
    ctx.bezierCurveTo(x + w * 0.3, y + 4 + i * 13, x + w * 0.6, y + 18 + i * 13, x + w - 8, y + 9 + i * 13);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let lane = 0; lane < 2; lane++) {
    for (let i = 0; i <= 121; i++) {
      const p = holePosition(i, lane);
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === 121 ? 5 : i % 5 === 0 ? 3 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = i % 5 === 0 ? "rgba(20, 8, 2, 0.9)" : "rgba(35, 14, 4, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 220, 160, 0.18)";
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const label = lane === 0 ? "YOU" : "CPU";
    drawText(ctx, label, x + 14, 62 + lane * 66 + 20, 12, "rgba(255, 235, 200, 0.9)", "left", 800);
    drawText(ctx, String(s.scores[lane]), x + w - 12, 62 + lane * 66 + 20, 22, "#fff1cf", "right", 800, SERIF);

    const colors = lane === 0 ? ["#f3d36b", "#b88a22"] : ["#e8eef8", "#7d8aa0"];
    const back = holePosition(s.previous[lane], lane);
    const front = holePosition(s.scores[lane], lane);
    const drawPeg = (px: number, py: number, color: string, frontPeg: boolean) => {
      ctx.beginPath();
      ctx.arc(px, py - 3, frontPeg ? 5.5 : 4.5, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(px - 1.5, py - 4.5, 0.5, px, py - 3, 5.5);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, color);
      g.addColorStop(1, "#2b2114");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    };
    if (s.previous[lane] !== s.scores[lane]) drawPeg(back.x, back.y, colors[1], false);
    else drawPeg(back.x - 9, back.y, colors[1], false);
    drawPeg(front.x, front.y, colors[0], true);
  }

  drawText(ctx, "Wooden pegging board • first to 121", x + w / 2, y + h - 11, 12, "rgba(255, 236, 205, 0.7)", "center", 600, SERIF);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.emerald, "Cribbage");
  drawBoard(ctx, s);

  // Side log
  drawPanel(ctx, 30, 220, 190, 210);
  drawText(ctx, "Scoring", 125, 238, 14, "#f0d590", "center", 700, SERIF);
  s.log.slice(0, 6).forEach((line, i) => {
    ctx.save();
    ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
    let text = line;
    while (text.length > 4 && ctx.measureText(text).width > 172) text = text.slice(0, -2);
    if (text !== line) text += "…";
    drawText(ctx, text, 40, 262 + i * 26, 11, i === 0 ? "#fff4d6" : "rgba(240, 232, 214, 0.7)", "left", 600);
    ctx.restore();
  });

  drawText(
    ctx,
    `Dealer: ${s.dealer === 0 ? "You" : "Computer"}   •   Crib: ${s.dealer === 0 ? "You" : "Computer"}   •   Hand ${s.handNumber}`,
    640,
    222,
    14,
    "rgba(245, 236, 214, 0.85)"
  );

  // Computer hand
  const cpuCards = s.phase === "pegging" ? s.pegHands[1] : s.phase === "show" || s.phase === "between" ? s.kept[1] : s.hands[1];
  const cpuPos = fanPositions(cpuCards.length, 560, 246, CW, 420, CW + 8);
  drawText(ctx, s.phase === "pegging" || s.phase === "show" || s.phase === "between" ? "Computer" : "Computer • hidden", 560, 236, 12, "rgba(240,232,214,0.7)");
  cpuCards.forEach((card, i) => {
    const reveal = s.phase === "show" || s.phase === "between" || s.phase === "done";
    drawCard(ctx, { ...card, faceUp: reveal }, cpuPos[i].x, 250, CW, CH, { back: "navy" });
  });

  // Crib
  drawText(ctx, `Crib (${s.crib.length})`, 963, 466, 12, "rgba(240,232,214,0.75)");
  if (s.phase === "show" || s.phase === "between" || s.phase === "done") {
    s.crib.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, 900 + (i % 2) * 40, 480 + Math.floor(i / 2) * 36, 50, 70));
  } else {
    drawPile(ctx, s.crib.length, 930, 480, CW, CH, "burgundy");
    if (s.crib.length === 0) drawSlot(ctx, 930, 480, CW, CH, "Crib");
  }

  // Stock / starter
  if (s.phase === "discard" || s.phase === "cut") {
    const cutHover = s.phase === "cut" && s.dealer === 1;
    drawPile(ctx, s.deck.length, 930, 250, CW, CH, "burgundy");
    if (cutHover) {
      ctx.save();
      roundRectPath(ctx, 926, 246, CW + 8, CH + 8, 9);
      ctx.strokeStyle = `rgba(246, 211, 107, ${0.6 + Math.sin(time * 5) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    drawText(ctx, s.phase === "cut" ? "Cut" : "Deck", 963, 250 + CH + 14, 12, "rgba(240,232,214,0.75)");
  }
  if (s.starter && s.phase !== "discard" && s.phase !== "cut") {
    drawCard(ctx, s.starter, 820, 360, CW, CH, { highlight: true });
    drawText(ctx, "Starter", 853, 360 + CH + 14, 12, "#f0d590");
  }

  // Pegging table
  if (s.phase === "pegging" || (s.played.length && s.phase !== "discard")) {
    drawPanel(ctx, 250, 356, 540, 140, "rgba(0,0,0,0.18)", "rgba(255,255,255,0.12)");
    drawText(ctx, `Count: ${s.count}`, 520, 380, 22, "#ffe39a", "center", 700, SERIF);
    const shown = s.played.slice(-8);
    const pos = fanPositions(shown.length, 520, 398, 54, 500, 62);
    shown.forEach((p, i) => {
      drawCard(ctx, { ...p.card, faceUp: true }, pos[i].x, 398, 54, 76, {
        glow: p.owner === 0 ? "rgba(246, 211, 107, 0.8)" : "rgba(160, 190, 255, 0.8)",
      });
    });
    if (!shown.length) drawText(ctx, "New count starts at 0", 520, 440, 14, "rgba(255,255,255,0.45)");
  }

  // Show phase details
  if ((s.phase === "show" || s.phase === "between") && s.showQueue.length) {
    const idx = Math.min(s.showIndex, s.showQueue.length - 1);
    const entry = s.showQueue[s.phase === "between" ? s.showQueue.length - 1 : idx];
    drawPanel(ctx, 250, 356, 550, 160, "rgba(6,10,12,0.62)", "rgba(217,179,95,0.5)");
    const counted = s.phase === "between" ? "All hands counted" : `${entry.title}: ${entry.points} points`;
    drawText(ctx, counted, 525, 376, 18, "#ffe39a", "center", 700, SERIF);
    entry.cards.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, 270 + i * 58, 394, 52, 74));
    drawCard(ctx, { ...entry.starter, faceUp: true }, 270 + 4 * 58 + 14, 394, 52, 74, { highlight: true });
    const lines = entry.lines.slice(0, 4);
    lines.forEach((line, i) => drawText(ctx, line, 590, 404 + i * 20, 12, "#f3ead6", "left", 600));
    if (s.phase === "show") {
      drawText(ctx, `Counting ${s.showIndex + 1} of ${s.showQueue.length}`, 590, 494, 11, "rgba(240,232,214,0.6)", "left");
    }
  }

  // Player hand
  if (s.phase === "discard") {
    const pos = handPositions(s);
    drawText(ctx, "Your hand • select two cards for the crib", 520, HAND_Y - 14, 13, "rgba(245,236,214,0.85)");
    s.hands[0].forEach((card, i) => {
      drawCard(ctx, card, pos[i].x, HAND_Y, CW, CH, { selected: s.selected.includes(card.id) });
    });
  } else if (s.phase === "pegging") {
    const pos = pegHandPositions(s);
    drawText(ctx, s.turn === 0 ? "Your cards • your turn" : "Your cards • computer to play", 520, HAND_Y - 14, 13, s.turn === 0 ? "#ffe39a" : "rgba(245,236,214,0.75)");
    s.pegHands[0].forEach((card, i) => {
      const legal = s.turn === 0 && canPlay(card, s.count);
      const hover = inside({ x: pos[i].x, y: HAND_Y, w: CW, h: CH }, s.pointerX, s.pointerY);
      drawCard(ctx, card, pos[i].x, HAND_Y, CW, CH, {
        legal,
        dim: s.turn === 0 && !legal,
        lift: hover && legal ? 6 : 0,
      });
    });
  } else {
    const cards = s.kept[0].length ? s.kept[0] : s.hands[0];
    const pos = fanPositions(cards.length, 520, HAND_Y, CW, 480, CW + 18);
    drawText(ctx, "Your hand", 520, HAND_Y - 14, 13, "rgba(245,236,214,0.75)");
    cards.forEach((card, i) => drawCard(ctx, { ...card, faceUp: true }, pos[i].x, HAND_Y, CW, CH));
  }

  // Score panel
  drawPanel(ctx, 30, 450, 190, 120);
  drawText(ctx, "You", 75, 476, 15, "#f3d36b", "center", 800);
  drawText(ctx, String(s.scores[0]), 75, 512, 34, "#fff4d6", "center", 700, SERIF);
  drawText(ctx, "Computer", 170, 476, 15, "#d5deee", "center", 800);
  drawText(ctx, String(s.scores[1]), 170, 512, 34, "#fff4d6", "center", 700, SERIF);
  drawText(ctx, "First to 121", 125, 552, 12, "rgba(240,232,214,0.65)");

  drawMessageBar(ctx, 240, 628, 480, 50, s.message, s.tone);
  const btns = buttons(s);
  for (const b of btns) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  if (s.status === "ready") {
    drawBanner(ctx, W, H, "Cribbage", "Race the computer to 121 on the pegging board. Click to begin.", "ready");
  } else if (s.status === "won" || s.status === "over") {
    drawBanner(ctx, W, H, s.status === "won" ? "You win!" : "Computer wins", s.summary, s.status === "won" ? "won" : "over");
  } else if (s.status === "paused") {
    drawBanner(ctx, W, H, "Paused", "Resume to continue the hand.", "ready");
  }
}

export const cribbage: VideoDefinition<State> = {
  slug: "cribbage",
  width: W,
  height: H,
  hint: "Discard two cards to the crib, peg during play to 31, then count hands. First to 121 wins.",
  startLabel: "Click to deal cribbage",
  touchButtons: [],
  mobileButtons: [
    { label: "Discard", key: "d" },
    { label: "Count", key: "c" },
    { label: "Next hand", key: "n" },
  ],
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
      title: "Cribbage",
      stats: [
        { label: "You", value: String(s.scores[0]) },
        { label: "Computer", value: String(s.scores[1]) },
        { label: "Dealer", value: s.dealer === 0 ? "You" : "Computer" },
        { label: "Count", value: s.phase === "pegging" ? String(s.count) : "—" },
      ],
      message: s.message,
      summary:
        s.summary ||
        `Cribbage • you ${s.scores[0]}, computer ${s.scores[1]}`,
    };
  },
};
