import {
  cardLabel,
  createShoe,
  RANK_ORDER_ACE_LOW,
  type Card,
  type Rank,
  type Suit,
} from "@/lib/game-engine/cards";
import {
  createRng,
  nextSeed,
  randomSeed,
  shuffleArray,
} from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  RummyAction,
  RummyDiscardPickup,
  RummyMeld,
  RummyMeldType,
  RummyPlayerView,
  RummyState,
  RummyView,
} from "./types";

export const MAX_STOCK_RECYCLES = 4;
const MAX_RECENT_PICKUPS = 24;
const MAX_LEGAL_MELDS = 120;

const SUIT_SORT_ORDER: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

export function cardDeadwood(card: Card): number {
  if (card.rank === "A") return 1;
  if (card.rank === "J" || card.rank === "Q" || card.rank === "K") return 10;
  return Number(card.rank);
}

export function handDeadwood(cards: readonly Card[]): number {
  let total = 0;
  for (const card of cards) {
    total += cardDeadwood(card);
  }
  return total;
}

export function isValidMeld(cards: Card[]): RummyMeldType | null {
  if (cards.length < 3) return null;

  const seenIds = new Set<string>();
  for (const card of cards) {
    if (seenIds.has(card.id)) return null;
    seenIds.add(card.id);
  }

  // Check Set: 3-4 distinct suits of the exact same rank
  if (cards.length <= 4) {
    const firstRank = cards[0].rank;
    const sameRank = cards.every((c) => c.rank === firstRank);
    if (sameRank) {
      const suits = new Set(cards.map((c) => c.suit));
      if (suits.size === cards.length) {
        return "set";
      }
      return null;
    }
  }

  // Check Run: 3+ consecutive cards of the same suit (Ace low: A=1..K=13)
  const firstSuit = cards[0].suit;
  if (!cards.every((c) => c.suit === firstSuit)) {
    return null;
  }

  const values = cards
    .map((c) => RANK_ORDER_ACE_LOW[c.rank])
    .sort((a, b) => a - b);

  for (let i = 1; i < values.length; i++) {
    if (values[i] !== values[i - 1] + 1) {
      return null;
    }
  }

  return "run";
}

export function canLayOff(card: Card, meld: RummyMeld): boolean {
  if (meld.cards.some((c) => c.id === card.id)) {
    return false;
  }
  return isValidMeld([...meld.cards, card]) === meld.type;
}

function sortMeldCards(cards: readonly Card[], type: RummyMeldType): Card[] {
  if (type === "run") {
    return [...cards].sort(
      (a, b) => RANK_ORDER_ACE_LOW[a.rank] - RANK_ORDER_ACE_LOW[b.rank]
    );
  }
  return [...cards].sort(
    (a, b) => SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit]
  );
}

function cloneHands(hands: Record<string, Card[]>): Record<string, Card[]> {
  const next: Record<string, Card[]> = {};
  for (const [id, cards] of Object.entries(hands)) {
    next[id] = cards.map((c) => ({ ...c }));
  }
  return next;
}

function cloneMelds(melds: readonly RummyMeld[]): RummyMeld[] {
  return melds.map((m) => ({
    ...m,
    cards: m.cards.map((c) => ({ ...c })),
  }));
}

function clonePickups(
  pickups: readonly RummyDiscardPickup[]
): RummyDiscardPickup[] {
  return pickups.map((p) => ({
    playerId: p.playerId,
    card: { ...p.card },
  }));
}

function getPlayerName(players: readonly SeatConfig[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function formatMeldCards(cards: readonly Card[]): string {
  return cards.map((c) => cardLabel(c)).join(" ");
}

function computeDeadwoodMap(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const player of players) {
    map[player.id] = handDeadwood(hands[player.id] ?? []);
  }
  return map;
}

function finishByGoingOut(
  state: RummyState,
  winnerId: string,
  hands: Record<string, Card[]>,
  events: GameEvent[]
): RummyState {
  const deadwoodByPlayer = computeDeadwoodMap(state.players, hands);
  const scores: Record<string, number> = {};
  let winnerPoints = 0;

  for (const player of state.players) {
    if (player.id !== winnerId) {
      winnerPoints += deadwoodByPlayer[player.id];
      scores[player.id] = 0;
    }
  }
  scores[winnerId] = winnerPoints;

  const winnerName = getPlayerName(state.players, winnerId);
  const ptsWord = winnerPoints === 1 ? "point" : "points";
  const summary = `${winnerName} went out and scored ${winnerPoints} ${ptsWord}!`;

  const result: GameResult = {
    winners: [winnerId],
    isDraw: false,
    scores,
    summary,
    details: {
      reason: "went_out",
      deadwoodByPlayer,
    },
  };

  events.push(
    makeEvent("game_over", {
      actorId: winnerId,
      message: summary,
      payload: { winners: [winnerId], scores, deadwoodByPlayer },
    })
  );

  return {
    ...state,
    hands,
    phase: "finished",
    drawnFromDiscardId: null,
    scores,
    result,
    statusText: summary,
  };
}

function finishByLowestDeadwood(
  state: RummyState,
  reasonLabel: string,
  reasonCode: string,
  events: GameEvent[]
): RummyState {
  const deadwoodByPlayer = computeDeadwoodMap(state.players, state.hands);
  const values = Object.values(deadwoodByPlayer);
  const minDeadwood = values.length > 0 ? Math.min(...values) : 0;

  const winners = state.players
    .filter((p) => deadwoodByPlayer[p.id] === minDeadwood)
    .map((p) => p.id);
  const isDraw = winners.length > 1;

  const scores: Record<string, number> = {};
  for (const player of state.players) {
    scores[player.id] = 0;
  }

  let summary: string;
  if (isDraw) {
    const names = winners
      .map((id) => getPlayerName(state.players, id))
      .join(" & ");
    summary = `${reasonLabel} — tie between ${names} at ${minDeadwood} deadwood.`;
  } else {
    const winnerId = winners[0];
    let points = 0;
    for (const player of state.players) {
      if (player.id !== winnerId) {
        points += Math.max(0, deadwoodByPlayer[player.id] - minDeadwood);
      }
    }
    scores[winnerId] = points;
    const winnerName = getPlayerName(state.players, winnerId);
    summary = `${reasonLabel} — ${winnerName} wins with ${minDeadwood} deadwood (+${points} pts)!`;
  }

  const result: GameResult = {
    winners,
    isDraw,
    scores,
    summary,
    details: {
      reason: reasonCode,
      deadwoodByPlayer,
    },
  };

  events.push(
    makeEvent("game_over", {
      message: summary,
      payload: { winners, isDraw, scores, deadwoodByPlayer, reason: reasonCode },
    })
  );

  return {
    ...state,
    phase: "finished",
    drawnFromDiscardId: null,
    scores,
    result,
    statusText: summary,
    lastActionText: summary,
  };
}

function enumerateLegalMelds(hand: readonly Card[]): string[][] {
  const results: string[][] = [];
  if (hand.length < 3) return results;

  // 1. Sets: group by rank
  const byRank = new Map<Rank, Card[]>();
  for (const card of hand) {
    const list = byRank.get(card.rank) ?? [];
    list.push(card);
    byRank.set(card.rank, list);
  }

  const sortedRanks = [...byRank.keys()].sort(
    (a, b) => RANK_ORDER_ACE_LOW[a] - RANK_ORDER_ACE_LOW[b]
  );

  for (const rank of sortedRanks) {
    const group = byRank.get(rank);
    if (!group || group.length < 3) continue;
    const ordered = [...group].sort(
      (a, b) => SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit]
    );
    // Deduplicate by suit in case of non-standard cards
    const uniqueBySuit: Card[] = [];
    const seenSuits = new Set<Suit>();
    for (const card of ordered) {
      if (!seenSuits.has(card.suit)) {
        seenSuits.add(card.suit);
        uniqueBySuit.push(card);
      }
    }
    if (uniqueBySuit.length < 3) continue;

    // All 3-card subsets
    const n = uniqueBySuit.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        for (let k = j + 1; k < n; k++) {
          results.push([
            uniqueBySuit[i].id,
            uniqueBySuit[j].id,
            uniqueBySuit[k].id,
          ]);
          if (results.length >= MAX_LEGAL_MELDS) return results;
        }
      }
    }

    // 4-card set
    if (n === 4) {
      results.push(uniqueBySuit.map((c) => c.id));
      if (results.length >= MAX_LEGAL_MELDS) return results;
    }
  }

  // 2. Runs: group by suit, find maximal consecutive sequences
  const bySuit = new Map<Suit, Card[]>();
  for (const card of hand) {
    const list = bySuit.get(card.suit) ?? [];
    list.push(card);
    bySuit.set(card.suit, list);
  }

  const sortedSuits = [...bySuit.keys()].sort(
    (a, b) => SUIT_SORT_ORDER[a] - SUIT_SORT_ORDER[b]
  );

  for (const suit of sortedSuits) {
    const group = bySuit.get(suit);
    if (!group || group.length < 3) continue;
    const ordered = [...group].sort(
      (a, b) => RANK_ORDER_ACE_LOW[a.rank] - RANK_ORDER_ACE_LOW[b.rank]
    );

    // Deduplicate identical ranks within suit
    const uniqueByRank: Card[] = [];
    let prevVal = -1;
    for (const card of ordered) {
      const val = RANK_ORDER_ACE_LOW[card.rank];
      if (val !== prevVal) {
        uniqueByRank.push(card);
        prevVal = val;
      }
    }

    let runStart = 0;
    while (runStart < uniqueByRank.length) {
      let runEnd = runStart;
      while (
        runEnd + 1 < uniqueByRank.length &&
        RANK_ORDER_ACE_LOW[uniqueByRank[runEnd + 1].rank] ===
          RANK_ORDER_ACE_LOW[uniqueByRank[runEnd].rank] + 1
      ) {
        runEnd++;
      }

      const sliceLen = runEnd - runStart + 1;
      if (sliceLen >= 3) {
        // Emit sub-runs of length 3..min(5, sliceLen)
        const maxSubLen = Math.min(5, sliceLen);
        for (let len = 3; len <= maxSubLen; len++) {
          for (let offset = runStart; offset + len - 1 <= runEnd; offset++) {
            const ids: string[] = [];
            for (let t = 0; t < len; t++) {
              ids.push(uniqueByRank[offset + t].id);
            }
            results.push(ids);
            if (results.length >= MAX_LEGAL_MELDS) return results;
          }
        }
        // Also emit full maximal run when longer than 5
        if (sliceLen > 5) {
          const fullIds: string[] = [];
          for (let t = runStart; t <= runEnd; t++) {
            fullIds.push(uniqueByRank[t].id);
          }
          results.push(fullIds);
          if (results.length >= MAX_LEGAL_MELDS) return results;
        }
      }

      runStart = runEnd + 1;
    }
  }

  return results;
}

function canDrawFromStock(state: RummyState): boolean {
  return state.stock.length > 0 || state.discardPile.length > 1;
}

export const engine: GameEngine<RummyState, RummyView, RummyAction> = {
  slug: "rummy",

  createInitialState(players, _config, seed) {
    if (players.length < 2 || players.length > 4) {
      throw new Error("Straight Rummy requires between 2 and 4 players.");
    }

    const initialSeed = seed ?? randomSeed();
    const rng = createRng(initialSeed);
    const deck = createShoe(1, rng);
    const handSize = players.length === 2 ? 10 : 7;

    const orderedPlayers = [...players].sort(
      (a, b) => a.seatIndex - b.seatIndex
    );

    const hands: Record<string, Card[]> = {};
    const scores: Record<string, number> = {};
    for (const player of orderedPlayers) {
      hands[player.id] = [];
      scores[player.id] = 0;
    }

    let cursor = deck.length - 1;
    for (let round = 0; round < handSize; round++) {
      for (const player of orderedPlayers) {
        hands[player.id].push(deck[cursor]);
        cursor--;
      }
    }

    const firstDiscard = deck[cursor];
    cursor--;

    const stock = deck.slice(0, cursor + 1);
    const discardPile = firstDiscard ? [firstDiscard] : [];

    const dealerIndex = orderedPlayers.length - 1;
    const currentPlayerIndex = 0;
    const firstName = orderedPlayers[currentPlayerIndex].name;

    const state: RummyState = {
      players: orderedPlayers,
      hands,
      stock,
      discardPile,
      melds: [],
      currentPlayerIndex,
      dealerIndex,
      phase: "draw",
      turnNumber: 1,
      drawnFromDiscardId: null,
      recentDiscardPickups: [],
      stockRecycles: 0,
      dryDraws: 0,
      meldCounter: 0,
      actionCount: 0,
      seed: initialSeed,
      statusText: `${firstName}'s turn — draw from stock or discard.`,
      lastActionText: firstDiscard
        ? `Dealt ${handSize} cards each. ${cardLabel(firstDiscard)} flipped to discard.`
        : `Dealt ${handSize} cards each.`,
      lastMeldId: null,
      scores,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: "Straight Rummy hand started.",
        payload: { playerCount: orderedPlayers.length, handSize },
      }),
      makeEvent("card_deal", {
        message: `Dealt ${handSize} cards to each player.`,
        payload: { handSize },
      }),
    ];

    if (firstDiscard) {
      events.push(
        makeEvent("card_flip", {
          message: `Flipped ${cardLabel(firstDiscard)} to start the discard pile.`,
          payload: { card: firstDiscard },
        })
      );
    }

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished") return [];
    const current = state.players[state.currentPlayerIndex];
    return current ? [current.id] : [];
  },

  getLegalActions(state, playerId) {
    if (state.phase === "finished") return [];
    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) return [];

    const actions: RummyAction[] = [];

    if (state.phase === "draw") {
      if (canDrawFromStock(state) || state.discardPile.length === 0) {
        actions.push({ type: "draw_stock" });
      }
      if (state.discardPile.length > 0) {
        actions.push({ type: "draw_discard" });
      }
      return actions;
    }

    // phase === "play"
    const hand = state.hands[playerId] ?? [];

    const meldIdSets = enumerateLegalMelds(hand);
    for (const cardIds of meldIdSets) {
      actions.push({ type: "meld", cardIds });
    }

    for (const card of hand) {
      for (const meld of state.melds) {
        if (canLayOff(card, meld)) {
          actions.push({ type: "layoff", cardId: card.id, meldId: meld.id });
        }
      }
    }

    for (const card of hand) {
      if (card.id === state.drawnFromDiscardId && hand.length > 1) {
        continue;
      }
      actions.push({ type: "discard", cardId: card.id });
    }

    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "The game has already finished." };
    }

    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (state.phase === "draw") {
      if (action.type === "draw_stock") {
        if (!canDrawFromStock(state) && state.discardPile.length > 0) {
          return {
            valid: false,
            reason:
              "Stock is empty and only one card remains in the discard pile.",
          };
        }
        return { valid: true };
      }

      if (action.type === "draw_discard") {
        if (state.discardPile.length === 0) {
          return { valid: false, reason: "The discard pile is empty." };
        }
        return { valid: true };
      }

      return {
        valid: false,
        reason: "You must draw a card before playing or discarding.",
      };
    }

    // phase === "play"
    const hand = state.hands[playerId] ?? [];

    if (action.type === "meld") {
      if (!Array.isArray(action.cardIds) || action.cardIds.length < 3) {
        return {
          valid: false,
          reason: "A meld requires at least 3 cards.",
        };
      }

      const seen = new Set<string>();
      const selected: Card[] = [];
      for (const id of action.cardIds) {
        if (typeof id !== "string") {
          return { valid: false, reason: "Invalid card identifier in meld." };
        }
        if (seen.has(id)) {
          return { valid: false, reason: "Duplicate card in meld selection." };
        }
        seen.add(id);
        const found = hand.find((c) => c.id === id);
        if (!found) {
          return { valid: false, reason: "Selected card is not in your hand." };
        }
        selected.push(found);
      }

      if (isValidMeld(selected) === null) {
        return {
          valid: false,
          reason:
            "Selected cards do not form a valid set (3–4 same rank) or run (3+ consecutive same suit).",
        };
      }

      return { valid: true };
    }

    if (action.type === "layoff") {
      if (
        typeof action.cardId !== "string" ||
        typeof action.meldId !== "string"
      ) {
        return { valid: false, reason: "Invalid lay-off parameters." };
      }
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) {
        return { valid: false, reason: "Card is not in your hand." };
      }
      const meld = state.melds.find((m) => m.id === action.meldId);
      if (!meld) {
        return { valid: false, reason: "Target meld does not exist." };
      }
      if (!canLayOff(card, meld)) {
        return {
          valid: false,
          reason: `${cardLabel(card)} cannot be laid off onto that meld.`,
        };
      }
      return { valid: true };
    }

    if (action.type === "discard") {
      if (typeof action.cardId !== "string") {
        return { valid: false, reason: "Invalid card identifier for discard." };
      }
      const exists = hand.some((c) => c.id === action.cardId);
      if (!exists) {
        return { valid: false, reason: "Card is not in your hand." };
      }
      if (action.cardId === state.drawnFromDiscardId && hand.length > 1) {
        return {
          valid: false,
          reason:
            "You cannot immediately discard the card just drawn from the discard pile.",
        };
      }
      return { valid: true };
    }

    return {
      valid: false,
      reason: "Invalid action during the play phase.",
    };
  },

  applyAction(state, playerId, action) {
    const validation = engine.validateAction(state, playerId, action);
    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    const events: GameEvent[] = [];
    const playerName = getPlayerName(state.players, playerId);
    const nextActionCount = state.actionCount + 1;

    if (action.type === "draw_stock") {
      let stock = [...state.stock];
      let discardPile = [...state.discardPile];
      let stockRecycles = state.stockRecycles;

      if (stock.length === 0) {
        if (discardPile.length > 1) {
          stockRecycles += 1;
          if (stockRecycles >= MAX_STOCK_RECYCLES) {
            const staleState: RummyState = {
              ...state,
              stockRecycles,
              actionCount: nextActionCount,
            };
            return {
              state: finishByLowestDeadwood(
                staleState,
                `Stock recycled ${MAX_STOCK_RECYCLES} times without a meld`,
                "recycle_limit",
                events
              ),
              events,
            };
          }

          const topCard = discardPile[discardPile.length - 1];
          const toShuffle = discardPile.slice(0, -1);
          const rng = createRng(
            nextSeed(state.seed, `recycle:${nextActionCount}:${stockRecycles}`)
          );
          stock = shuffleArray(toShuffle, rng);
          discardPile = [topCard];

          events.push(
            makeEvent("shuffle", {
              actorId: playerId,
              message: `Discard pile reshuffled into the stock (${stock.length} cards).`,
              payload: { stockCount: stock.length, stockRecycles },
            })
          );
        } else {
          // Both stock and discard are empty (or cannot be recycled)
          const emptyState: RummyState = {
            ...state,
            actionCount: nextActionCount,
          };
          return {
            state: finishByLowestDeadwood(
              emptyState,
              "No cards remaining to draw",
              "deck_exhausted",
              events
            ),
            events,
          };
        }
      }

      const drawn = stock.pop();
      if (!drawn) {
        const emptyState: RummyState = {
          ...state,
          stock,
          discardPile,
          stockRecycles,
          actionCount: nextActionCount,
        };
        return {
          state: finishByLowestDeadwood(
            emptyState,
            "No cards remaining to draw",
            "deck_exhausted",
            events
          ),
          events,
        };
      }

      const hands = cloneHands(state.hands);
      hands[playerId] = [...hands[playerId], drawn];

      const actionText = `${playerName} drew from the stock.`;
      events.push(
        makeEvent("card_draw", {
          actorId: playerId,
          message: actionText,
          payload: { source: "stock" },
        })
      );

      const nextState: RummyState = {
        ...state,
        hands,
        stock,
        discardPile,
        phase: "play",
        drawnFromDiscardId: null,
        stockRecycles,
        dryDraws: 0,
        actionCount: nextActionCount,
        statusText: `${playerName}'s turn — meld, lay off, or discard.`,
        lastActionText: actionText,
        lastMeldId: null,
      };

      return { state: nextState, events };
    }

    if (action.type === "draw_discard") {
      const discardPile = [...state.discardPile];
      const drawn = discardPile.pop();
      if (!drawn) {
        throw new Error("The discard pile is empty.");
      }

      const hands = cloneHands(state.hands);
      hands[playerId] = [...hands[playerId], drawn];

      const recentDiscardPickups = [
        ...clonePickups(state.recentDiscardPickups),
        { playerId, card: { ...drawn } },
      ].slice(-MAX_RECENT_PICKUPS);

      const wasDry = state.stock.length === 0 && discardPile.length === 0;
      const dryDraws = wasDry ? state.dryDraws + 1 : 0;

      const actionText = `${playerName} took ${cardLabel(drawn)} from the discard pile.`;
      events.push(
        makeEvent("card_draw", {
          actorId: playerId,
          message: actionText,
          payload: { source: "discard", card: drawn },
        })
      );

      const nextState: RummyState = {
        ...state,
        hands,
        discardPile,
        phase: "play",
        drawnFromDiscardId: drawn.id,
        recentDiscardPickups,
        dryDraws,
        actionCount: nextActionCount,
        statusText: `${playerName}'s turn — meld, lay off, or discard.`,
        lastActionText: actionText,
        lastMeldId: null,
      };

      return { state: nextState, events };
    }

    if (action.type === "meld") {
      const hands = cloneHands(state.hands);
      const idSet = new Set(action.cardIds);
      const meldCards: Card[] = [];
      const remaining: Card[] = [];

      for (const card of hands[playerId]) {
        if (idSet.has(card.id)) {
          meldCards.push(card);
        } else {
          remaining.push(card);
        }
      }

      const meldType = isValidMeld(meldCards);
      if (!meldType) {
        throw new Error("Invalid meld.");
      }

      const sortedCards = sortMeldCards(meldCards, meldType);
      const nextMeldCounter = state.meldCounter + 1;
      const newMeld: RummyMeld = {
        id: `meld_${nextMeldCounter}`,
        type: meldType,
        cards: sortedCards,
        ownerId: playerId,
      };

      hands[playerId] = remaining;
      const melds = [...cloneMelds(state.melds), newMeld];
      const typeLabel = meldType === "set" ? "set" : "run";
      const actionText = `${playerName} melded a ${typeLabel}: ${formatMeldCards(sortedCards)}.`;

      events.push(
        makeEvent("book_made", {
          actorId: playerId,
          message: actionText,
          payload: { meld: newMeld },
        })
      );

      const baseNext: RummyState = {
        ...state,
        hands,
        melds,
        meldCounter: nextMeldCounter,
        stockRecycles: 0,
        dryDraws: 0,
        actionCount: nextActionCount,
        statusText: `${playerName}'s turn — meld, lay off, or discard.`,
        lastActionText: actionText,
        lastMeldId: newMeld.id,
      };

      if (remaining.length === 0) {
        return {
          state: finishByGoingOut(baseNext, playerId, hands, events),
          events,
        };
      }

      return { state: baseNext, events };
    }

    if (action.type === "layoff") {
      const hands = cloneHands(state.hands);
      const cardIndex = hands[playerId].findIndex(
        (c) => c.id === action.cardId
      );
      if (cardIndex === -1) {
        throw new Error("Card is not in your hand.");
      }
      const [card] = hands[playerId].splice(cardIndex, 1);

      const melds = cloneMelds(state.melds);
      const targetIndex = melds.findIndex((m) => m.id === action.meldId);
      if (targetIndex === -1) {
        throw new Error("Target meld does not exist.");
      }
      const target = melds[targetIndex];
      target.cards = sortMeldCards([...target.cards, card], target.type);

      const typeLabel = target.type === "set" ? "set" : "run";
      const actionText = `${playerName} laid off ${cardLabel(card)} onto a ${typeLabel}.`;

      events.push(
        makeEvent("card_play", {
          actorId: playerId,
          message: actionText,
          payload: { card, meldId: target.id, kind: "layoff" },
        })
      );

      const baseNext: RummyState = {
        ...state,
        hands,
        melds,
        stockRecycles: 0,
        dryDraws: 0,
        actionCount: nextActionCount,
        statusText: `${playerName}'s turn — meld, lay off, or discard.`,
        lastActionText: actionText,
        lastMeldId: target.id,
      };

      if (hands[playerId].length === 0) {
        return {
          state: finishByGoingOut(baseNext, playerId, hands, events),
          events,
        };
      }

      return { state: baseNext, events };
    }

    // action.type === "discard"
    const hands = cloneHands(state.hands);
    const cardIndex = hands[playerId].findIndex((c) => c.id === action.cardId);
    if (cardIndex === -1) {
      throw new Error("Card is not in your hand.");
    }
    const [discarded] = hands[playerId].splice(cardIndex, 1);
    const discardPile = [...state.discardPile, discarded];

    const actionText = `${playerName} discarded ${cardLabel(discarded)}.`;
    events.push(
      makeEvent("card_play", {
        actorId: playerId,
        message: actionText,
        payload: { card: discarded, kind: "discard" },
      })
    );

    if (hands[playerId].length === 0) {
      const preFinish: RummyState = {
        ...state,
        hands,
        discardPile,
        drawnFromDiscardId: null,
        actionCount: nextActionCount,
        lastActionText: actionText,
        lastMeldId: null,
      };
      return {
        state: finishByGoingOut(preFinish, playerId, hands, events),
        events,
      };
    }

    // Prevent infinite trading when only 1 card remains outside player hands/melds
    const maxDryDraws = state.players.length * MAX_STOCK_RECYCLES;
    if (
      state.stock.length === 0 &&
      discardPile.length <= 1 &&
      state.dryDraws >= maxDryDraws
    ) {
      const staleState: RummyState = {
        ...state,
        hands,
        discardPile,
        drawnFromDiscardId: null,
        actionCount: nextActionCount,
        lastMeldId: null,
      };
      return {
        state: finishByLowestDeadwood(
          staleState,
          "No cards left in stock and no melds played",
          "deck_exhausted",
          events
        ),
        events,
      };
    }

    const nextPlayerIndex =
      (state.currentPlayerIndex + 1) % state.players.length;
    const nextPlayer = state.players[nextPlayerIndex];

    events.push(
      makeEvent("turn_change", {
        actorId: nextPlayer.id,
        message: `${nextPlayer.name}'s turn.`,
      })
    );

    const nextState: RummyState = {
      ...state,
      hands,
      discardPile,
      currentPlayerIndex: nextPlayerIndex,
      phase: "draw",
      turnNumber: state.turnNumber + 1,
      drawnFromDiscardId: null,
      actionCount: nextActionCount,
      statusText: `${nextPlayer.name}'s turn — draw from stock or discard.`,
      lastActionText: actionText,
      lastMeldId: null,
    };

    return { state: nextState, events };
  },

  sanitizeState(state, viewerId): RummyView {
    const isFinished = state.phase === "finished";
    const handCounts: Record<string, number> = {};
    const players: RummyPlayerView[] = state.players.map((player) => {
      const hand = state.hands[player.id] ?? [];
      handCounts[player.id] = hand.length;
      const showDeadwood = isFinished || player.id === viewerId;
      return {
        ...player,
        handCount: hand.length,
        deadwood: showDeadwood ? handDeadwood(hand) : null,
      };
    });

    const myHand =
      viewerId && state.hands[viewerId]
        ? state.hands[viewerId].map((c) => ({ ...c }))
        : [];
    const discardTop =
      state.discardPile.length > 0
        ? { ...state.discardPile[state.discardPile.length - 1] }
        : null;
    const currentPlayer =
      state.phase === "finished"
        ? null
        : (state.players[state.currentPlayerIndex] ?? null);
    const dealer = state.players[state.dealerIndex] ?? null;

    return {
      slug: "rummy",
      players,
      currentPlayerIds: currentPlayer ? [currentPlayer.id] : [],
      currentPlayerId: currentPlayer ? currentPlayer.id : null,
      dealerId: dealer ? dealer.id : null,
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores: { ...state.scores },
      viewerId,
      myHand,
      myDeadwood: handDeadwood(myHand),
      handCounts,
      stockCount: state.stock.length,
      discardTop,
      discardCount: state.discardPile.length,
      melds: cloneMelds(state.melds),
      drawnFromDiscardId: state.drawnFromDiscardId,
      recentDiscardPickups: clonePickups(state.recentDiscardPickups),
      stockRecycles: state.stockRecycles,
      lastActionText: state.lastActionText,
      lastMeldId: state.lastMeldId,
      revealedHands: isFinished ? cloneHands(state.hands) : null,
      actionCount: state.actionCount,
    };
  },

  getResult(state): GameResult | null {
    return state.result;
  },
};
