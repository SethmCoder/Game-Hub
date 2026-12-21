import type { FrameInput, VideoDefinition, VideoStatus } from "../../video/runtime";
import {
  RANK_LABELS,
  THEMES,
  cardName,
  drawBanner,
  drawButton,
  drawCard,
  drawFelt,
  drawMessageBar,
  drawNamePlate,
  drawPanel,
  drawPile,
  drawSlot,
  drawText,
  fanPositions,
  hitButton,
  hitRow,
  inside,
  makeJoker,
  readClick,
  shuffle,
  standardDeck,
  SERIF,
  type Button,
  type Card,
} from "./shared";

const W = 1080;
const H = 700;
const CW = 54;
const CH = 76;
const TARGET = 3000;
const NAMES = ["You", "West", "Partner", "East"];

type Stage = "draw" | "meld" | "roundEnd" | "done";

interface Meld {
  rank: number;
  cards: Card[];
}

interface State {
  status: VideoStatus;
  stage: Stage;
  hands: Card[][];
  melds: [Meld[], Meld[]];
  redThrees: [Card[], Card[]];
  stock: Card[];
  discard: Card[];
  frozen: boolean;
  turn: number;
  dealer: number;
  scores: [number, number];
  opened: [boolean, boolean];
  selected: number[];
  selectedMeld: number | null;
  tookPile: boolean;
  timer: number;
  message: string;
  tone: "info" | "warn" | "good" | "turn";
  log: string[];
  handNumber: number;
  pointerX: number;
  pointerY: number;
  summary: string;
  roundLines: string[];
  meldsAtTurnStart: number;
  drewThisTurn: boolean;
}

function teamOf(player: number): 0 | 1 {
  return (player % 2) as 0 | 1;
}

function isWild(card: Card): boolean {
  return card.joker || card.rank === 2;
}

function isRedThree(card: Card): boolean {
  return !card.joker && card.rank === 3 && (card.suit === 1 || card.suit === 2);
}

function isBlackThree(card: Card): boolean {
  return !card.joker && card.rank === 3 && (card.suit === 0 || card.suit === 3);
}

function cardPoints(card: Card): number {
  if (card.joker) return 50;
  if (card.rank === 2 || card.rank === 1) return 20;
  if (isRedThree(card)) return 100;
  if (card.rank >= 8) return 10;
  return 5;
}

function canastaDeck(): Card[] {
  const deck = standardDeck(2, [0, 1, 2, 3], true);
  deck.push(makeJoker(true), makeJoker(true), makeJoker(false), makeJoker(false));
  return shuffle(deck);
}

function create(): State {
  const s: State = {
    status: "ready",
    stage: "draw",
    hands: [[], [], [], []],
    melds: [[], []],
    redThrees: [[], []],
    stock: [],
    discard: [],
    frozen: false,
    turn: 0,
    dealer: 3,
    scores: [0, 0],
    opened: [false, false],
    selected: [],
    selectedMeld: null,
    tookPile: false,
    timer: 0,
    message: "",
    tone: "info",
    log: [],
    handNumber: 0,
    pointerX: -1,
    pointerY: -1,
    summary: "",
    roundLines: [],
    meldsAtTurnStart: 0,
    drewThisTurn: false,
  };
  deal(s);
  return s;
}

function addLog(s: State, text: string) {
  s.log.unshift(text);
  if (s.log.length > 8) s.log.length = 8;
}

function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    const aw = isWild(a) ? 1 : 0;
    const bw = isWild(b) ? 1 : 0;
    if (aw !== bw) return aw - bw;
    return a.rank - b.rank || a.suit - b.suit || Number(a.joker) - Number(b.joker);
  });
}

function minimumMeld(score: number): number {
  if (score < 0) return 15;
  if (score < 1500) return 50;
  if (score < 3000) return 90;
  return 120;
}

function deal(s: State) {
  s.handNumber++;
  s.dealer = (s.dealer + 1) % 4;
  const deck = canastaDeck();
  s.hands = [[], [], [], []];
  for (let i = 0; i < 11; i++) for (let p = 0; p < 4; p++) s.hands[p].push(deck.pop()!);
  s.melds = [[], []];
  s.redThrees = [[], []];
  s.opened = [false, false];
  s.discard = [];
  s.stock = deck;
  s.frozen = false;
  s.selected = [];
  s.selectedMeld = null;
  s.roundLines = [];
  s.tookPile = false;

  // Turn the first discard. Red threes and wild cards freeze the pile; red three is replaced? Standard: if upcard is red three, it is placed with dealer? Simpler: bury red three and turn another, freeze if wild.
  let up = s.stock.pop()!;
  while (isRedThree(up) && s.stock.length) {
    s.stock.unshift(up);
    up = s.stock.pop()!;
  }
  up.faceUp = true;
  s.discard.push(up);
  if (isWild(up)) s.frozen = true;

  for (let p = 0; p < 4; p++) replaceRedThrees(s, p);
  s.hands = s.hands.map(sortHand);
  s.turn = (s.dealer + 1) % 4;
  s.stage = "draw";
  s.drewThisTurn = false;
  s.timer = 0.9;
  s.meldsAtTurnStart = 0;
  addLog(s, `Hand ${s.handNumber}. ${NAMES[s.dealer]} deals. Upcard ${cardName(up)}.`);
  describeTurn(s);
}

function replaceRedThrees(s: State, player: number) {
  let changed = true;
  while (changed) {
    changed = false;
    const reds = s.hands[player].filter(isRedThree);
    if (!reds.length) break;
    for (const red of reds) {
      s.hands[player] = s.hands[player].filter((c) => c.id !== red.id);
      s.redThrees[teamOf(player)].push(red);
      const replacement = s.stock.pop();
      if (replacement) {
        replacement.faceUp = true;
        s.hands[player].push(replacement);
      }
      addLog(s, `${NAMES[player]} lays down red three ${cardName(red)}.`);
      changed = true;
    }
  }
}

function describeTurn(s: State) {
  if (s.stage === "roundEnd" || s.stage === "done") return;
  const team = teamOf(s.turn);
  const req = s.opened[team] ? "" : ` Initial meld needs ${minimumMeld(s.scores[team])} points.`;
  if (s.turn === 0) {
    if (s.stage === "draw") s.message = `Your turn. Draw from the stock or pick up the discard pile if legal.${req}`;
    else s.message = `Select cards to meld or add to a meld, then discard one card.${req}`;
    s.tone = "turn";
  } else {
    s.message = `${NAMES[s.turn]} is ${s.stage === "draw" ? "drawing" : "melding and discarding"}.`;
    s.tone = "info";
  }
}

function naturalCount(cards: Card[]): number {
  return cards.filter((c) => !isWild(c)).length;
}

function wildCount(cards: Card[]): number {
  return cards.filter(isWild).length;
}

function validMeldCards(cards: Card[], goingOut: boolean): string | null {
  if (cards.length < 3) return "A meld needs at least three cards.";
  if (cards.some(isRedThree)) return "Red threes are laid down separately and are not melded.";
  if (cards.every(isBlackThree)) {
    if (!goingOut) return "Black threes can be melded only when going out.";
    if (cards.some(isWild)) return "A black-three meld cannot contain wild cards.";
    return null;
  }
  if (cards.some(isBlackThree)) return "Black threes cannot be mixed into other melds.";
  const naturals = cards.filter((c) => !isWild(c));
  if (naturals.length < 2) return "A meld needs at least two natural cards.";
  if (wildCount(cards) > 3) return "A meld can contain at most three wild cards.";
  if (!naturals.every((c) => c.rank === naturals[0].rank)) return "Natural cards in a meld must all have the same rank.";
  if (cards.length > 7 && false) return null;
  return null;
}

function meldValue(cards: Card[]): number {
  return cards.reduce((sum, c) => sum + cardPoints(c), 0);
}

function findMeld(s: State, team: 0 | 1, rank: number): Meld | undefined {
  return s.melds[team].find((m) => m.rank === rank);
}

function hasCanasta(team: 0 | 1, melds: [Meld[], Meld[]]): boolean {
  return melds[team].some((m) => m.cards.length >= 7 && m.rank !== 3);
}

function canAddToMeld(meld: Meld, cards: Card[]): string | null {
  if (meld.rank === 3) return "Black threes cannot be extended.";
  for (const c of cards) {
    if (isRedThree(c) || isBlackThree(c)) return "Threes cannot be added to this meld.";
    if (!isWild(c) && c.rank !== meld.rank) return `${cardName(c)} does not match the ${RANK_LABELS[meld.rank]} meld.`;
  }
  const combined = [...meld.cards, ...cards];
  if (wildCount(combined) > 3) return "A meld can contain at most three wild cards.";
  if (naturalCount(combined) < 2) return "A meld needs at least two natural cards.";
  return null;
}

function selectedCards(s: State): Card[] {
  return s.hands[0].filter((c) => s.selected.includes(c.id));
}

function teamCanGoOut(s: State, team: 0 | 1, extraMelds: Meld[] = []): boolean {
  const melds: [Meld[], Meld[]] = [[...s.melds[0]], [...s.melds[1]]];
  melds[team] = [...melds[team], ...extraMelds];
  return hasCanasta(team, melds);
}

// ---------------------------------------------------------------------------
// Drawing and pile
// ---------------------------------------------------------------------------

function drawFromStock(s: State, player: number) {
  if (!s.stock.length) {
    endRound(s, -1, false);
    return;
  }
  const card = s.stock.pop()!;
  card.faceUp = true;
  if (isRedThree(card)) {
    s.redThrees[teamOf(player)].push(card);
    addLog(s, `${NAMES[player]} drew red three ${cardName(card)} and draws again.`);
    drawFromStock(s, player);
    return;
  }
  s.hands[player].push(card);
  s.hands[player] = sortHand(s.hands[player]);
  s.stage = "meld";
  s.drewThisTurn = true;
  s.meldsAtTurnStart = s.melds[teamOf(player)].length;
  if (player === 0) addLog(s, `You drew ${cardName(card)} from the stock.`);
  else addLog(s, `${NAMES[player]} drew from the stock.`);
  describeTurn(s);
}

function pilePickupError(s: State, player: number, chosen: Card[]): string | null {
  const top = s.discard[s.discard.length - 1];
  if (!top) return "The discard pile is empty.";
  if (isWild(top)) return "The top discard is a wild card, so the pile cannot be picked up.";
  if (isBlackThree(top)) return "A black three on top blocks the discard pile.";
  if (isRedThree(top)) return "The pile cannot be picked up with a red three on top.";
  const team = teamOf(player);
  const matchingNaturals = chosen.filter((c) => !isWild(c) && c.rank === top.rank);
  const existing = findMeld(s, team, top.rank);
  if (s.frozen || !s.opened[team]) {
    if (matchingNaturals.length < 2) {
      return s.frozen
        ? `The pile is frozen. You need two natural ${RANK_LABELS[top.rank]}s from your hand to take ${cardName(top)}.`
        : `Before your partnership opens, take the pile only with two natural ${RANK_LABELS[top.rank]}s.`;
    }
  } else if (matchingNaturals.length < 2 && !(existing && existing.cards.length < 7)) {
    if (existing && existing.cards.length >= 7) {
      // Adding to completed canasta is allowed in many rules.
    } else {
      return `To take the pile, use two matching cards from your hand or an existing meld of ${RANK_LABELS[top.rank]}s.`;
    }
  }
  const others = chosen.filter((c) => isWild(c) || c.rank !== top.rank || isBlackThree(c) || isRedThree(c));
  const otherNaturals = others.filter((c) => !isWild(c));
  const otherRanks = [...new Set(otherNaturals.map((c) => c.rank))];
  for (const rank of otherRanks) {
    const group = otherNaturals.filter((c) => c.rank === rank);
    const target = findMeld(s, team, rank);
    if (rank === 3) return "Black threes cannot be used to pick up the discard pile.";
    if (!(target && s.opened[team]) && group.length < 3) {
      return `The selected ${RANK_LABELS[rank]}s do not form a meld of three. Select only cards that will be melded.`;
    }
  }
  if (others.some(isWild) && matchingNaturals.length >= 2 && wildCount(chosen.filter((c) => c.rank === top.rank || isWild(c))) > 3) {
    return "A meld can contain at most three wild cards.";
  }

  // Initial meld requirement if not opened: top + matching cards + other selected melds must meet minimum.
  if (!s.opened[team]) {
    const value = meldValue([top, ...chosen]);
    if (value < minimumMeld(s.scores[team])) {
      return `Picking up now must meet the initial meld of ${minimumMeld(s.scores[team])}. Selected cards plus ${cardName(top)} total ${value}. Include more meld cards.`;
    }
  }
  return null;
}

function takePile(s: State, player: number, chosen: Card[]) {
  const top = s.discard[s.discard.length - 1];
  const team = teamOf(player);
  const pile = s.discard.splice(0, s.discard.length);
  // Remove chosen from hand.
  const chosenIds = new Set(chosen.map((c) => c.id));
  s.hands[player] = s.hands[player].filter((c) => !chosenIds.has(c.id));

  const meldCards = [top, ...chosen.filter((c) => isWild(c) || c.rank === top.rank)];
  const others = chosen.filter((c) => !meldCards.includes(c));
  const existing = findMeld(s, team, top.rank);
  if (existing && naturalCount(meldCards) + naturalCount(existing.cards) >= 2 && wildCount([...existing.cards, ...meldCards]) <= 3 && canAddToMeld(existing, meldCards) === null) {
    existing.cards.push(...meldCards);
  } else if (existing && meldCards.filter((c) => !isWild(c)).every((c) => c.rank === top.rank) && wildCount([...existing.cards, ...meldCards]) <= 3) {
    existing.cards.push(...meldCards);
  } else {
    s.melds[team].push({ rank: top.rank, cards: meldCards });
  }

  // Other selected cards form melds by rank if valid.
  const groups = new Map<number, Card[]>();
  for (const c of others) {
    if (isWild(c)) continue;
    const list = groups.get(c.rank) ?? [];
    list.push(c);
    groups.set(c.rank, list);
  }
  const leftover: Card[] = others.filter(isWild);
  for (const [rank, cards] of groups) {
    const target = findMeld(s, team, rank);
    if (target && canAddToMeld(target, cards) === null) target.cards.push(...cards);
    else if (cards.length >= 3 && rank !== 3) s.melds[team].push({ rank, cards });
    else leftover.push(...cards);
  }
  s.hands[player].push(...leftover);

  // Rest of pile goes to hand, red threes aside.
  for (const card of pile) {
    if (card.id === top.id) continue;
    if (isRedThree(card)) s.redThrees[team].push(card);
    else s.hands[player].push(card);
  }
  if (pile.some(isWild)) {
    // wilds already in pile remain frozen only if discarded later
  }
  s.frozen = false;
  s.opened[team] = true;
  s.hands[player] = sortHand(s.hands[player]);
  replaceRedThrees(s, player);
  s.stage = "meld";
  s.drewThisTurn = true;
  s.tookPile = true;
  s.selected = [];
  s.meldsAtTurnStart = s.melds[team].length;
  addLog(s, `${NAMES[player]} picked up the discard pile (${pile.length} cards) with ${cardName(top)}.`);
  describeTurn(s);
  if (player === 0) s.message = `You picked up ${pile.length} cards. Meld if you wish, then discard one card.`;
}

// ---------------------------------------------------------------------------
// Player melding
// ---------------------------------------------------------------------------

function layPlayerMeld(s: State) {
  const cards = selectedCards(s);
  const team: 0 | 1 = 0;
  if (!cards.length) {
    s.message = "Select cards in your hand to meld.";
    s.tone = "warn";
    return;
  }
  const goingOut = cards.length === s.hands[0].length || cards.length === s.hands[0].length - 1;
  if (s.selectedMeld !== null) {
    const meld = s.melds[team][s.selectedMeld];
    if (meld) {
      const err = canAddToMeld(meld, cards);
      if (err) {
        s.message = err;
        s.tone = "warn";
        return;
      }
      if (!s.opened[team]) {
        s.message = "Your partnership must make its initial meld before adding cards.";
        s.tone = "warn";
        return;
      }
      if (cards.length >= s.hands[0].length && !teamCanGoOut(s, team)) {
        s.message = "You cannot go out until your partnership has a canasta of seven cards.";
        s.tone = "warn";
        return;
      }
      meld.cards.push(...cards);
      removeFromHand(s, 0, cards);
      s.selected = [];
      s.selectedMeld = null;
      addLog(s, `You added ${cards.length} card(s) to the ${RANK_LABELS[meld.rank]} meld.`);
      afterPlayerMeld(s);
      return;
    }
  }

  // Split selection into rank groups; wilds attach to a group if only one group.
  const naturals = cards.filter((c) => !isWild(c));
  const wilds = cards.filter(isWild);
  const ranks = [...new Set(naturals.map((c) => c.rank))];
  if (ranks.length > 1) {
    // Multiple melds at once, useful for initial meld. Wilds not assigned automatically unless one group.
    if (wilds.length) {
      s.message = "When melding several ranks at once, leave wild cards unselected and add them to one meld afterward.";
      s.tone = "warn";
      return;
    }
    const groups = ranks.map((rank) => naturals.filter((c) => c.rank === rank));
    for (const group of groups) {
      const existing = findMeld(s, team, group[0].rank);
      if (existing) {
        const err = canAddToMeld(existing, group);
        if (err && group.length < 3) {
          s.message = err;
          s.tone = "warn";
          return;
        }
      } else {
        const err = validMeldCards(group, goingOut);
        if (err) {
          s.message = `${RANK_LABELS[group[0].rank]}s: ${err}`;
          s.tone = "warn";
          return;
        }
      }
    }
    const value = meldValue(cards);
    if (!s.opened[team] && value < minimumMeld(s.scores[team])) {
      s.message = `Initial meld requires ${minimumMeld(s.scores[team])} points. These cards total ${value}.`;
      s.tone = "warn";
      return;
    }
    if (cards.length >= s.hands[0].length && !hasCanasta(team, s.melds) && !groups.some((g) => g.length >= 7)) {
      s.message = "You cannot go out until your partnership has a canasta.";
      s.tone = "warn";
      return;
    }
    for (const group of groups) {
      const existing = findMeld(s, team, group[0].rank);
      if (existing && canAddToMeld(existing, group) === null) existing.cards.push(...group);
      else s.melds[team].push({ rank: group[0].rank, cards: [...group] });
    }
    removeFromHand(s, 0, cards);
    s.opened[team] = true;
    s.selected = [];
    addLog(s, `You melded ${cards.length} cards.`);
    afterPlayerMeld(s);
    return;
  }

  const rank = ranks[0];
  if (rank === undefined) {
    s.message = "Wild cards alone cannot form a meld. Include at least two natural cards of one rank.";
    s.tone = "warn";
    return;
  }
  const existing = findMeld(s, team, rank);
  if (existing && s.opened[team]) {
    const err = canAddToMeld(existing, cards);
    if (!err) {
      if (cards.length >= s.hands[0].length && !teamCanGoOut(s, team) && existing.cards.length + cards.length < 7) {
        s.message = "You cannot go out until your partnership has a canasta.";
        s.tone = "warn";
        return;
      }
      existing.cards.push(...cards);
      removeFromHand(s, 0, cards);
      s.selected = [];
      addLog(s, `You added cards to the ${RANK_LABELS[rank]} meld.`);
      afterPlayerMeld(s);
      return;
    }
  }
  const err = validMeldCards(cards, goingOut);
  if (err) {
    s.message = err;
    s.tone = "warn";
    return;
  }
  if (!s.opened[team] && meldValue(cards) < minimumMeld(s.scores[team])) {
    s.message = `Initial meld requires ${minimumMeld(s.scores[team])} points. These cards total ${meldValue(cards)}. Select additional melds together to reach it.`;
    s.tone = "warn";
    return;
  }
  if (cards.length >= s.hands[0].length && !teamCanGoOut(s, team) && cards.length < 7) {
    s.message = "You cannot go out until your partnership has a canasta.";
    s.tone = "warn";
    return;
  }
  if (existing && rank !== 3) existing.cards.push(...cards);
  else s.melds[team].push({ rank, cards: [...cards] });
  removeFromHand(s, 0, cards);
  s.opened[team] = true;
  s.selected = [];
  addLog(s, `You melded ${cards.map(cardName).join(", ")}.`);
  afterPlayerMeld(s);
}

function removeFromHand(s: State, player: number, cards: Card[]) {
  const ids = new Set(cards.map((c) => c.id));
  s.hands[player] = s.hands[player].filter((c) => !ids.has(c.id));
}

function afterPlayerMeld(s: State) {
  s.hands[0] = sortHand(s.hands[0]);
  if (s.hands[0].length === 0) {
    if (hasCanasta(0, s.melds)) {
      endRound(s, 0, s.meldsAtTurnStart === 0);
      return;
    }
  }
  const canastas = s.melds[0].filter((m) => m.cards.length >= 7).length;
  s.message = `Meld placed.${canastas ? ` Your partnership has ${canastas} canasta${canastas === 1 ? "" : "s"}.` : ""} Select one card and discard it to end your turn.`;
  s.tone = "turn";
}

function discardPlayer(s: State) {
  const cards = selectedCards(s);
  if (cards.length !== 1) {
    s.message = "Select exactly one card to discard.";
    s.tone = "warn";
    return;
  }
  const card = cards[0];
  if (isRedThree(card)) {
    s.message = "Red threes are placed on the table automatically and cannot be discarded.";
    s.tone = "warn";
    return;
  }
  const remaining = s.hands[0].length - 1;
  if (remaining === 0 && !hasCanasta(0, s.melds)) {
    s.message = "Discarding your last card would go out, but your partnership needs a canasta first.";
    s.tone = "warn";
    return;
  }
  if (!s.opened[0] && s.tookPile) {
    // already opened by pickup
  }
  removeFromHand(s, 0, [card]);
  placeDiscard(s, 0, card);
  s.selected = [];
  if (s.hands[0].length === 0) {
    endRound(s, 0, false);
    return;
  }
  endTurn(s);
}

function placeDiscard(s: State, player: number, card: Card) {
  card.faceUp = true;
  s.discard.push(card);
  if (isWild(card)) s.frozen = true;
  addLog(s, `${NAMES[player]} discarded ${cardName(card)}${isWild(card) ? ", freezing the pile" : ""}${isBlackThree(card) ? ", blocking the pile" : ""}.`);
}

function endTurn(s: State) {
  s.tookPile = false;
  s.turn = (s.turn + 1) % 4;
  s.stage = "draw";
  s.drewThisTurn = false;
  s.selected = [];
  s.selectedMeld = null;
  s.timer = 0.85;
  if (!s.stock.length && s.stage === "draw") {
    // next player may still take pile; if not, round ends when they cannot draw.
  }
  describeTurn(s);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function scoreTeam(s: State, team: 0 | 1, wentOut: number, concealed: boolean): { total: number; lines: string[] } {
  const lines: string[] = [];
  let total = 0;
  let meldPoints = 0;
  let bonus = 0;
  let canastas = 0;
  for (const m of s.melds[team]) {
    meldPoints += meldValue(m.cards);
    if (m.cards.length >= 7 && m.rank !== 3) {
      canastas++;
      const natural = wildCount(m.cards) === 0;
      bonus += natural ? 500 : 300;
    }
  }
  total += meldPoints + bonus;
  lines.push(`Melds ${meldPoints}, canasta bonuses ${bonus} (${canastas})`);
  if (wentOut >= 0 && teamOf(wentOut) === team) {
    const outBonus = concealed ? 200 : 100;
    total += outBonus;
    lines.push(`Going out +${outBonus}${concealed ? " concealed" : ""}`);
  }
  const reds = s.redThrees[team].length;
  let redPoints = reds === 4 ? 800 : reds * 100;
  if (s.melds[team].length === 0) redPoints = -redPoints;
  total += redPoints;
  lines.push(`Red threes ${redPoints}`);
  const players = team === 0 ? [0, 2] : [1, 3];
  const inHand = players.reduce((sum, p) => sum + s.hands[p].reduce((v, c) => v + (isRedThree(c) ? 0 : cardPoints(c)), 0), 0);
  total -= inHand;
  lines.push(`Cards in hand −${inHand}`);
  return { total, lines };
}

function endRound(s: State, wentOut: number, concealed: boolean) {
  const ours = scoreTeam(s, 0, wentOut, concealed);
  const theirs = scoreTeam(s, 1, wentOut, concealed);
  s.scores[0] += ours.total;
  s.scores[1] += theirs.total;
  s.roundLines = [
    wentOut >= 0 ? `${NAMES[wentOut]} went out.` : "The stock ran out, ending the hand.",
    `Your partnership: ${ours.total} (${ours.lines.join("; ")})`,
    `Opponents: ${theirs.total} (${theirs.lines.join("; ")})`,
    `Match: your partnership ${s.scores[0]}, opponents ${s.scores[1]}. Target ${TARGET}.`,
  ];
  addLog(s, `Hand scored: us ${ours.total}, them ${theirs.total}.`);
  const usDone = s.scores[0] >= TARGET;
  const themDone = s.scores[1] >= TARGET;
  if ((usDone || themDone) && s.scores[0] !== s.scores[1]) {
    const won = s.scores[0] > s.scores[1];
    s.status = won ? "won" : "over";
    s.stage = "done";
    s.summary = won ? `You won • ${s.scores[0]}–${s.scores[1]}` : `Opponents won • ${s.scores[1]}–${s.scores[0]}`;
    s.message = `${won ? "Your partnership" : "The opponents"} reached ${TARGET}. Final score ${s.scores[0]}–${s.scores[1]}.`;
    s.tone = won ? "good" : "warn";
    return;
  }
  s.stage = "roundEnd";
  s.message = `Hand complete. Your partnership ${s.scores[0]}, opponents ${s.scores[1]}. Press Next Hand.`;
  s.tone = ours.total >= theirs.total ? "good" : "info";
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

function aiMeldOptions(hand: Card[]): Map<number, Card[]> {
  const groups = new Map<number, Card[]>();
  for (const c of hand) {
    if (isWild(c) || isRedThree(c) || isBlackThree(c)) continue;
    const list = groups.get(c.rank) ?? [];
    list.push(c);
    groups.set(c.rank, list);
  }
  return groups;
}

function aiTryPickup(s: State, player: number): boolean {
  const top = s.discard[s.discard.length - 1];
  if (!top || s.discard.length === 0) return false;
  if (isWild(top) || isBlackThree(top) || isRedThree(top)) return false;
  const hand = s.hands[player];
  const team = teamOf(player);
  const matches = hand.filter((c) => !isWild(c) && c.rank === top.rank);
  const existing = findMeld(s, team, top.rank);
  let chosen: Card[] = [];
  if (matches.length >= 2) chosen = matches.slice(0, 2);
  else if (!s.frozen && s.opened[team] && existing) chosen = [];
  else return false;

  if (!s.opened[team]) {
    // Add other natural groups of 3+ to meet requirement.
    const groups = aiMeldOptions(hand.filter((c) => !chosen.includes(c)));
    for (const [rank, cards] of groups) {
      if (rank === top.rank) continue;
      if (cards.length >= 3) chosen.push(...cards);
    }
    // add wilds to top meld if useful and legal
    const wilds = hand.filter(isWild).slice(0, 1);
    if (meldValue([top, ...chosen]) < minimumMeld(s.scores[team])) chosen.push(...wilds.filter((w) => !chosen.includes(w)));
  }
  if (pilePickupError(s, player, chosen)) return false;
  // Prefer pile if it has several cards or helps.
  if (s.discard.length < 2 && matches.length >= 3 && Math.random() < 0.5) return false;
  takePile(s, player, chosen);
  return true;
}

function aiMeld(s: State, player: number) {
  const team = teamOf(player);
  const hand = s.hands[player];

  // Add to existing melds.
  if (s.opened[team]) {
    for (const meld of s.melds[team]) {
      if (meld.rank === 3) continue;
      const additions = s.hands[player].filter((c) => !isWild(c) && c.rank === meld.rank);
      const usable = additions.filter(() => true);
      if (!usable.length) continue;
      // Keep at least one card to discard unless going out legally.
      const remainingAfter = s.hands[player].length - usable.length;
      if (remainingAfter === 0 && !hasCanasta(team, s.melds) && meld.cards.length + usable.length < 7) continue;
      if (canAddToMeld(meld, usable) === null) {
        meld.cards.push(...usable);
        removeFromHand(s, player, usable);
      }
    }
    // Add a wild to a meld close to canasta.
    const wilds = s.hands[player].filter(isWild);
    for (const meld of s.melds[team]) {
      if (!wilds.length) break;
      if (meld.rank === 3) continue;
      if (meld.cards.length >= 5 && meld.cards.length < 7 && wildCount(meld.cards) < 3 && s.hands[player].length > 2) {
        const w = wilds.shift()!;
        if (canAddToMeld(meld, [w]) === null) {
          meld.cards.push(w);
          removeFromHand(s, player, [w]);
        }
      }
    }
  }

  const groups = [...aiMeldOptions(s.hands[player]).entries()].filter(([rank, cards]) => cards.length >= 3 && !findMeld(s, team, rank));
  if (!s.opened[team]) {
    const value = groups.reduce((sum, [, cards]) => sum + meldValue(cards), 0);
    const wilds = s.hands[player].filter(isWild);
    let total = value;
    const extraWilds: Card[] = [];
    if (groups.length && total < minimumMeld(s.scores[team])) {
      for (const w of wilds.slice(0, 2)) {
        if (total >= minimumMeld(s.scores[team])) break;
        extraWilds.push(w);
        total += cardPoints(w);
      }
    }
    const cardsUsed = groups.reduce((sum, [, cards]) => sum + cards.length, 0) + extraWilds.length;
    if (groups.length && total >= minimumMeld(s.scores[team]) && cardsUsed < s.hands[player].length) {
      groups.forEach(([rank, cards], i) => {
        const meldCards = [...cards];
        if (i === 0) meldCards.push(...extraWilds);
        if (validMeldCards(meldCards, false) === null) {
          s.melds[team].push({ rank, cards: meldCards });
          removeFromHand(s, player, meldCards);
        }
      });
      if (s.melds[team].length) {
        s.opened[team] = true;
        addLog(s, `${NAMES[player]} made the initial meld.`);
      }
    }
  } else {
    for (const [rank, cards] of groups) {
      if (cards.length >= s.hands[player].length && !hasCanasta(team, s.melds) && cards.length < 7) continue;
      if (s.hands[player].length - cards.length === 0 && !hasCanasta(team, s.melds) && cards.length < 7) continue;
      s.melds[team].push({ rank, cards: [...cards] });
      removeFromHand(s, player, cards);
      addLog(s, `${NAMES[player]} melded ${cards.length} ${RANK_LABELS[rank]}s.`);
    }
  }
  void hand;
  s.hands[player] = sortHand(s.hands[player]);
}

function aiDiscardChoice(s: State, player: number): Card | null {
  const hand = s.hands[player];
  if (!hand.length) return null;
  const opponents = teamOf(player) === 0 ? 1 : 0;
  const topCandidates = hand.filter((c) => !isRedThree(c));
  let best: Card | null = null;
  let bestScore = Infinity;
  const counts = new Map<number, number>();
  for (const c of hand) if (!isWild(c)) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  for (const c of topCandidates) {
    if (hand.length > 1 && hand.length - 1 === 0) continue;
    let danger = cardPoints(c);
    if (isWild(c)) danger += 60;
    if ((counts.get(c.rank) ?? 0) >= 2) danger += 25;
    if (findMeld(s, opponents, c.rank)) danger += 30;
    if (findMeld(s, teamOf(player), c.rank)) danger += 40;
    if (isBlackThree(c)) danger -= 20;
    if (hand.length === 1 && !hasCanasta(teamOf(player), s.melds)) danger += 1000;
    danger += Math.random() * 3;
    if (danger < bestScore) {
      bestScore = danger;
      best = c;
    }
  }
  return best ?? topCandidates[0] ?? null;
}

function aiTurn(s: State) {
  const player = s.turn;
  if (s.stage === "draw") {
    if (!aiTryPickup(s, player)) {
      if (!s.stock.length) {
        endRound(s, -1, false);
        return;
      }
      drawFromStock(s, player);
    }
    s.timer = 0.8;
    return;
  }
  if (s.stage === "meld") {
    aiMeld(s, player);
    if (s.hands[player].length === 0 && hasCanasta(teamOf(player), s.melds)) {
      endRound(s, player, s.meldsAtTurnStart === 0);
      return;
    }
    const discard = aiDiscardChoice(s, player);
    if (!discard) {
      if (hasCanasta(teamOf(player), s.melds)) endRound(s, player, false);
      else endRound(s, -1, false);
      return;
    }
    if (s.hands[player].length === 1 && !hasCanasta(teamOf(player), s.melds)) {
      // Cannot go out; discard anyway would be illegal. Keep card and end round if stuck? Discard a card only if cards remain.
      // If only one card and no canasta, player must keep it; rules say cannot discard last card without canasta.
      // To avoid stalling, end the hand as stock exhaustion equivalent if no legal discard.
      const others = s.hands[player].filter((c) => c.id !== discard.id);
      if (!others.length) {
        addLog(s, `${NAMES[player]} cannot discard the last card without a canasta.`);
        endRound(s, -1, false);
        return;
      }
    }
    removeFromHand(s, player, [discard]);
    placeDiscard(s, player, discard);
    if (s.hands[player].length === 0 && hasCanasta(teamOf(player), s.melds)) {
      endRound(s, player, false);
      return;
    }
    endTurn(s);
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function buttons(s: State): Button[] {
  const list: Button[] = [];
  if (s.status !== "playing") return list;
  const y = 620;
  if (s.stage === "roundEnd") {
    list.push({ id: "next", label: "Next Hand", x: 470, y, w: 160, h: 40, primary: true });
    return list;
  }
  if (s.turn !== 0) return list;
  if (s.stage === "draw") {
    list.push({ id: "draw", label: "Draw stock", x: 330, y, w: 130, h: 40, primary: true, enabled: s.stock.length > 0 });
    list.push({ id: "pile", label: "Take discard pile", x: 470, y, w: 180, h: 40 });
    if (s.stock.length === 0) list.push({ id: "end", label: "End hand", x: 660, y, w: 120, h: 40, primary: true });
  }
  if (s.stage === "meld") {
    list.push({ id: "meld", label: s.selectedMeld !== null ? "Add to meld" : "Meld selected", x: 330, y, w: 150, h: 40, primary: true, enabled: s.selected.length > 0 });
    list.push({ id: "discard", label: "Discard selected", x: 490, y, w: 160, h: 40, enabled: s.selected.length === 1 });
    list.push({ id: "clear", label: "Clear selection", x: 660, y, w: 140, h: 40, enabled: s.selected.length > 0 || s.selectedMeld !== null });
  }
  return list;
}

function handPositions(s: State) {
  return fanPositions(s.hands[0].length, 560, 532, CW, 820, CW + 4);
}

function meldLayout(melds: Meld[], x: number, y: number, maxW: number): { meld: Meld; index: number; x: number; y: number; w: number }[] {
  const result: { meld: Meld; index: number; x: number; y: number; w: number }[] = [];
  let cx = x;
  let cy = y;
  melds.forEach((meld, index) => {
    const w = 34 + Math.min(meld.cards.length, 7) * 13 + 10;
    if (cx + w > x + maxW) {
      cx = x;
      cy += 70;
    }
    result.push({ meld, index, x: cx, y: cy, w });
    cx += w + 8;
  });
  return result;
}

const STOCK = { x: 470, y: 270, w: CW, h: CH };
const DISCARD = { x: 556, y: 270, w: CW, h: CH };

function onButton(s: State, b: Button) {
  if (b.enabled === false) {
    if (b.id === "meld") s.message = "Select cards from your hand before melding.";
    else if (b.id === "discard") s.message = "Select exactly one card to discard.";
    else if (b.id === "draw") s.message = "The stock is empty. Take the discard pile if you can, or press End hand.";
    else s.message = "That action is not available now.";
    s.tone = "warn";
    return;
  }
  if (b.id === "next") deal(s);
  else if (b.id === "draw") drawFromStock(s, 0);
  else if (b.id === "end") endRound(s, -1, false);
  else if (b.id === "pile") {
    const err = pilePickupError(s, 0, selectedCards(s));
    if (err) {
      s.message = `${err} Select the matching cards in your hand, then press Take discard pile.`;
      s.tone = "warn";
      return;
    }
    takePile(s, 0, selectedCards(s));
  } else if (b.id === "meld") layPlayerMeld(s);
  else if (b.id === "discard") discardPlayer(s);
  else if (b.id === "clear") {
    s.selected = [];
    s.selectedMeld = null;
  }
}

function handleClick(s: State, x: number, y: number) {
  const b = hitButton(buttons(s), x, y);
  if (b) {
    onButton(s, b);
    return;
  }
  if (s.stage === "roundEnd" || s.stage === "done") return;
  if (s.turn !== 0) {
    s.message = `It is ${NAMES[s.turn]}'s turn. Wait for the other players.`;
    s.tone = "warn";
    return;
  }
  if (inside(STOCK, x, y)) {
    if (s.stage === "draw") drawFromStock(s, 0);
    else {
      s.message = "You have already drawn this turn. Meld or discard.";
      s.tone = "warn";
    }
    return;
  }
  if (inside(DISCARD, x, y)) {
    if (s.stage === "draw") {
      const pileButton = buttons(s).find((btn) => btn.id === "pile");
      if (pileButton) onButton(s, pileButton);
    } else {
      s.message = "Discard by selecting one card and pressing Discard selected.";
      s.tone = "warn";
    }
    return;
  }

  // Own melds selection for adding.
  const own = meldLayout(s.melds[0], 250, 372, 580);
  for (const item of own) {
    if (inside({ x: item.x, y: item.y, w: item.w, h: 64 }, x, y)) {
      s.selectedMeld = s.selectedMeld === item.index ? null : item.index;
      s.message = s.selectedMeld === null ? "Meld selection cleared." : `Selected your ${RANK_LABELS[item.meld.rank]} meld. Select hand cards and press Add to meld.`;
      s.tone = "info";
      return;
    }
  }

  const pos = handPositions(s);
  const i = hitRow(pos, 532, CW, CH, x, y);
  if (i >= 0) {
    const card = s.hands[0][i];
    if (s.selected.includes(card.id)) s.selected = s.selected.filter((id) => id !== card.id);
    else s.selected.push(card.id);
    const chosen = selectedCards(s);
    s.message = `Selected ${chosen.map(cardName).join(", ") || "nothing"}. ${s.stage === "draw" ? "These can be used to take the discard pile." : "Meld them, or discard one."}`;
    s.tone = "turn";
  }
}

function update(s: State, input: FrameInput, dt: number) {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  const click = readClick(input);
  if (click) handleClick(s, click.x, click.y);
  if (input.pressed("n") && s.stage === "roundEnd") deal(s);
  if (input.pressed("m") && s.turn === 0 && s.stage === "meld") layPlayerMeld(s);
  if (s.status !== "playing") return;
  if (s.stage === "roundEnd") return;
  if (s.turn === 0) return;
  s.timer -= dt;
  if (s.timer > 0) return;
  aiTurn(s);
  s.timer = Math.max(s.timer, 0.75);
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function drawMelds(ctx: CanvasRenderingContext2D, s: State, team: 0 | 1, x: number, y: number, maxW: number) {
  const layout = meldLayout(s.melds[team], x, y, maxW);
  if (!layout.length) {
    drawText(ctx, team === 0 ? "Your partnership has no melds yet" : "Opponents have no melds yet", x + 8, y + 24, 12, "rgba(240,232,214,0.45)", "left");
  }
  for (const item of layout) {
    const canasta = item.meld.cards.length >= 7;
    const selected = team === 0 && s.selectedMeld === item.index;
    ctx.save();
    ctx.fillStyle = canasta ? "rgba(217, 179, 95, 0.2)" : "rgba(0,0,0,0.22)";
    ctx.strokeStyle = selected ? "#f6d36b" : canasta ? "rgba(240, 205, 110, 0.9)" : "rgba(255,255,255,0.15)";
    ctx.lineWidth = selected ? 2.5 : 1;
    ctx.beginPath();
    ctx.roundRect(item.x - 3, item.y - 3, item.w + 6, 68, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const shown = item.meld.cards.slice(0, 7);
    shown.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, item.x + i * 13, item.y, 34, 48, { shadow: i === 0 }));
    drawText(ctx, `${item.meld.cards.length}${canasta ? " ★" : ""}`, item.x + item.w - 8, item.y + 54, 11, canasta ? "#ffe39a" : "rgba(240,232,214,0.8)", "right", 800);
  }
  const reds = s.redThrees[team];
  reds.forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, x + maxW - 40 - i * 16, y, 34, 48, { glow: "rgba(255,120,130,0.6)" }));
}

function drawHiddenFan(ctx: CanvasRenderingContext2D, count: number, cx: number, y: number, vertical: boolean) {
  const n = Math.min(count, 14);
  for (let i = 0; i < n; i++) {
    const card: Card = { id: -i, rank: 1, suit: 0, faceUp: false, joker: false, redJoker: false };
    if (vertical) drawCard(ctx, card, cx, y + i * 14, 40, 56, { back: "navy", rotation: Math.PI / 2, shadow: i === 0 });
    else drawCard(ctx, card, cx + i * 18, y, 40, 56, { back: "burgundy", shadow: i === 0 });
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  void time;
  drawFelt(ctx, W, H, THEMES.club, "Canasta");

  drawPanel(ctx, 28, 54, 190, 126);
  drawText(ctx, `Play to ${TARGET}`, 123, 72, 12, "rgba(240,232,214,0.7)", "center", 600, SERIF);
  drawText(ctx, `Us  ${s.scores[0]}`, 123, 104, 20, "#f3d36b", "center", 700, SERIF);
  drawText(ctx, `Them  ${s.scores[1]}`, 123, 136, 20, "#f0c4c4", "center", 700, SERIF);
  drawText(ctx, `Open: ${minimumMeld(s.scores[0])} pts`, 123, 164, 11, "rgba(240,232,214,0.7)");

  drawPanel(ctx, 862, 54, 190, 200);
  drawText(ctx, "Table", 957, 72, 12, "#f0d590", "center", 700, SERIF);
  s.log.slice(0, 7).forEach((line, i) => {
    ctx.save();
    ctx.font = "600 10px ui-sans-serif, system-ui, sans-serif";
    let text = line;
    while (text.length > 4 && ctx.measureText(text).width > 176) text = text.slice(0, -2);
    if (text !== line) text += "…";
    drawText(ctx, text, 870, 94 + i * 22, 10, i === 0 ? "#fff4d6" : "rgba(240,232,214,0.66)", "left", 600);
    ctx.restore();
  });

  // Partner
  const active = (p: number) => s.turn === p && s.stage !== "roundEnd" && s.stage !== "done";
  drawNamePlate(ctx, 540, 58, `Partner${s.dealer === 2 ? " • dealer" : ""}`, `${s.hands[2].length} cards`, active(2));
  if (s.stage === "roundEnd" || s.stage === "done") {
    s.hands[2].slice(0, 16).forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, 390 + i * 20, 76, 36, 50));
  } else drawHiddenFan(ctx, s.hands[2].length, 540 - (Math.min(s.hands[2].length, 14) * 18) / 2, 76, false);

  drawNamePlate(ctx, 110, 205, `West${s.dealer === 1 ? " • dealer" : ""}`, `${s.hands[1].length} cards`, active(1));
  if (s.stage === "roundEnd" || s.stage === "done") s.hands[1].slice(0, 10).forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, 50, 225 + i * 12, 36, 50));
  else drawHiddenFan(ctx, s.hands[1].length, 70, 225, true);

  drawNamePlate(ctx, 970, 280, `East${s.dealer === 3 ? " • dealer" : ""}`, `${s.hands[3].length} cards`, active(3));
  if (!(s.stage === "roundEnd" || s.stage === "done")) drawHiddenFan(ctx, s.hands[3].length, 990, 300, true);
  else s.hands[3].slice(0, 10).forEach((c, i) => drawCard(ctx, { ...c, faceUp: true }, 990, 300 + i * 12, 36, 50));

  // Opponent melds
  drawText(ctx, "Opponents' melds", 250, 150, 12, "#f0c4c4", "left", 700);
  drawMelds(ctx, s, 1, 250, 162, 580);

  // Stock and discard
  if (s.stock.length) drawPile(ctx, s.stock.length, STOCK.x, STOCK.y, CW, CH, "burgundy");
  else drawSlot(ctx, STOCK.x, STOCK.y, CW, CH, "Empty");
  drawText(ctx, `Stock ${s.stock.length}`, STOCK.x + CW / 2, STOCK.y + CH + 12, 11, "rgba(240,232,214,0.75)");
  const top = s.discard[s.discard.length - 1];
  if (s.discard.length > 1) {
    for (let i = 1; i <= Math.min(3, s.discard.length - 1); i++) {
      drawCard(ctx, { ...s.discard[s.discard.length - 1 - i], faceUp: true }, DISCARD.x + i * 3, DISCARD.y - i * 3, CW, CH, { shadow: false });
    }
  }
  if (top) drawCard(ctx, { ...top, faceUp: true }, DISCARD.x, DISCARD.y, CW, CH, { legal: s.turn === 0 && s.stage === "draw" && !pilePickupError(s, 0, selectedCards(s)) });
  else drawSlot(ctx, DISCARD.x, DISCARD.y, CW, CH);
  drawText(ctx, `Pile ${s.discard.length}${s.frozen ? " • frozen" : ""}`, DISCARD.x + CW / 2 + 6, DISCARD.y + CH + 12, 11, s.frozen ? "#ffc2b8" : "rgba(240,232,214,0.75)");

  // Our melds
  drawText(ctx, "Your partnership's melds", 250, 360, 12, "#f3d36b", "left", 700);
  drawMelds(ctx, s, 0, 250, 372, 580);

  if (s.stage === "roundEnd" || s.stage === "done") {
    drawPanel(ctx, 250, 150, 590, 210, "rgba(5,10,10,0.9)", "rgba(217,179,95,0.7)");
    drawText(ctx, "Hand results", 545, 174, 20, "#f3d58a", "center", 700, SERIF);
    s.roundLines.forEach((line, i) => {
      const text = line.length > 92 ? line.slice(0, 90) + "…" : line;
      drawText(ctx, text, 545, 208 + i * 32, 12, "#f3ead6");
    });
  }

  drawNamePlate(ctx, 95, 565, `You${s.dealer === 0 ? " • dealer" : ""}`, `${s.hands[0].length} cards`, active(0));
  const pos = handPositions(s);
  s.hands[0].forEach((card, i) => {
    drawCard(ctx, card, pos[i].x, 532, CW, CH, {
      selected: s.selected.includes(card.id),
      glow: isWild(card) && !s.selected.includes(card.id) ? "rgba(246,211,107,0.45)" : undefined,
    });
  });

  drawMessageBar(ctx, 150, 664, 780, 30, s.message, s.tone);
  for (const b of buttons(s)) drawButton(ctx, b, inside(b, s.pointerX, s.pointerY));

  if (s.status === "ready") drawBanner(ctx, W, H, "Canasta", `Partnership canasta with your partner across the table. Build melds and canastas. First to ${TARGET} wins.`, "ready");
  else if (s.status === "won" || s.status === "over") drawBanner(ctx, W, H, s.status === "won" ? "Your partnership wins!" : "Opponents win", s.summary, s.status === "won" ? "won" : "over");
  else if (s.status === "paused") drawBanner(ctx, W, H, "Paused", "Resume to continue.", "ready");
}

export const canasta: VideoDefinition<State> = {
  slug: "canasta",
  width: W,
  height: H,
  hint: `Draw, meld sets of the same rank with wild cards, and build seven-card canastas with your partner. First partnership to ${TARGET} wins.`,
  startLabel: "Click to deal canasta",
  touchButtons: [],
  mobileButtons: [
    { label: "Meld", key: "m" },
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
      score: Math.max(0, s.scores[0]),
      status: s.status,
      title: "Canasta",
      stats: [
        { label: "Us", value: String(s.scores[0]) },
        { label: "Them", value: String(s.scores[1]) },
        { label: "Target", value: String(TARGET) },
        { label: "Turn", value: NAMES[s.turn] },
      ],
      message: s.message,
      summary: s.summary || `Canasta • your partnership ${s.scores[0]}, opponents ${s.scores[1]}`,
    };
  },
};
