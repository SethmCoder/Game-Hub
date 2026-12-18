import {
  cardLabel,
  createShoe,
  sortCards,
  SUIT_NAMES,
  SUITS,
  type Card,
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
  CrazyEightsAction,
  CrazyEightsPlayerView,
  CrazyEightsState,
  CrazyEightsView,
} from "./types";

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 4;

export function isValidSuit(value: unknown): value is Suit {
  return (
    typeof value === "string" && (SUITS as readonly string[]).includes(value)
  );
}

export function cardPoints(card: Card): number {
  switch (card.rank) {
    case "8":
      return 50;
    case "J":
    case "Q":
    case "K":
      return 10;
    case "A":
      return 1;
    default:
      return Number(card.rank);
  }
}

export function handPoints(cards: readonly Card[]): number {
  let total = 0;
  for (const card of cards) {
    total += cardPoints(card);
  }
  return total;
}

export function isCardPlayable(
  card: Card,
  activeSuit: Suit,
  topDiscard: Card | null
): boolean {
  if (card.rank === "8") return true;
  if (card.suit === activeSuit) return true;
  if (topDiscard !== null && card.rank === topDiscard.rank) return true;
  return false;
}

function getTopDiscard(discard: readonly Card[]): Card | null {
  return discard.length > 0 ? discard[discard.length - 1] : null;
}

function getPlayerName(players: readonly SeatConfig[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function cloneHands(hands: Record<string, Card[]>): Record<string, Card[]> {
  const next: Record<string, Card[]> = {};
  for (const [id, cards] of Object.entries(hands)) {
    next[id] = [...cards];
  }
  return next;
}

function cloneFailedSuits(
  failedSuits: Record<string, Suit[]>
): Record<string, Suit[]> {
  const next: Record<string, Suit[]> = {};
  for (const [id, suits] of Object.entries(failedSuits)) {
    next[id] = [...suits];
  }
  return next;
}

function formatNameList(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function buildTurnStatus(
  playerName: string,
  activeSuit: Suit,
  topDiscard: Card | null,
  wildSuitActive: boolean
): string {
  const suitName = SUIT_NAMES[activeSuit];
  if (wildSuitActive || topDiscard === null || topDiscard.rank === "8") {
    return `${playerName}'s turn — match ${suitName}.`;
  }
  return `${playerName}'s turn — match ${suitName} or ${topDiscard.rank}.`;
}

function buildWinResult(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  winnerId: string,
  turnNumber: number
): { result: GameResult; scores: Record<string, number> } {
  const remainingPoints: Record<string, number> = {};
  let awarded = 0;

  for (const player of players) {
    const pts = handPoints(hands[player.id] ?? []);
    remainingPoints[player.id] = pts;
    if (player.id !== winnerId) {
      awarded += pts;
    }
  }

  const scores: Record<string, number> = {};
  for (const player of players) {
    scores[player.id] = player.id === winnerId ? awarded : 0;
  }

  const winnerName = getPlayerName(players, winnerId);
  const ptWord = awarded === 1 ? "pt" : "pts";

  return {
    scores,
    result: {
      winners: [winnerId],
      isDraw: false,
      scores,
      summary: `${winnerName} emptied their hand and wins with ${awarded} ${ptWord}!`,
      details: {
        reason: "empty_hand",
        handPoints: remainingPoints,
        totalTurns: turnNumber,
      },
    },
  };
}

function buildStalemateResult(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  turnNumber: number
): { result: GameResult; scores: Record<string, number> } {
  const remainingPoints: Record<string, number> = {};
  let minPoints = Infinity;

  for (const player of players) {
    const pts = handPoints(hands[player.id] ?? []);
    remainingPoints[player.id] = pts;
    if (pts < minPoints) {
      minPoints = pts;
    }
  }

  const winners = players
    .filter((p) => remainingPoints[p.id] === minPoints)
    .map((p) => p.id);
  const isDraw = winners.length > 1;

  // Award each winner the net point margin above their hand from other players
  // so higher score corresponds to winning (matching VictoryOverlay sorting).
  let marginTotal = 0;
  for (const player of players) {
    marginTotal += Math.max(0, remainingPoints[player.id] - minPoints);
  }

  const scores: Record<string, number> = {};
  for (const player of players) {
    scores[player.id] = winners.includes(player.id) ? marginTotal : 0;
  }

  const minWord = minPoints === 1 ? "pt" : "pts";
  const summary = isDraw
    ? `Stalemate draw! ${formatNameList(
        winners.map((id) => getPlayerName(players, id))
      )} tied with ${minPoints} ${minWord} remaining.`
    : `Stalemate! ${getPlayerName(
        players,
        winners[0] ?? ""
      )} wins with the lowest hand (${minPoints} ${minWord}), scoring ${marginTotal} ${
        marginTotal === 1 ? "pt" : "pts"
      }.`;

  return {
    scores,
    result: {
      winners,
      isDraw,
      scores,
      summary,
      details: {
        reason: "stalemate",
        handPoints: remainingPoints,
        lowestHandPoints: minPoints,
        totalTurns: turnNumber,
      },
    },
  };
}

function canDrawFromDeck(state: CrazyEightsState): boolean {
  return state.stock.length > 0 || state.discard.length > 1;
}

export const engine: GameEngine<
  CrazyEightsState,
  CrazyEightsView,
  CrazyEightsAction
> = {
  slug: "crazy-eights",

  createInitialState(players, _config, seed) {
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
      throw new Error(
        `Crazy Eights requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} players (received ${players.length}).`
      );
    }

    const resolvedSeed = seed ?? randomSeed();
    const rng = createRng(nextSeed(resolvedSeed, "init"));
    const seats = players.map((p) => ({ ...p }));
    const stock = createShoe(1, rng);

    const dealCount = seats.length === 2 ? 7 : 5;
    const hands: Record<string, Card[]> = {};
    const failedSuits: Record<string, Suit[]> = {};
    const scores: Record<string, number> = {};

    for (const seat of seats) {
      hands[seat.id] = [];
      failedSuits[seat.id] = [];
      scores[seat.id] = 0;
    }

    for (let round = 0; round < dealCount; round++) {
      for (const seat of seats) {
        const dealt = stock.shift();
        if (!dealt) {
          throw new Error("Unexpected empty deck while dealing Crazy Eights.");
        }
        hands[seat.id].push(dealt);
      }
    }

    // Flip 1 starter card; if it's an 8, re-bury it deterministically and flip another.
    let starter = stock.shift();
    if (!starter) {
      throw new Error("Unexpected empty deck when flipping starter card.");
    }
    let buriedEights = 0;
    while (starter.rank === "8" && stock.length > 0 && buriedEights < 52) {
      const insertAt = 1 + Math.floor(rng() * stock.length);
      stock.splice(insertAt, 0, starter);
      starter = stock.shift()!;
      buriedEights++;
    }

    const activeSuit = starter.suit;
    const wildSuitActive = starter.rank === "8";
    const statusText = buildTurnStatus(
      seats[0].name,
      activeSuit,
      starter,
      wildSuitActive
    );

    const state: CrazyEightsState = {
      players: seats,
      hands,
      stock,
      discard: [starter],
      activeSuit,
      wildSuitActive,
      currentPlayerIndex: 0,
      drawsThisTurn: 0,
      failedSuits,
      consecutivePasses: 0,
      scores,
      turnNumber: 1,
      actionCount: 0,
      reshuffleCount: 0,
      phase: "playing",
      statusText,
      lastAction: null,
      result: null,
      seed: resolvedSeed,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: "Crazy Eights started.",
        payload: { playerCount: seats.length, cardsPerPlayer: dealCount },
      }),
      makeEvent("card_deal", {
        message: `Dealt ${dealCount} cards to each player.`,
        payload: { cardsPerPlayer: dealCount },
      }),
      makeEvent("card_flip", {
        message: `Starter card is ${cardLabel(starter)}.`,
        payload: {
          card: starter,
          activeSuit,
          buriedEights,
        },
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase !== "playing") return [];
    const active = state.players[state.currentPlayerIndex];
    return active ? [active.id] : [];
  },

  getLegalActions(state, playerId) {
    if (state.phase !== "playing") return [];
    const active = state.players[state.currentPlayerIndex];
    if (!active || active.id !== playerId) return [];

    const hand = state.hands[playerId] ?? [];
    const topDiscard = getTopDiscard(state.discard);
    const actions: CrazyEightsAction[] = [];

    for (const card of hand) {
      if (!isCardPlayable(card, state.activeSuit, topDiscard)) continue;
      if (card.rank === "8") {
        for (const suit of SUITS) {
          actions.push({ type: "play", cardId: card.id, chosenSuit: suit });
        }
      } else {
        actions.push({ type: "play", cardId: card.id });
      }
    }

    const hasPlayable = actions.length > 0;
    const deckHasCards = canDrawFromDeck(state);

    // Classic single-draw rule: a player may draw once per turn while cards remain
    // (if the drawn card is playable they keep their turn to play, without drawing again).
    if (state.drawsThisTurn === 0 && deckHasCards) {
      actions.push({ type: "draw" });
    }

    // Expose pass only when stock + reshuffle is completely empty and no card is playable.
    if (!deckHasCards && !hasPlayable) {
      actions.push({ type: "pass" });
    }

    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase !== "playing") {
      return { valid: false, reason: "The game has already ended." };
    }
    const active = state.players[state.currentPlayerIndex];
    if (!active || active.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }
    if (!action || typeof action !== "object") {
      return { valid: false, reason: "Invalid action." };
    }

    if (action.type === "play") {
      if (typeof action.cardId !== "string" || action.cardId.length === 0) {
        return { valid: false, reason: "A valid cardId is required." };
      }
      const hand = state.hands[playerId] ?? [];
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) {
        return { valid: false, reason: "That card is not in your hand." };
      }
      const topDiscard = getTopDiscard(state.discard);
      if (!isCardPlayable(card, state.activeSuit, topDiscard)) {
        return {
          valid: false,
          reason: `Card must match ${SUIT_NAMES[state.activeSuit]}${
            topDiscard && !state.wildSuitActive ? ` or ${topDiscard.rank}` : ""
          }, or be an 8.`,
        };
      }
      if (card.rank === "8") {
        if (!isValidSuit(action.chosenSuit)) {
          return {
            valid: false,
            reason: "Playing an 8 requires choosing a valid suit.",
          };
        }
      } else if (action.chosenSuit !== undefined) {
        return {
          valid: false,
          reason: "Only an 8 may declare a chosen suit.",
        };
      }
      return { valid: true };
    }

    if (action.type === "draw") {
      if (state.drawsThisTurn > 0) {
        return {
          valid: false,
          reason: "You already drew a playable card this turn.",
        };
      }
      if (!canDrawFromDeck(state)) {
        return {
          valid: false,
          reason: "No cards remain in the stock or discard pile to draw.",
        };
      }
      return { valid: true };
    }

    if (action.type === "pass") {
      if (canDrawFromDeck(state)) {
        return {
          valid: false,
          reason: "You may only pass when no cards remain to draw.",
        };
      }
      const hand = state.hands[playerId] ?? [];
      const topDiscard = getTopDiscard(state.discard);
      const hasPlayable = hand.some((c) =>
        isCardPlayable(c, state.activeSuit, topDiscard)
      );
      if (hasPlayable) {
        return {
          valid: false,
          reason: "You may only pass when you have no playable card.",
        };
      }
      return { valid: true };
    }

    return { valid: false, reason: "Unknown action type." };
  },

  applyAction(state, playerId, action) {
    const check = engine.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(`Illegal Crazy Eights action: ${check.reason}`);
    }

    const playerName = getPlayerName(state.players, playerId);
    const nextActionCount = state.actionCount + 1;
    // Increment turnNumber on every action so automated turn runners detect
    // follow-up actions when the same player retains their turn after drawing.
    const nextTurnNumber = state.turnNumber + 1;
    const nextPlayerIndex =
      (state.currentPlayerIndex + 1) % state.players.length;
    const nextPlayerName = state.players[nextPlayerIndex]?.name ?? "Player";

    const hands = cloneHands(state.hands);
    const failedSuits = cloneFailedSuits(state.failedSuits);
    let stock = [...state.stock];
    let discard = [...state.discard];
    let reshuffleCount = state.reshuffleCount;
    const events: GameEvent[] = [];

    if (action.type === "play") {
      const playerHand = hands[playerId] ?? [];
      const cardIndex = playerHand.findIndex((c) => c.id === action.cardId);
      const played = playerHand[cardIndex]!;
      hands[playerId] = [
        ...playerHand.slice(0, cardIndex),
        ...playerHand.slice(cardIndex + 1),
      ];
      discard.push(played);

      const isWild = played.rank === "8";
      const nextActiveSuit =
        isWild && action.chosenSuit ? action.chosenSuit : played.suit;
      const wildSuitActive = isWild;

      // Playing a card clears the player's public failed-suit history.
      failedSuits[playerId] = [];

      const playMessage = isWild
        ? `${playerName} played ${cardLabel(played)} and chose ${SUIT_NAMES[nextActiveSuit]}.`
        : `${playerName} played ${cardLabel(played)}.`;

      events.push(
        makeEvent("card_play", {
          actorId: playerId,
          message: playMessage,
          payload: {
            card: played,
            chosenSuit: isWild ? nextActiveSuit : undefined,
            activeSuit: nextActiveSuit,
            remainingCount: hands[playerId].length,
          },
        })
      );

      // Check for empty-hand victory.
      if (hands[playerId].length === 0) {
        const { result, scores } = buildWinResult(
          state.players,
          hands,
          playerId,
          nextTurnNumber
        );
        events.push(
          makeEvent("game_over", {
            actorId: playerId,
            message: result.summary,
            payload: { result },
          })
        );

        return {
          state: {
            ...state,
            hands,
            stock,
            discard,
            activeSuit: nextActiveSuit,
            wildSuitActive,
            drawsThisTurn: 0,
            failedSuits,
            consecutivePasses: 0,
            scores,
            turnNumber: nextTurnNumber,
            actionCount: nextActionCount,
            reshuffleCount,
            phase: "finished",
            statusText: result.summary,
            lastAction: {
              id: nextActionCount,
              playerId,
              type: "play",
              card: played,
              chosenSuit: isWild ? nextActiveSuit : undefined,
              turn: nextTurnNumber,
            },
            result,
          },
          events,
        };
      }

      const statusText = buildTurnStatus(
        nextPlayerName,
        nextActiveSuit,
        played,
        wildSuitActive
      );

      return {
        state: {
          ...state,
          hands,
          stock,
          discard,
          activeSuit: nextActiveSuit,
          wildSuitActive,
          currentPlayerIndex: nextPlayerIndex,
          drawsThisTurn: 0,
          failedSuits,
          consecutivePasses: 0,
          turnNumber: nextTurnNumber,
          actionCount: nextActionCount,
          reshuffleCount,
          statusText,
          lastAction: {
            id: nextActionCount,
            playerId,
            type: "play",
            card: played,
            chosenSuit: isWild ? nextActiveSuit : undefined,
            turn: nextTurnNumber,
          },
        },
        events,
      };
    }

    if (action.type === "draw") {
      let reshuffled = false;
      if (stock.length === 0 && discard.length > 1) {
        const top = discard[discard.length - 1]!;
        const toRecycle = discard.slice(0, -1);
        reshuffleCount += 1;
        const rng = createRng(
          nextSeed(state.seed, `reshuffle:${reshuffleCount}:${nextActionCount}`)
        );
        stock = shuffleArray(toRecycle, rng);
        discard = [top];
        reshuffled = true;

        events.push(
          makeEvent("shuffle", {
            message: "Discard pile reshuffled into the stock.",
            payload: { stockCount: stock.length, reshuffleCount },
          })
        );
      }

      const drawn = stock.shift();
      if (!drawn) {
        throw new Error("Unexpected empty stock after reshuffle.");
      }

      hands[playerId] = [...(hands[playerId] ?? []), drawn];

      // Record the active suit in public memory when a player draws on it.
      const prevFailed = failedSuits[playerId] ?? [];
      if (!prevFailed.includes(state.activeSuit)) {
        failedSuits[playerId] = [...prevFailed, state.activeSuit];
      }

      const topDiscard = getTopDiscard(discard);
      const drawnPlayable = isCardPlayable(drawn, state.activeSuit, topDiscard);

      // Keep drawn card private: never include its rank/suit in public events.
      events.push(
        makeEvent("card_draw", {
          actorId: playerId,
          message: drawnPlayable
            ? `${playerName} drew a playable card.`
            : `${playerName} drew a card.`,
          payload: {
            count: 1,
            stockCount: stock.length,
            reshuffled,
            keptTurn: drawnPlayable,
            handCount: hands[playerId].length,
          },
        })
      );

      const statusText = drawnPlayable
        ? `${playerName} drew a card and may play.`
        : buildTurnStatus(
            nextPlayerName,
            state.activeSuit,
            topDiscard,
            state.wildSuitActive
          );

      return {
        state: {
          ...state,
          hands,
          stock,
          discard,
          currentPlayerIndex: drawnPlayable
            ? state.currentPlayerIndex
            : nextPlayerIndex,
          drawsThisTurn: drawnPlayable ? state.drawsThisTurn + 1 : 0,
          failedSuits,
          consecutivePasses: 0,
          turnNumber: nextTurnNumber,
          actionCount: nextActionCount,
          reshuffleCount,
          statusText,
          lastAction: {
            id: nextActionCount,
            playerId,
            type: "draw",
            reshuffled,
            keptTurn: drawnPlayable,
            turn: nextTurnNumber,
          },
        },
        events,
      };
    }

    // action.type === "pass"
    const prevFailed = failedSuits[playerId] ?? [];
    if (!prevFailed.includes(state.activeSuit)) {
      failedSuits[playerId] = [...prevFailed, state.activeSuit];
    }
    const nextConsecutivePasses = state.consecutivePasses + 1;

    events.push(
      makeEvent("info", {
        actorId: playerId,
        message: `${playerName} passed (no playable card).`,
        payload: { consecutivePasses: nextConsecutivePasses },
      })
    );

    if (nextConsecutivePasses >= state.players.length) {
      const { result, scores } = buildStalemateResult(
        state.players,
        hands,
        nextTurnNumber
      );
      events.push(
        makeEvent("game_over", {
          message: result.summary,
          payload: { result },
        })
      );

      return {
        state: {
          ...state,
          hands,
          stock,
          discard,
          drawsThisTurn: 0,
          failedSuits,
          consecutivePasses: nextConsecutivePasses,
          scores,
          turnNumber: nextTurnNumber,
          actionCount: nextActionCount,
          reshuffleCount,
          phase: "finished",
          statusText: result.summary,
          lastAction: {
            id: nextActionCount,
            playerId,
            type: "pass",
            turn: nextTurnNumber,
          },
          result,
        },
        events,
      };
    }

    const topDiscard = getTopDiscard(discard);
    const statusText = buildTurnStatus(
      nextPlayerName,
      state.activeSuit,
      topDiscard,
      state.wildSuitActive
    );

    return {
      state: {
        ...state,
        hands,
        stock,
        discard,
        currentPlayerIndex: nextPlayerIndex,
        drawsThisTurn: 0,
        failedSuits,
        consecutivePasses: nextConsecutivePasses,
        turnNumber: nextTurnNumber,
        actionCount: nextActionCount,
        reshuffleCount,
        statusText,
        lastAction: {
          id: nextActionCount,
          playerId,
          type: "pass",
          turn: nextTurnNumber,
        },
      },
      events,
    };
  },

  sanitizeState(state, viewerId): CrazyEightsView {
    const handCounts: Record<string, number> = {};
    for (const player of state.players) {
      handCounts[player.id] = (state.hands[player.id] ?? []).length;
    }

    const players: CrazyEightsPlayerView[] = state.players.map((player) => ({
      ...player,
      handCount: handCounts[player.id],
      hand: null,
      failedSuits: [...(state.failedSuits[player.id] ?? [])],
      score: state.scores[player.id] ?? 0,
    }));

    const viewerCards =
      viewerId !== null && state.hands[viewerId] ? state.hands[viewerId] : [];
    const myHand = sortCards(viewerCards, "suit", false);

    const topDiscard = getTopDiscard(state.discard);
    const previousDiscard =
      state.discard.length > 1
        ? { ...state.discard[state.discard.length - 2]! }
        : null;

    const currentPlayerId =
      state.phase === "playing"
        ? (state.players[state.currentPlayerIndex]?.id ?? null)
        : null;

    let revealedHandPoints: Record<string, number> | null = null;
    if (state.phase === "finished") {
      revealedHandPoints = {};
      for (const player of state.players) {
        revealedHandPoints[player.id] = handPoints(state.hands[player.id] ?? []);
      }
    }

    return {
      slug: "crazy-eights",
      players,
      currentPlayerIds: currentPlayerId ? [currentPlayerId] : [],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores: { ...state.scores },
      viewerId,
      myHand,
      handCounts,
      stockCount: state.stock.length,
      discardCount: state.discard.length,
      topDiscard: topDiscard ? { ...topDiscard } : null,
      previousDiscard,
      activeSuit: state.activeSuit,
      wildSuitActive: state.wildSuitActive,
      currentPlayerId,
      drawsThisTurn: state.drawsThisTurn,
      failedSuits: cloneFailedSuits(state.failedSuits),
      canReshuffle: state.discard.length > 1,
      actionCount: state.actionCount,
      lastAction: state.lastAction ? { ...state.lastAction } : null,
      revealedHandPoints,
    };
  },

  sanitizeEvent(event) {
    // Public events never embed private cards; clone defensively.
    if (event.type === "card_draw" && event.payload && "card" in event.payload) {
      const rest = { ...event.payload };
      delete rest.card;
      return { ...event, payload: rest };
    }
    return event;
  },

  getResult(state) {
    return state.result;
  },
};
