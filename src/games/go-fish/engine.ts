import {
  createShoe,
  RANK_ORDER_ACE_LOW,
  rankDisplay,
  rankPlural,
  RANKS,
  sortCards,
  type Card,
  type Rank,
} from "@/lib/game-engine/cards";
import { createRng, randomSeed } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  GoFishAction,
  GoFishAskLog,
  GoFishBookNotice,
  GoFishPlayerView,
  GoFishState,
  GoFishView,
} from "./types";

const TOTAL_BOOK_COUNT = RANKS.length; // 13
const CARDS_PER_BOOK = 4;

function sortRanks(ranks: readonly Rank[]): Rank[] {
  return [...ranks].sort(
    (a, b) => RANK_ORDER_ACE_LOW[a] - RANK_ORDER_ACE_LOW[b]
  );
}

function getUniqueRanks(hand: readonly Card[]): Rank[] {
  const seen = new Set<Rank>();
  for (const card of hand) {
    seen.add(card.rank);
  }
  return sortRanks([...seen]);
}

function getPlayerName(players: readonly SeatConfig[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? "Player";
}

function countTotalBooks(books: Record<string, Rank[]>): number {
  let total = 0;
  for (const list of Object.values(books)) {
    total += list.length;
  }
  return total;
}

function isRank(value: unknown): value is Rank {
  return typeof value === "string" && (RANKS as readonly string[]).includes(value);
}

function cloneHands(hands: Record<string, Card[]>): Record<string, Card[]> {
  const next: Record<string, Card[]> = {};
  for (const [id, cards] of Object.entries(hands)) {
    next[id] = [...cards];
  }
  return next;
}

function cloneBooks(books: Record<string, Rank[]>): Record<string, Rank[]> {
  const next: Record<string, Rank[]> = {};
  for (const [id, ranks] of Object.entries(books)) {
    next[id] = [...ranks];
  }
  return next;
}

function extractBooks(hand: readonly Card[]): {
  remaining: Card[];
  completed: Rank[];
} {
  const counts = new Map<Rank, number>();
  for (const card of hand) {
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  }

  const completedSet = new Set<Rank>();
  for (const [rank, count] of counts.entries()) {
    if (count >= CARDS_PER_BOOK) {
      completedSet.add(rank);
    }
  }

  if (completedSet.size === 0) {
    return { remaining: [...hand], completed: [] };
  }

  // Remove exactly 4 of each completed rank (supports standard 52-card deck)
  const toRemove = new Map<Rank, number>();
  for (const rank of completedSet) {
    toRemove.set(rank, CARDS_PER_BOOK);
  }

  const remaining: Card[] = [];
  for (const card of hand) {
    const rem = toRemove.get(card.rank) ?? 0;
    if (rem > 0) {
      toRemove.set(card.rank, rem - 1);
    } else {
      remaining.push(card);
    }
  }

  return {
    remaining,
    completed: sortRanks([...completedSet]),
  };
}

function buildResult(
  players: readonly SeatConfig[],
  books: Record<string, Rank[]>,
  turnNumber: number
): GameResult {
  const scores: Record<string, number> = {};
  let maxBooks = -1;

  for (const player of players) {
    const count = books[player.id]?.length ?? 0;
    scores[player.id] = count;
    if (count > maxBooks) {
      maxBooks = count;
    }
  }

  const winners = players
    .filter((p) => scores[p.id] === maxBooks)
    .map((p) => p.id);
  const isDraw = winners.length > 1;
  const bookWord = maxBooks === 1 ? "book" : "books";

  let summary: string;
  if (isDraw) {
    const names = winners.map((id) => getPlayerName(players, id));
    const joined =
      names.length === 2
        ? `${names[0]} and ${names[1]}`
        : `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
    summary = `Draw! ${joined} tied with ${maxBooks} ${bookWord} each.`;
  } else {
    const winnerName = getPlayerName(players, winners[0] ?? "");
    summary = `${winnerName} wins with ${maxBooks} ${bookWord}!`;
  }

  return {
    winners,
    isDraw,
    scores,
    summary,
    details: {
      books: cloneBooks(books),
      totalTurns: turnNumber,
      totalBooks: countTotalBooks(books),
    },
  };
}

function shouldEndGame(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  pond: readonly Card[],
  books: Record<string, Rank[]>
): boolean {
  if (countTotalBooks(books) >= TOTAL_BOOK_COUNT) {
    return true;
  }
  if (pond.length > 0) {
    return false;
  }
  // Pond is empty: need at least 2 players holding cards to make a legal ask.
  // Also handles the edge case where 1 player holds all remaining cards with <4 of any rank.
  let playersWithCards = 0;
  for (const player of players) {
    if ((hands[player.id]?.length ?? 0) > 0) {
      playersWithCards++;
    }
  }
  return playersWithCards < 2;
}

function drawOneFromPond(
  playerId: string,
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  pond: Card[],
  books: Record<string, Rank[]>,
  drawCounts: Record<string, number>,
  turnNumber: number,
  events: GameEvent[],
  bookNotices: GoFishBookNotice[]
): { drawn: Card | null; completed: Rank[] } {
  const card = pond.shift() ?? null;
  if (!card) {
    return { drawn: null, completed: [] };
  }

  hands[playerId] = [...(hands[playerId] ?? []), card];
  drawCounts[playerId] = (drawCounts[playerId] ?? 0) + 1;

  events.push(
    makeEvent("card_draw", {
      actorId: playerId,
      message: `${getPlayerName(players, playerId)} drew a card from the pond.`,
      payload: { count: 1, refill: true, pondCount: pond.length },
    })
  );

  const { remaining, completed } = extractBooks(hands[playerId]);
  if (completed.length > 0) {
    hands[playerId] = remaining;
    books[playerId] = sortRanks([...(books[playerId] ?? []), ...completed]);
    for (const rank of completed) {
      bookNotices.push({ playerId, rank, turn: turnNumber });
      events.push(
        makeEvent("book_made", {
          actorId: playerId,
          message: `${getPlayerName(players, playerId)} completed a book of ${rankPlural(rank)}!`,
          payload: { rank, totalBooks: books[playerId].length },
        })
      );
    }
  }

  return { drawn: card, completed };
}

function checkAllHandsForBooks(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  books: Record<string, Rank[]>,
  turnNumber: number,
  events: GameEvent[],
  bookNotices: GoFishBookNotice[]
): void {
  for (const player of players) {
    const { remaining, completed } = extractBooks(hands[player.id] ?? []);
    if (completed.length > 0) {
      hands[player.id] = remaining;
      books[player.id] = sortRanks([...(books[player.id] ?? []), ...completed]);
      for (const rank of completed) {
        bookNotices.push({ playerId: player.id, rank, turn: turnNumber });
        events.push(
          makeEvent("book_made", {
            actorId: player.id,
            message: `${player.name} laid down an initial book of ${rankPlural(rank)}!`,
            payload: { rank, initial: true, totalBooks: books[player.id].length },
          })
        );
      }
    }
  }
}

/**
 * Ensures the active player has at least one card (auto-refilling from the pond
 * if needed, or advancing to the next player with cards when the pond is empty).
 * Returns the resolved index, or -1 if the game has ended.
 */
function resolveActivePlayer(
  startIndex: number,
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>,
  pond: Card[],
  books: Record<string, Rank[]>,
  drawCounts: Record<string, number>,
  turnNumber: number,
  events: GameEvent[],
  bookNotices: GoFishBookNotice[]
): number {
  if (shouldEndGame(players, hands, pond, books)) {
    return -1;
  }

  const n = players.length;
  for (let offset = 0; offset < n; offset++) {
    const idx = (startIndex + offset) % n;
    const player = players[idx];
    if ((hands[player.id]?.length ?? 0) === 0 && pond.length > 0) {
      drawOneFromPond(
        player.id,
        players,
        hands,
        pond,
        books,
        drawCounts,
        turnNumber,
        events,
        bookNotices
      );
      if (shouldEndGame(players, hands, pond, books)) {
        return -1;
      }
    }
    if ((hands[player.id]?.length ?? 0) > 0) {
      return idx;
    }
  }

  return -1;
}

function getAskableOpponentIds(state: GoFishState, playerId: string): string[] {
  return state.players
    .filter((p) => p.id !== playerId && (state.hands[p.id]?.length ?? 0) > 0)
    .map((p) => p.id);
}

export const engine: GameEngine<GoFishState, GoFishView, GoFishAction> = {
  slug: "go-fish",

  createInitialState(players, _config, seed) {
    if (players.length < 2 || players.length > 4) {
      throw new Error("Go Fish requires between 2 and 4 players.");
    }

    const orderedPlayers = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .map((p) => ({ ...p }));

    const resolvedSeed = seed ?? randomSeed();
    const rng = createRng(resolvedSeed);
    const deck = createShoe(1, rng);

    const hands: Record<string, Card[]> = {};
    const books: Record<string, Rank[]> = {};
    const drawCounts: Record<string, number> = {};

    for (const player of orderedPlayers) {
      hands[player.id] = [];
      books[player.id] = [];
      drawCounts[player.id] = 0;
    }

    const cardsPerPlayer = orderedPlayers.length === 4 ? 5 : 7;
    let cursor = 0;
    for (let round = 0; round < cardsPerPlayer; round++) {
      for (const player of orderedPlayers) {
        const card = deck[cursor++];
        if (card) {
          hands[player.id].push(card);
        }
      }
    }

    const pond = deck.slice(cursor);
    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Go Fish started with ${orderedPlayers.length} players.`,
        payload: { playerCount: orderedPlayers.length, cardsPerPlayer },
      }),
      makeEvent("card_deal", {
        message: `Dealt ${cardsPerPlayer} cards to each player. ${pond.length} cards in the pond.`,
        payload: { cardsPerPlayer, pondCount: pond.length },
      }),
    ];

    const initialBooks: GoFishBookNotice[] = [];
    checkAllHandsForBooks(orderedPlayers, hands, books, 1, events, initialBooks);

    const activeIdx = resolveActivePlayer(
      0,
      orderedPlayers,
      hands,
      pond,
      books,
      drawCounts,
      1,
      events,
      initialBooks
    );

    if (activeIdx === -1) {
      const result = buildResult(orderedPlayers, books, 1);
      events.push(
        makeEvent("game_over", {
          message: result.summary,
          payload: { winners: result.winners, scores: result.scores },
        })
      );
      return {
        state: {
          players: orderedPlayers,
          hands,
          pond,
          books,
          drawCounts,
          currentPlayerIndex: 0,
          turnNumber: 1,
          phase: "finished",
          askHistory: [],
          lastAsk: null,
          lastBooksCompleted: initialBooks,
          statusText: result.summary,
          result,
          seed: resolvedSeed,
          actionCount: 0,
        },
        events,
      };
    }

    const firstPlayer = orderedPlayers[activeIdx];
    const state: GoFishState = {
      players: orderedPlayers,
      hands,
      pond,
      books,
      drawCounts,
      currentPlayerIndex: activeIdx,
      turnNumber: 1,
      phase: "playing",
      askHistory: [],
      lastAsk: null,
      lastBooksCompleted: initialBooks,
      statusText: `${firstPlayer.name}'s turn — choose an opponent and a rank.`,
      result: null,
      seed: resolvedSeed,
      actionCount: 0,
    };

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase !== "playing") return [];
    const current = state.players[state.currentPlayerIndex];
    return current ? [current.id] : [];
  },

  getLegalActions(state, playerId) {
    if (state.phase !== "playing") return [];
    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) return [];

    const hand = state.hands[playerId] ?? [];
    if (hand.length === 0) {
      return state.pond.length > 0 ? [{ type: "draw_refill" }] : [];
    }

    const targets = getAskableOpponentIds(state, playerId);
    if (targets.length === 0) {
      // All opponents are empty-handed; allow fishing from the pond if available
      return state.pond.length > 0 ? [{ type: "draw_refill" }] : [];
    }

    const ranks = getUniqueRanks(hand);
    const actions: GoFishAction[] = [];
    for (const rank of ranks) {
      for (const targetId of targets) {
        actions.push({ type: "ask", targetId, rank });
      }
    }
    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase !== "playing") {
      return { valid: false, reason: "The game has already ended." };
    }

    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (!action || typeof action !== "object") {
      return { valid: false, reason: "Invalid action." };
    }

    if (action.type === "draw_refill") {
      if (state.pond.length === 0) {
        return { valid: false, reason: "The fishing pond is empty." };
      }
      const hand = state.hands[playerId] ?? [];
      const targets = getAskableOpponentIds(state, playerId);
      if (hand.length > 0 && targets.length > 0) {
        return {
          valid: false,
          reason: "You can ask an opponent for a card instead of drawing.",
        };
      }
      return { valid: true };
    }

    if (action.type === "ask") {
      if (typeof action.targetId !== "string" || !action.targetId) {
        return { valid: false, reason: "Choose a valid opponent to ask." };
      }
      if (action.targetId === playerId) {
        return { valid: false, reason: "You cannot ask yourself for cards." };
      }
      const targetExists = state.players.some((p) => p.id === action.targetId);
      if (!targetExists) {
        return { valid: false, reason: "Target player is not at the table." };
      }
      if ((state.hands[action.targetId]?.length ?? 0) === 0) {
        return { valid: false, reason: "That player has no cards to ask for." };
      }
      if (!isRank(action.rank)) {
        return { valid: false, reason: "Choose a valid card rank." };
      }
      const hand = state.hands[playerId] ?? [];
      const holdsRank = hand.some((c) => c.rank === action.rank);
      if (!holdsRank) {
        return {
          valid: false,
          reason: `You must hold at least one ${rankDisplay(action.rank)} to ask for that rank.`,
        };
      }
      return { valid: true };
    }

    return { valid: false, reason: "Unsupported action type." };
  },

  applyAction(state, playerId, action) {
    const validation = engine.validateAction(state, playerId, action);
    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    const hands = cloneHands(state.hands);
    const books = cloneBooks(state.books);
    const drawCounts: Record<string, number> = { ...state.drawCounts };
    const pond = [...state.pond];
    const events: GameEvent[] = [];
    const bookNotices: GoFishBookNotice[] = [];
    const nextActionCount = state.actionCount + 1;

    if (action.type === "draw_refill") {
      const hadEmptyHand = (hands[playerId]?.length ?? 0) === 0;
      const { drawn } = drawOneFromPond(
        playerId,
        state.players,
        hands,
        pond,
        books,
        drawCounts,
        state.turnNumber,
        events,
        bookNotices
      );

      // If the player was refilling an empty hand, keep their turn.
      // If they fished because all opponents were empty, advance so an opponent can refill.
      const nextStartIndex = hadEmptyHand
        ? state.currentPlayerIndex
        : (state.currentPlayerIndex + 1) % state.players.length;
      const nextTurnNumber = hadEmptyHand ? state.turnNumber : state.turnNumber + 1;

      const resolvedIdx = resolveActivePlayer(
        nextStartIndex,
        state.players,
        hands,
        pond,
        books,
        drawCounts,
        nextTurnNumber,
        events,
        bookNotices
      );

      if (resolvedIdx === -1) {
        const result = buildResult(state.players, books, nextTurnNumber);
        events.push(
          makeEvent("game_over", {
            message: result.summary,
            payload: { winners: result.winners, scores: result.scores },
          })
        );
        return {
          state: {
            ...state,
            hands,
            books,
            drawCounts,
            pond,
            phase: "finished",
            turnNumber: nextTurnNumber,
            lastBooksCompleted: bookNotices,
            statusText: result.summary,
            result,
            actionCount: nextActionCount,
          },
          events,
        };
      }

      const actorName = getPlayerName(state.players, playerId);
      const nextPlayer = state.players[resolvedIdx];
      if (!hadEmptyHand && nextPlayer.id !== playerId) {
        events.push(
          makeEvent("turn_change", {
            actorId: nextPlayer.id,
            message: `${nextPlayer.name}'s turn.`,
          })
        );
      }

      const statusText = drawn
        ? `${actorName} fished from the pond. ${nextPlayer.name}'s turn.`
        : `${nextPlayer.name}'s turn.`;

      return {
        state: {
          ...state,
          hands,
          books,
          drawCounts,
          pond,
          currentPlayerIndex: resolvedIdx,
          turnNumber: nextTurnNumber,
          lastBooksCompleted: bookNotices,
          statusText,
          actionCount: nextActionCount,
        },
        events,
      };
    }

    // Handle "ask" action
    const { targetId, rank } = action;
    const askerName = getPlayerName(state.players, playerId);
    const targetName = getPlayerName(state.players, targetId);
    const rankLabel = rankPlural(rank);
    const targetDrawCountAtAsk = drawCounts[targetId] ?? 0;

    const targetHand = hands[targetId] ?? [];
    const matching = targetHand.filter((c) => c.rank === rank);
    const gotCount = matching.length;
    let drewCard = false;
    let drewMatch = false;
    let goesAgain = false;
    const completedThisAsk: Rank[] = [];

    if (gotCount > 0) {
      hands[targetId] = targetHand.filter((c) => c.rank !== rank);
      hands[playerId] = [...(hands[playerId] ?? []), ...matching];
      goesAgain = true;

      events.push(
        makeEvent("card_move", {
          actorId: targetId,
          targetId: playerId,
          message: `${askerName} asked ${targetName} for ${rankLabel} and received ${gotCount}!`,
          payload: { rank, count: gotCount },
        })
      );

      const { remaining, completed } = extractBooks(hands[playerId]);
      if (completed.length > 0) {
        hands[playerId] = remaining;
        books[playerId] = sortRanks([...(books[playerId] ?? []), ...completed]);
        for (const r of completed) {
          completedThisAsk.push(r);
          bookNotices.push({ playerId, rank: r, turn: state.turnNumber });
          events.push(
            makeEvent("book_made", {
              actorId: playerId,
              message: `${askerName} completed a book of ${rankPlural(r)}!`,
              payload: { rank: r, totalBooks: books[playerId].length },
            })
          );
        }
      }

      // If asker's hand became empty after booking and pond is non-empty, auto-draw 1
      if (hands[playerId].length === 0 && pond.length > 0) {
        drawOneFromPond(
          playerId,
          state.players,
          hands,
          pond,
          books,
          drawCounts,
          state.turnNumber,
          events,
          bookNotices
        );
      }
    } else {
      // Go Fish!
      const drawn = pond.shift() ?? null;

      if (drawn) {
        hands[playerId] = [...(hands[playerId] ?? []), drawn];
        drawCounts[playerId] = (drawCounts[playerId] ?? 0) + 1;
        drewCard = true;
        drewMatch = drawn.rank === rank;
        goesAgain = drewMatch;

        events.push(
          makeEvent("card_draw", {
            actorId: playerId,
            message: drewMatch
              ? `${askerName} asked ${targetName} for ${rankLabel} — Go Fish! Drew a matching ${rank}!`
              : `${askerName} asked ${targetName} for ${rankLabel} — Go Fish!`,
            // Only reveal rank publicly when the drawn card matches the asked rank
            payload: drewMatch
              ? { count: 1, matched: true, rank, pondCount: pond.length }
              : { count: 1, matched: false, pondCount: pond.length },
          })
        );

        const { remaining, completed } = extractBooks(hands[playerId]);
        if (completed.length > 0) {
          hands[playerId] = remaining;
          books[playerId] = sortRanks([...(books[playerId] ?? []), ...completed]);
          for (const r of completed) {
            completedThisAsk.push(r);
            bookNotices.push({ playerId, rank: r, turn: state.turnNumber });
            events.push(
              makeEvent("book_made", {
                actorId: playerId,
                message: `${askerName} completed a book of ${rankPlural(r)}!`,
                payload: { rank: r, totalBooks: books[playerId].length },
              })
            );
          }
        }

        if (drewMatch && hands[playerId].length === 0 && pond.length > 0) {
          drawOneFromPond(
            playerId,
            state.players,
            hands,
            pond,
            books,
            drawCounts,
            state.turnNumber,
            events,
            bookNotices
          );
        }
      } else {
        events.push(
          makeEvent("info", {
            actorId: playerId,
            targetId,
            message: `${askerName} asked ${targetName} for ${rankLabel} — none, and the pond is empty.`,
            payload: { rank, gotCount: 0, pondCount: 0 },
          })
        );
      }
    }

    const askLog: GoFishAskLog = {
      id: nextActionCount,
      askerId: playerId,
      targetId,
      rank,
      gotCount,
      drewMatch,
      turn: state.turnNumber,
      drewCard,
      booksCompleted: completedThisAsk,
      targetDrawCountAtAsk,
      askerDrawCountAfter: drawCounts[playerId] ?? 0,
    };

    const nextAskHistory = [...state.askHistory, askLog];
    const nextStartIndex = goesAgain
      ? state.currentPlayerIndex
      : (state.currentPlayerIndex + 1) % state.players.length;
    const nextTurnNumber = state.turnNumber + 1;

    const resolvedIdx = resolveActivePlayer(
      nextStartIndex,
      state.players,
      hands,
      pond,
      books,
      drawCounts,
      nextTurnNumber,
      events,
      bookNotices
    );

    if (resolvedIdx === -1) {
      const result = buildResult(state.players, books, nextTurnNumber);
      events.push(
        makeEvent("game_over", {
          message: result.summary,
          payload: { winners: result.winners, scores: result.scores },
        })
      );
      return {
        state: {
          ...state,
          hands,
          books,
          drawCounts,
          pond,
          phase: "finished",
          turnNumber: nextTurnNumber,
          askHistory: nextAskHistory,
          lastAsk: askLog,
          lastBooksCompleted: bookNotices,
          statusText: result.summary,
          result,
          actionCount: nextActionCount,
        },
        events,
      };
    }

    const nextPlayer = state.players[resolvedIdx];
    const actuallyGoesAgain = nextPlayer.id === playerId;
    if (!actuallyGoesAgain) {
      events.push(
        makeEvent("turn_change", {
          actorId: nextPlayer.id,
          message: `${nextPlayer.name}'s turn.`,
        })
      );
    }

    let statusText: string;
    if (gotCount > 0) {
      statusText = actuallyGoesAgain
        ? `${askerName} got ${gotCount} ${rankLabel} from ${targetName} and goes again!`
        : `${askerName} got ${gotCount} ${rankLabel} from ${targetName}. ${nextPlayer.name}'s turn.`;
    } else if (drewMatch) {
      statusText = actuallyGoesAgain
        ? `Go Fish! ${askerName} drew ${rankLabel} and goes again!`
        : `Go Fish! ${askerName} drew ${rankLabel}. ${nextPlayer.name}'s turn.`;
    } else if (drewCard) {
      statusText = `Go Fish! ${askerName} drew from the pond. ${nextPlayer.name}'s turn.`;
    } else {
      statusText = `No ${rankLabel} and the pond is empty. ${nextPlayer.name}'s turn.`;
    }

    return {
      state: {
        ...state,
        hands,
        books,
        drawCounts,
        pond,
        currentPlayerIndex: resolvedIdx,
        turnNumber: nextTurnNumber,
        askHistory: nextAskHistory,
        lastAsk: askLog,
        lastBooksCompleted: bookNotices,
        statusText,
        actionCount: nextActionCount,
      },
      events,
    };
  },

  sanitizeState(state, viewerId): GoFishView {
    const handCounts: Record<string, number> = {};
    const scores: Record<string, number> = {};
    const sanitizedBooks: Record<string, Rank[]> = {};

    const players: GoFishPlayerView[] = state.players.map((p) => {
      const count = state.hands[p.id]?.length ?? 0;
      const playerBooks = sortRanks(state.books[p.id] ?? []);
      handCounts[p.id] = count;
      scores[p.id] = playerBooks.length;
      sanitizedBooks[p.id] = playerBooks;

      return {
        ...p,
        handCount: count,
        hand: null,
        bookCount: playerBooks.length,
        books: playerBooks,
        drawCount: state.drawCounts[p.id] ?? 0,
      };
    });

    const isSeatedViewer =
      viewerId !== null && state.players.some((p) => p.id === viewerId);
    const myHand =
      isSeatedViewer && viewerId !== null
        ? sortCards(state.hands[viewerId] ?? [], "rank", false)
        : [];

    const currentPlayerId =
      state.phase === "playing"
        ? (state.players[state.currentPlayerIndex]?.id ?? null)
        : null;

    return {
      slug: "go-fish",
      players,
      currentPlayerIds: currentPlayerId ? [currentPlayerId] : [],
      currentPlayerId,
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores,
      viewerId: isSeatedViewer ? viewerId : null,
      myHand,
      handCounts,
      books: sanitizedBooks,
      totalBooks: countTotalBooks(sanitizedBooks),
      pondCount: state.pond.length,
      askHistory: state.askHistory.map((entry) => ({
        ...entry,
        booksCompleted: [...entry.booksCompleted],
      })),
      lastAsk: state.lastAsk
        ? {
            ...state.lastAsk,
            booksCompleted: [...state.lastAsk.booksCompleted],
          }
        : null,
      lastBooksCompleted: state.lastBooksCompleted.map((n) => ({ ...n })),
      actionCount: state.actionCount,
    };
  },

  getResult(state) {
    return state.result;
  },
};
