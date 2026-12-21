import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  THEMES,
  cardName,
  drawBanner,
  drawButton,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawPanel,
  drawPile,
  drawSlot,
  drawText,
  fanPositions,
  hitButton,
  hitRow,
  inside,
  readClick,
  shuffle,
  sortByRank,
  sortBySuitRank,
  standardDeck,
  SERIF,
  type Button,
  type Card,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 66;
const CH = 94;
const TARGET = 100;

type Phase = "opening" | "draw" | "discard" | "ai" | "roundEnd" | "done";

interface MeldResult {
  melds: Card[][];
  deadwood: Card[];
  points: number;
}

interface RoundResult {
  title: string;
  lines: string[];
  playerMelds: Card[][];
  playerDead: Card[];
  aiMelds: Card[][];
  aiDead: Card[];
}

interface State {
  status: VideoStatus;
  phase: Phase;
  stock: Card[];
  discard: Card[];
  hands: [Card[], Card[]];
  scores: [number, number];
  turn: 0 | 1;
  dealer: 0 | 1;
  selected: number | null;
  drawnFromDiscard: number | null;
  timer: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  handNumber: number;
  round: RoundResult | null;
  pointerX: number;
  pointerY: number;
  summary: string;
  openingStage: number;
  log: string[];
  sortMode: "suit" | "rank" | "meld";
  lastAction: string;
}

function deadwoodValue(card: Card): number {
  return Math.min(card.rank, 10);
}

function isSet(cards: Card[]): boolean {
  if (cards.length < 3 || cards.length > 4) return false;
  return cards.every((c) => c.rank === cards[0].rank);
}

function isRun(cards: Card[]): boolean {
  if (cards.length < 3) return false;
  if (!cards.every((c) => c.suit === cards[0].suit)) return false;
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  for (let i = 1; i < ranks.length; i++) if (ranks[i] !== ranks[i - 1] + 1) return false;
  return true;
}

function isMeld(cards: Card[]): boolean {
  return isSet(cards) || isRun(cards);
}

/** Best arrangement minimizing deadwood, using subset dynamic programming. */
export function bestMelds(hand: Card[]): MeldResult {
  const n = hand.length;
  const full = (1 << n) - 1;
  const meldMasks: number[] = [];
  for (let mask = 1; mask <= full; mask++) {
    const cards: Card[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) cards.push(hand[i]);
    if (cards.length >= 3 && isMeld(cards)) meldMasks.push(mask);
  }
  const values = hand.map(deadwoodValue);
  const best = new Array<number>(full + 1).fill(Infinity);
  const choice = new Array<number>(full + 1).fill(0);
  best[0] = 0;
  for (let mask = 1; mask <= full; mask++) {
    // Option: leave lowest card as deadwood.
    let low = 0;
    while (!(mask & (1 << low))) low++;
    best[mask] = best[mask & ~(1 << low)] + values[low];
    choice[mask] = 0;
    for (const m of meldMasks) {
      if ((m & mask) !== m) continue;
      if (!(m & (1 << low))) continue;
      const candidate = best[mask & ~m];
      if (candidate < best[mask]) {
        best[mask] = candidate;
        choice[mask] = m;
      }
    }
  }
  const melds: Card[][] = [];
  const deadwood: Card[] = [];
  let mask = full;
  while (mask) {
    const m = choice[mask];
    if (m) {
      const cards: Card[] = [];
      for (let i = 0; i < n; i++) if (m & (1 << i)) cards.push(hand[i]);
      cards.sort((a, b) => (a.suit === b.suit ? a.rank - b.rank : a.rank - b.rank || a.suit - b.suit));
      melds.push(cards);
      mask &= ~m;
    } else {
      let low = 0;
      while (!(mask & (1 << low))) low++;
      deadwood.push(hand[low]);
      mask &= ~(1 << low);
    }
  }
  return { melds, deadwood, points: best[full] === Infinity ? 0 : best[full] };
}

function canLayOff(card: Card, meld: Card[]): boolean {
  if (isSet(meld)) return meld.length < 4 && card.rank === meld[0].rank && !meld.some((c) => c.suit === card.suit);
  if (isRun(meld)) {
    if (card.suit !== meld[0].suit) return false;
    const ranks = meld.map((c) => c.rank);
    const min = Math.min(...ranks);
    const max = Math.max(...ranks);
    return card.rank === min - 1 || card.rank === max + 1;
  }
  return false;
}

function layoff(deadwood: Card[], melds: Card[][]): { remaining: Card[]; melds: Card[][]; laid: Card[] } {
  const groups = melds.map((m) => [...m]);
  let remaining = [...deadwood];
  const laid: Card[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    // Lay off highest value first.
    remaining.sort((a, b) => deadwoodValue(b) - deadwoodValue(a));
    for (const card of remaining) {
      const target = groups.find((g) => canLayOff(card, g));
      if (target) {
        target.push(card);
        remaining = remaining.filter((c) => c.id !== card.id);
        laid.push(card);
        changed = true;
        break;
      }
    }
  }
  return { remaining, melds: groups, laid };
}

function pointsOf(cards: Card[]): number {
  return cards.reduce((sum, c) => sum + deadwoodValue(c), 0);
}

function create(): State {
  const s: State = {
    status: "ready",
    phase: "opening",
    stock: [],
    discard: [],
    hands: [[], []],
    scores: [0, 0],
    turn: 0,
    dealer: 1,
    selected: null,
    drawnFromDiscard: null,
    timer: 0,
    message: "",
    tone: "info",
    handNumber: 0,
    round: null,
    pointerX: -1,
    pointerY: -1,
    summary: "",
    openingStage: 0,
    log: [],
    sortMode: "meld",
    lastAction: "",
  };
  deal(s);
  return s;
}

function addLog(s: State, text: string) {
  s.log.unshift(text);
  if (s.log.length > 6) s.log.length = 6;
}

function arrange(hand: Card[], mode: State["sortMode"]): Card[] {
  if (mode === "rank") return sortByRank(hand);
  if (mode === "suit") return sortBySuitRank(hand);
  const result = bestMelds(hand);
  const ordered: Card[] = [];
  const melds = [...result.melds].sort((a, b) => a[0].rank - b[0].rank);
  for (const m of melds) ordered.push(...[...m].sort((a, b) => a.rank - b.rank || a.suit - b.suit));
  ordered.push(...sortBySuitRank(result.deadwood));
  return ordered;
}

function deal(s: State) {
  s.handNumber++;
  s.dealer = s.dealer === 0 ? 1 : 0;
  const deck = shuffle(standardDeck(1, [0, 1, 2, 3], true));
  s.hands = [[], []];
  for (let i = 0; i < 10; i++) {
    s.hands[0].push(deck.pop()!);
    s.hands[1].push(deck.pop()!);
  }
  const up = deck.pop()!;
  up.faceUp = true;
  s.discard = [up];
  s.stock = deck.map((c) => ({ ...c, faceUp: false }));
  s.hands[0] = arrange(s.hands[0], s.sortMode);
  s.hands[1] = arrange(s.hands[1], "meld");
  s.selected = null;
  s.drawnFromDiscard = null;
  s.round = null;
  s.phase = "opening";
  s.openingStage = 0;
  s.turn = s.dealer === 0 ? 1 : 0;
  s.timer = 0.9;
  s.message =
    s.turn === 0
      ? `Hand ${s.handNumber}. You may take the upcard ${cardName(up)}, or pass and let the computer choose.`
      : `Hand ${s.handNumber}. The computer, as non-dealer, decides first whether to take the upcard ${cardName(up)}.`;
  s.tone = s.turn === 0 ? "turn" : "info";
  addLog(s, `Hand ${s.handNumber} dealt. Upcard ${cardName(up)}.`);
}

function meldIds(hand: Card[]): Set<number> {
  const ids = new Set<number>();
  for (const m of bestMelds(hand).melds) for (const c of m) ids.add(c.id);
  return ids;
}

function deadwoodAfterDiscard(hand: Card[], discard: Card): number {
  return bestMelds(hand.filter((c) => c.id !== discard.id)).points;
}

function bestDiscard(hand: Card[], forbidden: number | null): Card {
  let best = hand[0];
  let bestScore = Infinity;
  const melds = meldIds(hand);
  for (const card of hand) {
    if (card.id === forbidden && hand.length > 1) continue;
    let score = deadwoodAfterDiscard(hand, card) * 10 - deadwoodValue(card);
    if (melds.has(card.id)) score += 40;
    if (score < bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

function startTurnDraw(s: State, player: 0 | 1) {
  s.turn = player;
  s.phase = player === 0 ? "draw" : "ai";
  s.selected = null;
  s.drawnFromDiscard = null;
  s.timer = 0.8;
  if (player === 0) {
    s.message = "Your turn. Draw from the stock or take the top discard.";
    s.tone = "turn";
  } else {
    s.message = "Computer is drawing.";
    s.tone = "info";
  }
}

function takeCard(s: State, player: 0 | 1, fromDiscard: boolean) {
  let card: Card | undefined;
  if (fromDiscard) card = s.discard.pop();
  else card = s.stock.pop();
  if (!card) return;
  card.faceUp = true;
  s.hands[player].push(card);
  s.hands[player] = arrange(s.hands[player], player === 0 ? s.sortMode : "meld");
  if (player === 0) {
    s.phase = "discard";
    s.selected = card.id;
    s.drawnFromDiscard = fromDiscard ? card.id : null;
    const dw = bestMelds(s.hands[0]).points;
    s.message = `You drew ${cardName(card)}${fromDiscard ? " from the discard pile" : " from the stock"}. Select a card to discard. Deadwood now ${dw}.`;
    s.tone = "turn";
  } else {
    addLog(s, `Computer drew from the ${fromDiscard ? "discard pile" : "stock"}.`);
  }
}

function discardCard(s: State, player: 0 | 1, card: Card, knock: boolean) {
  s.hands[player] = s.hands[player].filter((c) => c.id !== card.id);
  card.faceUp = true;
  s.discard.push(card);
  s.selected = null;
  s.hands[player] = arrange(s.hands[player], player === 0 ? s.sortMode : "meld");
  addLog(s, `${player === 0 ? "You" : "Computer"} discarded ${cardName(card)}${knock ? " and knocked" : ""}.`);
  if (knock) {
    resolveKnock(s, player, false);
    return;
  }
  if (s.stock.length <= 2) {
    endCancelled(s);
    return;
  }
  startTurnDraw(s, player === 0 ? 1 : 0);
}

function endCancelled(s: State) {
  s.phase = "roundEnd";
  s.round = {
    title: "Hand cancelled",
    lines: ["The stock is down to two cards and nobody knocked. No points are scored. Deal again."],
    playerMelds: bestMelds(s.hands[0]).melds,
    playerDead: bestMelds(s.hands[0]).deadwood,
    aiMelds: bestMelds(s.hands[1]).melds,
    aiDead: bestMelds(s.hands[1]).deadwood,
  };
  s.message = "The stock ran down to two cards. The hand is cancelled. Press Next Hand.";
  s.tone = "info";
  addLog(s, "Hand cancelled: stock exhausted.");
}

function resolveKnock(s: State, knocker: 0 | 1, gin: boolean) {
  const defender: 0 | 1 = knocker === 0 ? 1 : 0;
  const k = bestMelds(s.hands[knocker]);
  const d = bestMelds(s.hands[defender]);
  const isGin = gin || k.points === 0;
  let defenderDead = d.deadwood;
  let defenderMelds = d.melds;
  let laid: Card[] = [];
  if (!isGin) {
    const result = layoff(d.deadwood, k.melds);
    defenderDead = result.remaining;
    laid = result.laid;
    defenderMelds = [...d.melds];
  }
  const defenderPoints = pointsOf(defenderDead);
  const lines: string[] = [];
  let scorer: 0 | 1 = knocker;
  let points = 0;
  const kName = knocker === 0 ? "You" : "Computer";
  const dName = defender === 0 ? "You" : "Computer";
  if (isGin) {
    points = defenderPoints + 25;
    lines.push(`${kName} went gin. ${dName}'s deadwood is ${defenderPoints}, plus 25 gin bonus.`);
  } else if (defenderPoints <= k.points) {
    scorer = defender;
    points = k.points - defenderPoints + 25;
    lines.push(`${kName} knocked with ${k.points} deadwood.`);
    if (laid.length) lines.push(`${dName} laid off ${laid.map(cardName).join(", ")}.`);
    lines.push(`${dName} has ${defenderPoints} deadwood and undercuts: difference ${k.points - defenderPoints} + 25 bonus.`);
  } else {
    points = defenderPoints - k.points;
    lines.push(`${kName} knocked with ${k.points} deadwood.`);
    if (laid.length) lines.push(`${dName} laid off ${laid.map(cardName).join(", ")}, leaving ${defenderPoints}.`);
    else lines.push(`${dName} has ${defenderPoints} deadwood.`);
    lines.push(`${kName} score${knocker === 0 ? "" : "s"} the difference: ${points}.`);
  }
  s.scores[scorer] += points;
  lines.push(`${scorer === 0 ? "You" : "Computer"} +${points}. Match: you ${s.scores[0]}, computer ${s.scores[1]}.`);

  const playerArr = knocker === 0 ? k : d;
  const aiArr = knocker === 1 ? k : d;
  s.round = {
    title: isGin ? `${kName} ${knocker === 0 ? "go" : "goes"} gin!` : scorer !== knocker ? `${dName} undercut${defender === 0 ? "" : "s"} the knock` : `${kName} knock${knocker === 0 ? "" : "s"}`,
    lines,
    playerMelds: playerArr.melds,
    playerDead: knocker === 0 ? k.deadwood : defenderDead,
    aiMelds: aiArr.melds,
    aiDead: knocker === 1 ? k.deadwood : defenderDead,
  };
  void defenderMelds;
  addLog(s, lines[lines.length - 1]);

  if (s.scores[0] >= TARGET || s.scores[1] >= TARGET) {
    if (s.scores[0] === s.scores[1]) {
      s.phase = "roundEnd";
      s.message = "Scores are tied at the target. Play another hand to break the tie.";
      return;
    }
    const won = s.scores[0] > s.scores[1];
    // Game bonus of 100 for reaching target.
    s.scores[won ? 0 : 1] += 100;
    s.status = won ? "won" : "over";
    s.phase = "done";
    s.summary = won ? `You won • ${s.scores[0]}–${s.scores[1]}` : `Computer won • ${s.scores[1]}–${s.scores[0]}`;
    s.message = `${won ? "You" : "Computer"} reached ${TARGET} and ${won ? "win" : "wins"} the match, including a 100-point game bonus. ${s.scores[0]}–${s.scores[1]}.`;
    s.tone = won ? "good" : "warn";
    return;
  }
  s.phase = "roundEnd";
  s.message = `${lines[0]} Press Next Hand to continue. First to ${TARGET} wins.`;
  s.tone = scorer === 0 ? "good" : "warn";
}

function aiWantsUpcard(hand: Card[], up: Card): boolean {
  const before = bestMelds(hand).points;
  const withCard = [...hand, up];
  const discard = bestDiscard(withCard, up.id);
  const after = deadwoodAfterDiscard(withCard, discard);
  return after + 2 < before || bestMelds(withCard).melds.some((m) => m.some((c) => c.id === up.id));
}

function aiTurn(s: State) {
  const hand = s.hands[1];
  const top = s.discard[s.discard.length - 1];
  const fromDiscard = top ? aiWantsUpcard(hand, top) : false;
  if (fromDiscard || s.stock.length > 0) takeCard(s, 1, fromDiscard);
  const current = s.hands[1];
  const discard = bestDiscard(current, fromDiscard && top ? top.id : null);
  const remaining = current.filter((c) => c.id !== discard.id);
  const dw = bestMelds(remaining).points;
  // Knock with low deadwood; always knock gin.
  const knock = dw === 0 || dw <= 6 || (dw <= 10 && s.stock.length < 12);
  s.timer = 0.9;
  discardCard(s, 1, discard, knock);
  if (s.phase === "ai" || s.phase === "draw") {
    if (s.turn === 0 && s.phase === "draw") s.message = `Computer discarded ${cardName(discard)}. Your turn: draw from the stock or the discard pile.`;
  }
}

function openingPass(s: State, player: 0 | 1) {
  addLog(s, `${player === 0 ? "You pass" : "Computer passes"} on the upcard.`);
  s.openingStage++;
  if (s.openingStage >= 2) {
    s.phase = "draw";
    const nonDealer: 0 | 1 = s.dealer === 0 ? 1 : 0;
    s.turn = nonDealer;
    if (nonDealer === 0) {
      s.phase = "draw";
      s.message = "Both players passed. Draw from the stock to begin.";
      s.tone = "turn";
      // Passing both means non-dealer must draw stock; discard unavailable for first draw.
      s.drawnFromDiscard = -1;
    } else {
      s.phase = "ai";
      s.timer = 0.8;
      s.message = "Both players passed. Computer draws from the stock.";
    }
    return;
  }
  s.turn = player === 0 ? 1 : 0;
  s.timer = 0.8;
  if (s.turn === 0) {
    s.message = `Computer passed. You may take the upcard ${cardName(s.discard[s.discard.length - 1])}, or pass.`;
    s.tone = "turn";
  } else {
    s.message = "Computer decides whether to take the upcard.";
    s.tone = "info";
  }
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  if (s.status !== "playing") return list;
  const y = 646;
  list.push({ id: "sort-meld", label: "Group melds", x: 30, y, w: 112, h: 38, active: s.sortMode === "meld" });
  list.push({ id: "sort-suit", label: "Sort suit", x: 150, y, w: 96, h: 38, active: s.sortMode === "suit" });
  list.push({ id: "sort-rank", label: "Sort rank", x: 254, y, w: 96, h: 38, active: s.sortMode === "rank" });

  if (s.phase === "opening" && s.turn === 0) {
    list.push({ id: "take-up", label: "Take upcard", x: 470, y, w: 140, h: 38, primary: true });
    list.push({ id: "pass", label: "Pass", x: 620, y, w: 100, h: 38 });
  }
  if (s.phase === "discard") {
    const selected = s.hands[0].find((c) => c.id === s.selected);
    const dw = selected ? deadwoodAfterDiscard(s.hands[0], selected) : 99;
    list.push({ id: "discard", label: selected ? `Discard ${cardName(selected)}` : "Discard", x: 470, y, w: 150, h: 38, enabled: !!selected, primary: true });
    list.push({
      id: "knock",
      label: selected ? (dw === 0 ? "Knock: Gin!" : `Knock (${dw})`) : "Knock",
      x: 630,
      y,
      w: 140,
      h: 38,
      enabled: !!selected && dw <= 10,
      primary: !!selected && dw <= 10,
    });
  }
  if (s.phase === "roundEnd") {
    list.push({ id: "next", label: "Next Hand", x: 560, y, w: 160, h: 38, primary: true });
  }
  return list;
}

function handPositions(cards: Card[]) {
  return fanPositions(cards.length, 540, 500, CW, 820, CW + 10);
}

function handleButton(s: State, b: Button) {
  if (b.id === "sort-meld" || b.id === "sort-suit" || b.id === "sort-rank") {
    s.sortMode = b.id === "sort-meld" ? "meld" : b.id === "sort-suit" ? "suit" : "rank";
    s.hands[0] = arrange(s.hands[0], s.sortMode);
    return;
  }
  if (b.enabled === false) {
    if (b.id === "knock") {
      const selected = s.hands[0].find((c) => c.id === s.selected);
      s.message = selected
        ? `You can knock only when deadwood is 10 or less after discarding. Discarding ${cardName(selected)} leaves ${deadwoodAfterDiscard(s.hands[0], selected)}.`
        : "Select the card you want to discard before knocking.";
    } else if (b.id === "discard") {
      s.message = "Select a card in your hand to discard.";
    }
    s.tone = "warn";
    return;
  }
  if (b.id === "take-up") {
    takeCard(s, 0, true);
    return;
  }
  if (b.id === "pass") {
    openingPass(s, 0);
    return;
  }
  if (b.id === "next") {
    deal(s);
    return;
  }
  const selected = s.hands[0].find((c) => c.id === s.selected);
  if (!selected) return;
  if (b.id === "discard" || b.id === "knock") {
    if (s.drawnFromDiscard === selected.id && s.hands[0].length > 1) {
      s.message = `You just took ${cardName(selected)} from the discard pile, so you cannot discard it on the same turn.`;
      s.tone = "warn";
      return;
    }
    if (b.id === "knock") {
      const dw = deadwoodAfterDiscard(s.hands[0], selected);
      if (dw > 10) {
        s.message = `Knocking requires deadwood of 10 or less. This discard leaves ${dw}.`;
        s.tone = "warn";
        return;
      }
      discardCard(s, 0, selected, true);
    } else {
      discardCard(s, 0, selected, false);
    }
  }
}

const STOCK = { x: 430, y: 250, w: CW, h: CH };
const DISCARD = { x: 560, y: 250, w: CW, h: CH };

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    handleButton(s, b);
    return;
  }

  if (inside(DISCARD, x, y)) {
    if (s.phase === "opening" && s.turn === 0) {
      takeCard(s, 0, true);
      return;
    }
    if (s.phase === "draw") {
      if (s.drawnFromDiscard === -1) {
        s.message = "Both players passed on the upcard, so the first draw must come from the stock.";
        s.tone = "warn";
        return;
      }
      takeCard(s, 0, true);
      return;
    }
    if (s.phase === "discard") {
      s.message = "You already drew. Select a card and discard it, or knock if your deadwood allows.";
      s.tone = "warn";
      return;
    }
  }
  if (inside(STOCK, x, y)) {
    if (s.phase === "draw") {
      s.drawnFromDiscard = null;
      takeCard(s, 0, false);
      return;
    }
    if (s.phase === "opening") {
      s.message = "First decide whether to take the upcard or pass.";
      s.tone = "warn";
      return;
    }
    if (s.phase === "discard") {
      s.message = "You already drew this turn. Discard one card.";
      s.tone = "warn";
      return;
    }
  }

  const pos = handPositions(s.hands[0]);
  const i = hitRow(pos, 500, CW, CH, x, y);
  if (i >= 0) {
    const card = s.hands[0][i];
    if (s.phase !== "discard") {
      s.selected = s.selected === card.id ? null : card.id;
      if (s.phase === "draw") {
        s.message = "Draw a card from the stock or discard pile before discarding.";
        s.tone = "warn";
      }
      return;
    }
    // Manual arrangement: if another card is selected, swap positions.
    s.selected = s.selected === card.id ? null : card.id;
    if (s.selected !== null) {
      const dw = deadwoodAfterDiscard(s.hands[0], card);
      s.message =
        dw <= 10
          ? `${cardName(card)} selected. Discarding it leaves ${dw} deadwood, so you may discard or knock${dw === 0 ? " for gin" : ""}.`
          : `${cardName(card)} selected. Discarding it leaves ${dw} deadwood. Knocking needs 10 or less.`;
      s.tone = "turn";
    }
  }
}

function moveSelected(s: State, dir: number) {
  if (s.selected === null) return;
  const hand = [...s.hands[0]];
  const i = hand.findIndex((c) => c.id === s.selected);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= hand.length) return;
  [hand[i], hand[j]] = [hand[j], hand[i]];
  s.hands[0] = hand;
  s.sortMode = "suit";
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  const click = readClick(input);
  if (click) {
    if (click.dragged) {
      // Drag a card to reorder the hand.
      const pos = handPositions(s.hands[0]);
      const from = hitRow(pos, 500, CW, CH, click.sx, click.sy);
      const to = hitRow(pos, 500, CW, CH, click.x, click.y);
      if (from >= 0 && to >= 0 && from !== to && s.phase !== "roundEnd") {
        const hand = [...s.hands[0]];
        const [card] = hand.splice(from, 1);
        hand.splice(to, 0, card);
        s.hands[0] = hand;
        s.selected = card.id;
        return;
      }
      if (from >= 0 && inside(DISCARD, click.x, click.y) && s.phase === "discard") {
        s.selected = s.hands[0][from].id;
        const b = buttons(s).find((btn) => btn.id === "discard");
        if (b) handleButton(s, b);
        return;
      }
    }
    handleClick(s, click.x, click.y);
  }
  if (input.pressed("arrowleft")) moveSelected(s, -1);
  if (input.pressed("arrowright")) moveSelected(s, 1);
  if (input.pressed("k")) {
    const b = buttons(s).find((btn) => btn.id === "knock");
    if (b) handleButton(s, b);
  }
  if (input.pressed("n") && s.phase === "roundEnd") deal(s);
  if (s.status !== "playing") return;

  s.timer -= dt;
  if (s.timer > 0) return;
  if (s.phase === "opening" && s.turn === 1) {
    const up = s.discard[s.discard.length - 1];
    if (up && aiWantsUpcard(s.hands[1], up)) {
      takeCard(s, 1, true);
      const discard = bestDiscard(s.hands[1], up.id);
      const dw = bestMelds(s.hands[1].filter((c) => c.id !== discard.id)).points;
      discardCard(s, 1, discard, dw === 0 || dw <= 5);
      if ((s.phase as Phase) === "draw") s.message = `Computer took the upcard and discarded ${cardName(discard)}. Your turn: draw from the stock or discard pile.`;
    } else {
      openingPass(s, 1);
    }
    s.timer = 0.8;
    return;
  }
  if (s.phase === "ai") {
    if (s.drawnFromDiscard === -1 && s.openingStage >= 2 && s.discard.length === 1 && s.hands[1].length === 10) {
      takeCard(s, 1, false);
      const discard = bestDiscard(s.hands[1], null);
      const dw = bestMelds(s.hands[1].filter((c) => c.id !== discard.id)).points;
      s.drawnFromDiscard = null;
      discardCard(s, 1, discard, dw === 0);
      if ((s.phase as Phase) === "draw") s.message = `Computer discarded ${cardName(discard)}. Your turn: draw from the stock or discard pile.`;
      return;
    }
    aiTurn(s);
    s.timer = 0.8;
  }
}

function drawMeldRow(ctx: CanvasRenderingContext2D, melds: Card[][], dead: Card[], x: number, y: number, label: string) {
  drawText(ctx, label, x, y - 12, 13, "#f0d590", "left", 700);
  let cx = x;
  for (const m of melds) {
    m.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, cx + i * 24, y, 48, 68, { glow: "rgba(126,224,168,0.7)" }));
    cx += m.length * 24 + 36;
  }
  if (melds.length) cx += 10;
  dead.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, cx + i * 30, y, 48, 68, { dim: true }));
  if (dead.length) drawText(ctx, `deadwood ${pointsOf(dead)}`, cx + dead.length * 30 + 8, y + 34, 12, "#ffc2b8", "left");
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  drawFelt(ctx, W, H, THEMES.navy, "Gin Rummy");

  drawPanel(ctx, 30, 58, 210, 120);
  drawText(ctx, `Match to ${TARGET}`, 135, 78, 13, "rgba(240,232,214,0.7)", "center", 600, SERIF);
  drawText(ctx, "You", 85, 106, 14, "#f3d36b");
  drawText(ctx, String(s.scores[0]), 85, 138, 30, "#fff4d6", "center", 700, SERIF);
  drawText(ctx, "Computer", 185, 106, 14, "#c9d6f0");
  drawText(ctx, String(s.scores[1]), 185, 138, 30, "#fff4d6", "center", 700, SERIF);

  drawPanel(ctx, 840, 58, 210, 170);
  drawText(ctx, "Recent play", 945, 78, 13, "#f0d590", "center", 700, SERIF);
  s.log.slice(0, 5).forEach((line, i) => {
    ctx.save();
    ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
    let text = line;
    while (text.length > 4 && ctx.measureText(text).width > 190) text = text.slice(0, -2);
    if (text !== line) text += "…";
    drawText(ctx, text, 850, 104 + i * 24, 11, i === 0 ? "#fff4d6" : "rgba(240,232,214,0.68)", "left", 600);
    ctx.restore();
  });

  if (s.phase === "roundEnd" || s.phase === "done") {
    if (s.round) {
      drawPanel(ctx, 250, 60, 570, 400, "rgba(5,8,14,0.72)", "rgba(217,179,95,0.55)");
      drawText(ctx, s.round.title, 535, 86, 22, "#f3d58a", "center", 700, SERIF);
      drawMeldRow(ctx, s.round.playerMelds, s.round.playerDead, 275, 130, "Your hand");
      drawMeldRow(ctx, s.round.aiMelds, s.round.aiDead, 275, 250, "Computer's hand");
      s.round.lines.slice(0, 4).forEach((line, i) => {
        drawText(ctx, line.length > 78 ? line.slice(0, 76) + "…" : line, 535, 350 + i * 22, 13, "#f3ead6");
      });
    }
  } else {
    // Computer hand, hidden
    const aiPos = fanPositions(s.hands[1].length, 540, 72, 54, 560, 40);
    drawText(ctx, `Computer • ${s.hands[1].length} cards hidden`, 540, 60, 12, "rgba(240,232,214,0.7)");
    s.hands[1].forEach((c, i) => drawCard(ctx, { ...c, faceUp: false }, aiPos[i].x, 74, 54, 76, { back: "burgundy" }));

    // Stock and discard
    const stockHover = inside(STOCK, s.pointerX, s.pointerY);
    const canDraw = s.phase === "draw";
    drawPile(ctx, s.stock.length, STOCK.x, STOCK.y, CW, CH, "burgundy");
    if (canDraw) {
      ctx.save();
      ctx.strokeStyle = `rgba(126, 224, 168, ${0.55 + Math.sin(time * 4) * 0.25 + (stockHover ? 0.2 : 0)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(STOCK.x - 3, STOCK.y - 3, CW + 6, CH + 6);
      ctx.restore();
    }
    drawText(ctx, `Stock ${s.stock.length}`, STOCK.x + CW / 2, STOCK.y + CH + 14, 12, "rgba(240,232,214,0.8)");

    const top = s.discard[s.discard.length - 1];
    if (s.discard.length > 1) drawCard(ctx, { ...s.discard[s.discard.length - 2], faceUp: true }, DISCARD.x + 4, DISCARD.y - 4, CW, CH, { shadow: false });
    if (top) {
      const discardOk = canDraw && s.drawnFromDiscard !== -1;
      const openingOk = s.phase === "opening" && s.turn === 0;
      drawCard(ctx, { ...top, faceUp: true }, DISCARD.x, DISCARD.y, CW, CH, { legal: discardOk || openingOk });
    } else drawSlot(ctx, DISCARD.x, DISCARD.y, CW, CH, "Discard");
    drawText(ctx, "Discard", DISCARD.x + CW / 2, DISCARD.y + CH + 14, 12, "rgba(240,232,214,0.8)");

    const dw = bestMelds(s.hands[0]).points;
    drawPanel(ctx, 270, 262, 140, 74);
    drawText(ctx, "Your deadwood", 340, 282, 12, "rgba(240,232,214,0.7)");
    drawText(ctx, String(dw), 340, 310, 26, dw <= 10 ? "#9ff0bf" : "#fff4d6", "center", 700, SERIF);

    drawPanel(ctx, 650, 262, 170, 74);
    drawText(ctx, "Knock at 10 or less", 735, 284, 12, "rgba(240,232,214,0.75)");
    drawText(ctx, "Gin bonus +25", 735, 310, 12, "#f0d590");
  }

  // Player hand
  const arranged = bestMelds(s.hands[0]);
  const inMeld = new Set<number>();
  arranged.melds.forEach((m) => m.forEach((c) => inMeld.add(c.id)));
  const pos = handPositions(s.hands[0]);
  if (s.phase !== "roundEnd" && s.phase !== "done") {
    drawText(
      ctx,
      s.phase === "discard" ? "Your hand • choose a discard" : "Your hand • green outlines mark melds • drag cards to arrange",
      540,
      484,
      13,
      "rgba(245,236,214,0.85)"
    );
  }
  s.hands[0].forEach((card, i) => {
    const hover = inside({ x: pos[i].x, y: 500, w: pos[i].gap || CW, h: CH }, s.pointerX, s.pointerY);
    drawCard(ctx, card, pos[i].x, 500, CW, CH, {
      selected: s.selected === card.id,
      legal: inMeld.has(card.id) && s.selected !== card.id,
      lift: hover ? 4 : 0,
    });
  });

  drawMessageBar(ctx, 370, 604, 680, 34, s.message, s.tone);
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  if (s.status === "ready") drawBanner(ctx, W, H, "Gin Rummy", "Build sets and runs, then knock with 10 or less deadwood. First to 100 wins the match.", "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "You win the match!" : "Computer wins the match", s.summary, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const ginRummy: VideoDefinition<State> = {
  slug: "gin-rummy",
  width: W,
  height: H,
  hint: "Draw and discard to form sets and runs. Knock when your deadwood is 10 or less. First to 100 points wins.",
  startLabel: "Click to deal gin rummy",
  touchButtons: [],
  mobileButtons: [
    { label: "Knock", key: "k" },
    { label: "Move left", key: "arrowleft" },
    { label: "Move right", key: "arrowright" },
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
      title: "Gin Rummy",
      stats: [
        { label: "You", value: String(s.scores[0]) },
        { label: "Computer", value: String(s.scores[1]) },
        { label: "Deadwood", value: String(bestMelds(s.hands[0]).points) },
        { label: "Hand", value: String(s.handNumber) },
      ],
      message: s.message,
      summary: s.summary || `Gin Rummy • you ${s.scores[0]}, computer ${s.scores[1]}`,
    };
  },
};
