import {
  cardLabel,
  createShoe,
  RANK_ORDER_ACE_HIGH,
  sortCards,
  SUIT_NAMES,
  type Card,
} from "@/lib/game-engine/cards";
import { createRng, nextSeed, randomSeed } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  CompletedTrick,
  HeartsAction,
  HeartsConfig,
  HeartsState,
  HeartsView,
  PassDirection,
  TrickPlay,
} from "./types";

const PLAYER_COUNT = 4;
const HAND_SIZE = 13;
const TWO_OF_CLUBS_ID = "2_clubs";
const QUEEN_OF_SPADES_ID = "Q_spades";
const MOON_POINTS = 26;

const PASS_DIRECTIONS: readonly PassDirection[] = [
  "left",
  "right",
  "across",
  "none",
];

const PASS_OFFSETS: Record<PassDirection, number> = {
  left: 1,
  right: 3,
  across: 2,
  none: 0,
};

export function cardPenalty(card: Card): number {
  if (card.suit === "hearts") return 1;
  if (card.suit === "spades" && card.rank === "Q") return 13;
  return 0;
}

function sortHand(cards: readonly Card[]): Card[] {
  return sortCards(cards, "suit", true);
}

function resolveConfig(config?: Partial<HeartsConfig>): HeartsConfig {
  const raw = config?.targetScore;
  return {
    targetScore: Number(raw) === 100 ? 100 : 50,
  };
}

function playerName(players: readonly SeatConfig[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? "Player";
}

function findTwoOfClubsHolder(
  players: readonly SeatConfig[],
  hands: Record<string, Card[]>
): string {
  for (const player of players) {
    if (hands[player.id]?.some((c) => c.id === TWO_OF_CLUBS_ID)) {
      return player.id;
    }
  }
  return players[0]!.id;
}

function zeroScores(players: readonly SeatConfig[]): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const p of players) {
    scores[p.id] = 0;
  }
  return scores;
}

function emptyReceived(
  players: readonly SeatConfig[]
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const p of players) {
    map[p.id] = [];
  }
  return map;
}

function dealHand(params: {
  seed: string;
  config: HeartsConfig;
  players: SeatConfig[];
  handNumber: number;
  totalScores: Record<string, number>;
  turnNumber: number;
  lastActorId: string | null;
}): { state: HeartsState; events: GameEvent[] } {
  const {
    seed,
    config,
    players,
    handNumber,
    totalScores,
    turnNumber,
    lastActorId,
  } = params;

  const handSeed = nextSeed(seed, `hand-${handNumber}`);
  const rng = createRng(handSeed);
  const deck = createShoe(1, rng);

  const hands: Record<string, Card[]> = {};
  for (let i = 0; i < PLAYER_COUNT; i++) {
    const start = i * HAND_SIZE;
    hands[players[i]!.id] = sortHand(deck.slice(start, start + HAND_SIZE));
  }

  const passDirection = PASS_DIRECTIONS[handNumber % PASS_DIRECTIONS.length]!;
  const events: GameEvent[] = [
    makeEvent("shuffle", {
      message: `Shuffled deck for hand ${handNumber + 1}.`,
    }),
    makeEvent("card_deal", {
      message: `Dealt ${HAND_SIZE} cards to each player.`,
    }),
  ];

  const roundPoints = zeroScores(players);
  const receivedCardIds = emptyReceived(players);

  if (passDirection === "none") {
    const leaderId = findTwoOfClubsHolder(players, hands);
    const leader = playerName(players, leaderId);
    events.push(
      makeEvent("turn_change", {
        actorId: leaderId,
        message: `Hold hand — ${leader} leads with 2♣.`,
      })
    );

    return {
      state: {
        seed,
        config,
        players: players.map((p) => ({ ...p })),
        phase: "playing",
        handNumber,
        passDirection,
        hands,
        pendingPasses: {},
        receivedCardIds,
        trickNumber: 0,
        currentTurnId: leaderId,
        currentTrick: [],
        lastTrick: null,
        heartsBroken: false,
        queenOfSpadesPlayed: false,
        roundPoints,
        lastRoundDeltas: null,
        totalScores: { ...totalScores },
        moonShooterId: null,
        lastActorId,
        turnNumber,
        statusText: `Hold hand (no pass). ${leader} leads with 2♣.`,
      },
      events,
    };
  }

  return {
    state: {
      seed,
      config,
      players: players.map((p) => ({ ...p })),
      phase: "passing",
      handNumber,
      passDirection,
      hands,
      pendingPasses: {},
      receivedCardIds,
      trickNumber: 0,
      currentTurnId: null,
      currentTrick: [],
      lastTrick: null,
      heartsBroken: false,
      queenOfSpadesPlayed: false,
      roundPoints,
      lastRoundDeltas: null,
      totalScores: { ...totalScores },
      moonShooterId: null,
      lastActorId,
      turnNumber,
      statusText: `Select 3 cards to pass ${passDirection}.`,
    },
    events,
  };
}

function getPlayableCards(state: HeartsState, playerId: string): Card[] {
  const hand = state.hands[playerId] ?? [];
  if (hand.length === 0) return [];

  // Leading a trick
  if (state.currentTrick.length === 0) {
    if (state.trickNumber === 0) {
      const twoClubs = hand.find((c) => c.id === TWO_OF_CLUBS_ID);
      return twoClubs ? [twoClubs] : hand;
    }
    if (!state.heartsBroken) {
      const nonHearts = hand.filter((c) => c.suit !== "hearts");
      return nonHearts.length > 0 ? nonHearts : hand;
    }
    return hand;
  }

  // Following a trick
  const ledSuit = state.currentTrick[0]!.card.suit;
  const matching = hand.filter((c) => c.suit === ledSuit);
  if (matching.length > 0) {
    return matching;
  }

  // Void in led suit
  if (state.trickNumber === 0) {
    const nonPenalty = hand.filter((c) => cardPenalty(c) === 0);
    return nonPenalty.length > 0 ? nonPenalty : hand;
  }

  return hand;
}

function getActivePlayerIds(state: HeartsState): string[] {
  if (state.phase === "finished") return [];

  if (state.phase === "passing") {
    return state.players
      .filter((p) => !state.pendingPasses[p.id])
      .map((p) => p.id);
  }

  if (state.phase === "playing") {
    return state.currentTurnId ? [state.currentTurnId] : [];
  }

  // round_end: allow any player to advance, putting lastActorId first
  const ids = state.players.map((p) => p.id);
  if (state.lastActorId && ids.includes(state.lastActorId)) {
    return [
      state.lastActorId,
      ...ids.filter((id) => id !== state.lastActorId),
    ];
  }
  return ids;
}

function getResult(state: HeartsState): GameResult | null {
  if (state.phase !== "finished") return null;

  let minScore = Infinity;
  for (const p of state.players) {
    const score = state.totalScores[p.id] ?? 0;
    if (score < minScore) minScore = score;
  }

  const winners = state.players
    .filter((p) => (state.totalScores[p.id] ?? 0) === minScore)
    .map((p) => p.id);
  const isDraw = winners.length > 1;
  const winnerNames = winners.map((id) => playerName(state.players, id));

  const summary = isDraw
    ? `Tie game! ${winnerNames.join(" & ")} share the win with ${minScore} pts.`
    : `${winnerNames[0]} wins with ${minScore} pts!`;

  return {
    winners,
    isDraw,
    scores: { ...state.totalScores },
    summary,
    details: {
      handsPlayed: state.handNumber + 1,
      targetScore: state.config.targetScore,
      moonShooterId: state.moonShooterId,
    },
  };
}

function cloneHands(hands: Record<string, Card[]>): Record<string, Card[]> {
  const copy: Record<string, Card[]> = {};
  for (const [id, cards] of Object.entries(hands)) {
    copy[id] = cards.map((c) => ({ ...c }));
  }
  return copy;
}

function cloneReceived(
  received: Record<string, string[]>
): Record<string, string[]> {
  const copy: Record<string, string[]> = {};
  for (const [id, ids] of Object.entries(received)) {
    copy[id] = [...ids];
  }
  return copy;
}

function clonePendingPasses(
  pending: Record<string, [string, string, string]>
): Record<string, [string, string, string]> {
  const copy: Record<string, [string, string, string]> = {};
  for (const [id, ids] of Object.entries(pending)) {
    copy[id] = [ids[0], ids[1], ids[2]];
  }
  return copy;
}

function cloneTrick(plays: readonly TrickPlay[]): TrickPlay[] {
  return plays.map((p) => ({ playerId: p.playerId, card: { ...p.card } }));
}

function cloneCompletedTrick(
  trick: CompletedTrick | null
): CompletedTrick | null {
  if (!trick) return null;
  return {
    plays: cloneTrick(trick.plays),
    ledSuit: trick.ledSuit,
    winnerId: trick.winnerId,
    points: trick.points,
    trickNumber: trick.trickNumber,
  };
}

function validateAction(
  state: HeartsState,
  playerId: string,
  action: HeartsAction
): ValidationResult {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { valid: false, reason: "Invalid action." };
  }

  const isPlayer = state.players.some((p) => p.id === playerId);
  if (!isPlayer) {
    return { valid: false, reason: "Unknown player." };
  }

  if (state.phase === "finished") {
    return { valid: false, reason: "The game has already finished." };
  }

  if (action.type === "pass") {
    if (state.phase !== "passing") {
      return { valid: false, reason: "Not in the passing phase." };
    }
    if (state.pendingPasses[playerId]) {
      return { valid: false, reason: "You have already submitted your pass." };
    }
    if (!Array.isArray(action.cardIds) || action.cardIds.length !== 3) {
      return { valid: false, reason: "You must select exactly 3 cards to pass." };
    }
    if (action.cardIds.some((id) => typeof id !== "string")) {
      return { valid: false, reason: "Invalid card IDs in pass selection." };
    }
    const unique = new Set(action.cardIds);
    if (unique.size !== 3) {
      return { valid: false, reason: "Passed cards must be 3 distinct cards." };
    }
    const handIds = new Set((state.hands[playerId] ?? []).map((c) => c.id));
    for (const id of action.cardIds) {
      if (!handIds.has(id)) {
        return { valid: false, reason: "You do not hold all selected cards." };
      }
    }
    return { valid: true };
  }

  if (action.type === "play") {
    if (state.phase !== "playing") {
      return { valid: false, reason: "Not in the playing phase." };
    }
    if (state.currentTurnId !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }
    if (typeof action.cardId !== "string") {
      return { valid: false, reason: "Invalid card ID." };
    }
    const hand = state.hands[playerId] ?? [];
    const card = hand.find((c) => c.id === action.cardId);
    if (!card) {
      return { valid: false, reason: "You do not hold that card." };
    }

    const playable = getPlayableCards(state, playerId);
    if (!playable.some((c) => c.id === card.id)) {
      if (state.currentTrick.length === 0) {
        if (state.trickNumber === 0) {
          return { valid: false, reason: "You must lead with the 2♣." };
        }
        return {
          valid: false,
          reason: "Hearts have not been broken yet.",
        };
      }
      const ledSuit = state.currentTrick[0]!.card.suit;
      if (hand.some((c) => c.suit === ledSuit)) {
        return {
          valid: false,
          reason: `You must follow suit (${SUIT_NAMES[ledSuit]}).`,
        };
      }
      return {
        valid: false,
        reason: "No penalty cards may be played on the first trick.",
      };
    }

    return { valid: true };
  }

  if (action.type === "next_hand") {
    if (state.phase !== "round_end") {
      return { valid: false, reason: "The current hand is not complete." };
    }
    return { valid: true };
  }

  return { valid: false, reason: "Unknown action type." };
}

export const engine: GameEngine<
  HeartsState,
  HeartsView,
  HeartsAction,
  HeartsConfig
> = {
  slug: "hearts",

  createInitialState(players, config, seed) {
    if (players.length !== PLAYER_COUNT) {
      throw new Error(`Hearts requires exactly ${PLAYER_COUNT} players.`);
    }
    const resolvedConfig = resolveConfig(config);
    const resolvedSeed = seed ?? randomSeed();
    const sortedPlayers = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .map((p, idx) => ({ ...p, seatIndex: idx }));

    const dealt = dealHand({
      seed: resolvedSeed,
      config: resolvedConfig,
      players: sortedPlayers,
      handNumber: 0,
      totalScores: zeroScores(sortedPlayers),
      turnNumber: 0,
      lastActorId: null,
    });

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Hearts started (playing to ${resolvedConfig.targetScore} points).`,
      }),
      ...dealt.events,
    ];

    return { state: dealt.state, events };
  },

  getActivePlayerIds,

  getLegalActions(state, playerId) {
    if (state.phase === "finished") return [];

    if (!state.players.some((p) => p.id === playerId)) return [];

    if (state.phase === "round_end") {
      return [{ type: "next_hand" }];
    }

    if (state.phase === "passing") {
      if (state.pendingPasses[playerId]) return [];
      const hand = state.hands[playerId] ?? [];
      if (hand.length < 3) return [];
      const actions: HeartsAction[] = [];
      for (let i = 0; i < hand.length - 2; i++) {
        for (let j = i + 1; j < hand.length - 1; j++) {
          for (let k = j + 1; k < hand.length; k++) {
            actions.push({
              type: "pass",
              cardIds: [hand[i]!.id, hand[j]!.id, hand[k]!.id],
            });
          }
        }
      }
      return actions;
    }

    if (state.currentTurnId !== playerId) return [];
    return getPlayableCards(state, playerId).map((card) => ({
      type: "play",
      cardId: card.id,
    }));
  },

  validateAction,

  applyAction(state, playerId, action) {
    const check = validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    if (action.type === "next_hand") {
      return dealHand({
        seed: state.seed,
        config: { ...state.config },
        players: state.players,
        handNumber: state.handNumber + 1,
        totalScores: { ...state.totalScores },
        turnNumber: state.turnNumber + 1,
        lastActorId: playerId,
      });
    }

    const next: HeartsState = {
      seed: state.seed,
      config: { ...state.config },
      players: state.players.map((p) => ({ ...p })),
      phase: state.phase,
      handNumber: state.handNumber,
      passDirection: state.passDirection,
      hands: cloneHands(state.hands),
      pendingPasses: clonePendingPasses(state.pendingPasses),
      receivedCardIds: cloneReceived(state.receivedCardIds),
      trickNumber: state.trickNumber,
      currentTurnId: state.currentTurnId,
      currentTrick: cloneTrick(state.currentTrick),
      lastTrick: cloneCompletedTrick(state.lastTrick),
      heartsBroken: state.heartsBroken,
      queenOfSpadesPlayed: state.queenOfSpadesPlayed,
      roundPoints: { ...state.roundPoints },
      lastRoundDeltas: state.lastRoundDeltas
        ? { ...state.lastRoundDeltas }
        : null,
      totalScores: { ...state.totalScores },
      moonShooterId: state.moonShooterId,
      lastActorId: playerId,
      turnNumber: state.turnNumber + 1,
      statusText: state.statusText,
    };

    const events: GameEvent[] = [];
    const actorName = playerName(next.players, playerId);

    if (action.type === "pass") {
      const selected: [string, string, string] = [
        action.cardIds[0],
        action.cardIds[1],
        action.cardIds[2],
      ];
      next.pendingPasses[playerId] = selected;
      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: `${actorName} selected 3 cards to pass.`,
        })
      );

      const submittedCount = Object.keys(next.pendingPasses).length;
      if (submittedCount < PLAYER_COUNT) {
        const remaining = PLAYER_COUNT - submittedCount;
        next.statusText = `Waiting for ${remaining} more ${
          remaining === 1 ? "player" : "players"
        } to pass ${next.passDirection}...`;
        return { state: next, events };
      }

      // Swap passed cards simultaneously
      const offset = PASS_OFFSETS[next.passDirection];
      const outgoing: Record<string, Card[]> = {};

      for (const player of next.players) {
        const passSet = new Set(next.pendingPasses[player.id]!);
        const hand = next.hands[player.id]!;
        outgoing[player.id] = hand.filter((c) => passSet.has(c.id));
        next.hands[player.id] = hand.filter((c) => !passSet.has(c.id));
      }

      next.receivedCardIds = emptyReceived(next.players);
      for (let i = 0; i < PLAYER_COUNT; i++) {
        const fromId = next.players[i]!.id;
        const toId = next.players[(i + offset) % PLAYER_COUNT]!.id;
        const cards = outgoing[fromId]!;
        next.hands[toId] = sortHand([...next.hands[toId]!, ...cards]);
        next.receivedCardIds[toId] = cards.map((c) => c.id);
      }

      next.pendingPasses = {};
      const leaderId = findTwoOfClubsHolder(next.players, next.hands);
      const leaderName = playerName(next.players, leaderId);
      next.phase = "playing";
      next.currentTurnId = leaderId;
      next.statusText = `Cards passed ${next.passDirection}. ${leaderName} leads with 2♣.`;

      events.push(
        makeEvent("card_move", {
          message: `All players passed 3 cards ${next.passDirection}.`,
        }),
        makeEvent("turn_change", {
          actorId: leaderId,
          message: `${leaderName} leads with 2♣.`,
        })
      );

      return { state: next, events };
    }

    // action.type === "play"
    const hand = next.hands[playerId]!;
    const cardIdx = hand.findIndex((c) => c.id === action.cardId);
    const [card] = hand.splice(cardIdx, 1) as [Card];

    // Clear received-card highlight once the player makes their first play
    if ((next.receivedCardIds[playerId]?.length ?? 0) > 0) {
      next.receivedCardIds[playerId] = [];
    }

    if (card.suit === "hearts" && !next.heartsBroken) {
      next.heartsBroken = true;
      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: `${actorName} broke Hearts!`,
        })
      );
    }

    if (card.id === QUEEN_OF_SPADES_ID) {
      next.queenOfSpadesPlayed = true;
    }

    next.currentTrick.push({ playerId, card });
    events.push(
      makeEvent("card_play", {
        actorId: playerId,
        message: `${actorName} played ${cardLabel(card)}.`,
        payload: { cardId: card.id },
      })
    );

    if (next.currentTrick.length < PLAYER_COUNT) {
      const seatIdx = next.players.findIndex((p) => p.id === playerId);
      const nextPlayer = next.players[(seatIdx + 1) % PLAYER_COUNT]!;
      next.currentTurnId = nextPlayer.id;
      next.statusText = `${nextPlayer.name}'s turn.`;
      events.push(
        makeEvent("turn_change", {
          actorId: nextPlayer.id,
          message: `${nextPlayer.name}'s turn.`,
        })
      );
      return { state: next, events };
    }

    // Complete trick
    const ledSuit = next.currentTrick[0]!.card.suit;
    let winningPlay = next.currentTrick[0]!;
    let points = 0;

    for (const play of next.currentTrick) {
      points += cardPenalty(play.card);
      if (
        play.card.suit === ledSuit &&
        RANK_ORDER_ACE_HIGH[play.card.rank] >
          RANK_ORDER_ACE_HIGH[winningPlay.card.rank]
      ) {
        winningPlay = play;
      }
    }

    const winnerId = winningPlay.playerId;
    const winnerName = playerName(next.players, winnerId);
    next.roundPoints[winnerId] = (next.roundPoints[winnerId] ?? 0) + points;
    next.lastTrick = {
      plays: next.currentTrick,
      ledSuit,
      winnerId,
      points,
      trickNumber: next.trickNumber,
    };
    next.currentTrick = [];

    events.push(
      makeEvent("info", {
        actorId: winnerId,
        message:
          points > 0
            ? `${winnerName} took the trick (+${points} ${points === 1 ? "pt" : "pts"}).`
            : `${winnerName} took the trick.`,
        payload: { winnerId, points },
      })
    );

    // Check if hand is over (13 tricks played)
    if (next.trickNumber === HAND_SIZE - 1) {
      const shooter = next.players.find(
        (p) => (next.roundPoints[p.id] ?? 0) === MOON_POINTS
      );
      const deltas: Record<string, number> = {};

      if (shooter) {
        next.moonShooterId = shooter.id;
        for (const p of next.players) {
          deltas[p.id] = p.id === shooter.id ? 0 : MOON_POINTS;
        }
      } else {
        next.moonShooterId = null;
        for (const p of next.players) {
          deltas[p.id] = next.roundPoints[p.id] ?? 0;
        }
      }

      next.lastRoundDeltas = deltas;
      for (const p of next.players) {
        next.totalScores[p.id] = (next.totalScores[p.id] ?? 0) + deltas[p.id]!;
      }

      const reachedTarget = next.players.some(
        (p) => (next.totalScores[p.id] ?? 0) >= next.config.targetScore
      );

      events.push(
        makeEvent("round_end", {
          actorId: shooter?.id ?? null,
          message: shooter
            ? `${shooter.name} shot the moon! Everyone else takes +${MOON_POINTS}.`
            : `Hand ${next.handNumber + 1} complete.`,
          payload: {
            deltas,
            moonShooterId: shooter?.id ?? null,
          },
        })
      );

      if (reachedTarget) {
        next.phase = "finished";
        next.currentTurnId = null;
        const result = getResult(next)!;
        next.statusText = result.summary;
        events.push(
          makeEvent("game_over", {
            message: result.summary,
            payload: { winners: result.winners, scores: result.scores },
          })
        );
      } else {
        next.phase = "round_end";
        next.currentTurnId = null;
        next.statusText = shooter
          ? `${shooter.name} shot the moon! Everyone else takes +${MOON_POINTS}.`
          : `Hand ${next.handNumber + 1} complete. Deal the next hand!`;
      }

      return { state: next, events };
    }

    // Advance to next trick
    next.trickNumber += 1;
    next.currentTurnId = winnerId;
    next.statusText = `${winnerName} leads trick ${next.trickNumber + 1}.`;
    events.push(
      makeEvent("turn_change", {
        actorId: winnerId,
        message: `${winnerName} leads trick ${next.trickNumber + 1}.`,
      })
    );

    return { state: next, events };
  },

  sanitizeState(state, viewerId) {
    const isValidViewer =
      viewerId !== null && state.players.some((p) => p.id === viewerId);
    const resolvedViewerId = isValidViewer ? viewerId : null;

    const myHand = resolvedViewerId
      ? sortHand(state.hands[resolvedViewerId] ?? []).map((c) => ({ ...c }))
      : [];
    const myPendingPassIds =
      resolvedViewerId && state.pendingPasses[resolvedViewerId]
        ? [...state.pendingPasses[resolvedViewerId]!]
        : [];
    const receivedCardIds = resolvedViewerId
      ? [...(state.receivedCardIds[resolvedViewerId] ?? [])]
      : [];

    const handCount: Record<string, number> = {};
    const passedPlayerIds: Record<string, boolean> = {};
    for (const p of state.players) {
      handCount[p.id] = state.hands[p.id]?.length ?? 0;
      passedPlayerIds[p.id] = Boolean(state.pendingPasses[p.id]);
    }

    return {
      slug: "hearts",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: getActivePlayerIds(state),
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: getResult(state),
      scores: { ...state.totalScores },
      viewerId: resolvedViewerId,
      targetScore: state.config.targetScore,
      handNumber: state.handNumber,
      passDirection: state.passDirection,
      trickNumber: state.trickNumber,
      currentTurnId: state.currentTurnId,
      myHand,
      myPendingPassIds,
      handCount,
      passedPlayerIds,
      receivedCardIds,
      currentTrick: cloneTrick(state.currentTrick),
      lastTrick: cloneCompletedTrick(state.lastTrick),
      heartsBroken: state.heartsBroken,
      queenOfSpadesPlayed: state.queenOfSpadesPlayed,
      roundPoints: { ...state.roundPoints },
      lastRoundDeltas: state.lastRoundDeltas
        ? { ...state.lastRoundDeltas }
        : null,
      totalScores: { ...state.totalScores },
      moonShooterId: state.moonShooterId,
    };
  },

  getResult,
};
