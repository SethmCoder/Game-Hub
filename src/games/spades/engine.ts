import {
  cardLabel,
  createDeck,
  RANK_ORDER_ACE_HIGH,
  sortCards,
  SUIT_NAMES,
  type Card,
  type Suit,
} from "@/lib/game-engine/cards";
import { createRng, nextSeed, randomSeed, shuffleArray } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  getTeamForSeat,
  getTeamSeats,
  SPADES_BAG_PENALTY,
  SPADES_BAGS_PER_PENALTY,
  SPADES_HAND_SIZE,
  SPADES_MAX_BID,
  SPADES_MERCY_FLOOR,
  SPADES_MIN_BID,
  SPADES_NIL_BONUS,
  SPADES_PLAYER_COUNT,
  type CompletedTrick,
  type SpadesAction,
  type SpadesConfig,
  type SpadesNilResult,
  type SpadesRoundSummary,
  type SpadesState,
  type SpadesTeam,
  type SpadesTeamRoundSummary,
  type SpadesView,
  type TrickPlay,
} from "./types";

function normalizePlayers(players: SeatConfig[]): SeatConfig[] {
  if (players.length !== SPADES_PLAYER_COUNT) {
    throw new Error(`Spades requires exactly ${SPADES_PLAYER_COUNT} players.`);
  }
  return [...players]
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((p, idx) => ({ ...p, seatIndex: idx }));
}

function normalizeConfig(config?: Partial<SpadesConfig>): SpadesConfig {
  return {
    targetScore: config?.targetScore === 500 ? 500 : 200,
  };
}

function dealHands(
  players: SeatConfig[],
  baseSeed: string,
  handNumber: number
): Record<string, Card[]> {
  const rng = createRng(nextSeed(baseSeed, `hand-${handNumber}`));
  const deck = shuffleArray(createDeck(0), rng);
  const hands: Record<string, Card[]> = {};
  for (let i = 0; i < players.length; i++) {
    const slice = deck.slice(i * SPADES_HAND_SIZE, (i + 1) * SPADES_HAND_SIZE);
    hands[players[i].id] = sortCards(slice, "suit", true);
  }
  return hands;
}

function emptyBids(players: SeatConfig[]): Record<string, number | null> {
  const bids: Record<string, number | null> = {};
  for (const p of players) {
    bids[p.id] = null;
  }
  return bids;
}

function emptyTricks(players: SeatConfig[]): Record<string, number> {
  const tricks: Record<string, number> = {};
  for (const p of players) {
    tricks[p.id] = 0;
  }
  return tricks;
}

function cardBeats(contender: Card, currentWinner: Card, ledSuit: Suit): boolean {
  if (contender.suit === "spades" && currentWinner.suit !== "spades") {
    return true;
  }
  if (contender.suit !== "spades" && currentWinner.suit === "spades") {
    return false;
  }
  if (contender.suit === currentWinner.suit) {
    return RANK_ORDER_ACE_HIGH[contender.rank] > RANK_ORDER_ACE_HIGH[currentWinner.rank];
  }
  // Neither is spades and suits differ; currentWinner is already ledSuit.
  return contender.suit === ledSuit && currentWinner.suit !== ledSuit;
}

function resolveTrickWinner(plays: TrickPlay[], ledSuit: Suit): TrickPlay {
  let winning = plays[0];
  for (let i = 1; i < plays.length; i++) {
    if (cardBeats(plays[i].card, winning.card, ledSuit)) {
      winning = plays[i];
    }
  }
  return winning;
}

function getPlayableCards(state: SpadesState, hand: readonly Card[]): Card[] {
  if (hand.length === 0) return [];

  if (state.currentTrick.length === 0) {
    if (state.spadesBroken) {
      return sortCards(hand, "suit", true);
    }
    const nonSpades = hand.filter((c) => c.suit !== "spades");
    return sortCards(nonSpades.length > 0 ? nonSpades : hand, "suit", true);
  }

  const ledSuit = state.ledSuit ?? state.currentTrick[0].card.suit;
  const matching = hand.filter((c) => c.suit === ledSuit);
  return sortCards(matching.length > 0 ? matching : hand, "suit", true);
}

function activePlayerIds(state: SpadesState): string[] {
  if (state.phase === "finished") return [];

  if (state.phase === "bidding" || state.phase === "playing") {
    const current = state.players[state.currentTurnIndex];
    return current ? [current.id] : [];
  }

  // In round_end, let human players advance so AI never skips past the round breakdown.
  // If all 4 seats are AI (e.g. simulations), seat 0 advances cleanly.
  const humans = state.players.filter((p) => !p.isAI).map((p) => p.id);
  if (humans.length > 0) return humans;
  return state.players.length > 0 ? [state.players[0].id] : [];
}

function buildPlayerScores(
  players: SeatConfig[],
  teamScores: [number, number]
): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const p of players) {
    scores[p.id] = teamScores[getTeamForSeat(p.seatIndex)];
  }
  return scores;
}

function teamLabel(players: SeatConfig[], team: SpadesTeam): string {
  const [s0, s1] = getTeamSeats(team);
  const name0 = players[s0]?.name ?? `Seat ${s0 + 1}`;
  const name1 = players[s1]?.name ?? `Seat ${s1 + 1}`;
  return `${name0} & ${name1}`;
}

function scoreTeam(
  state: SpadesState,
  team: SpadesTeam,
  tricksWon: Record<string, number>
): SpadesTeamRoundSummary {
  const [seatA, seatB] = getTeamSeats(team);
  const memberA = state.players[seatA];
  const memberB = state.players[seatB];
  const members = [memberA, memberB];

  const nilResults: SpadesNilResult[] = [];
  let nilDelta = 0;
  let teamBid = 0;
  let teamTricks = 0;

  for (const member of members) {
    const bid = state.bids[member.id] ?? 0;
    const won = tricksWon[member.id] ?? 0;
    if (bid === 0) {
      const made = won === 0;
      const delta = made ? SPADES_NIL_BONUS : -SPADES_NIL_BONUS;
      nilResults.push({
        playerId: member.id,
        name: member.name,
        seatIndex: member.seatIndex,
        tricksWon: won,
        made,
        delta,
      });
      nilDelta += delta;
    } else {
      teamBid += bid;
      teamTricks += won;
    }
  }

  let contractMade: boolean | null = null;
  let overtricks = 0;
  let contractDelta = 0;
  let bagsAdded = 0;

  if (teamBid > 0) {
    if (teamTricks >= teamBid) {
      contractMade = true;
      overtricks = teamTricks - teamBid;
      contractDelta = teamBid * 10 + overtricks;
      bagsAdded = overtricks;
    } else {
      contractMade = false;
      overtricks = 0;
      contractDelta = -(teamBid * 10);
      bagsAdded = 0;
    }
  }

  const bagsBefore = state.teamBags[team];
  const rawBags = bagsBefore + bagsAdded;
  const bagPenaltyCount = Math.floor(rawBags / SPADES_BAGS_PER_PENALTY);
  const bagsAfter = rawBags % SPADES_BAGS_PER_PENALTY;
  const bagPenalty = -(bagPenaltyCount * SPADES_BAG_PENALTY);

  const scoreBefore = state.teamScores[team];
  const totalDelta = contractDelta + nilDelta + bagPenalty;
  const scoreAfter = scoreBefore + totalDelta;

  return {
    team,
    playerIds: [memberA.id, memberB.id],
    teamBid,
    teamTricks,
    contractMade,
    contractDelta,
    overtricks,
    nilResults,
    nilDelta,
    bagsBefore,
    bagsAdded,
    bagsAfter,
    bagPenaltyCount,
    bagPenalty,
    totalDelta,
    scoreBefore,
    scoreAfter,
  };
}

function validate(
  state: SpadesState,
  playerId: string,
  action: SpadesAction
): ValidationResult {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { valid: false, reason: "Invalid action." };
  }

  if (state.phase === "finished") {
    return { valid: false, reason: "The game has already finished." };
  }

  const active = activePlayerIds(state);
  if (!active.includes(playerId)) {
    return { valid: false, reason: "It is not your turn." };
  }

  if (state.phase === "bidding") {
    if (action.type !== "bid") {
      return { valid: false, reason: "You must place a bid right now." };
    }
    const { amount } = action;
    if (
      typeof amount !== "number" ||
      !Number.isInteger(amount) ||
      amount < SPADES_MIN_BID ||
      amount > SPADES_MAX_BID
    ) {
      return {
        valid: false,
        reason: `Bid must be a whole number from ${SPADES_MIN_BID} (Nil) to ${SPADES_MAX_BID}.`,
      };
    }
    return { valid: true };
  }

  if (state.phase === "playing") {
    if (action.type !== "play") {
      return { valid: false, reason: "You must play a card right now." };
    }
    if (typeof action.cardId !== "string") {
      return { valid: false, reason: "Missing card selection." };
    }
    const hand = state.hands[playerId] ?? [];
    const card = hand.find((c) => c.id === action.cardId);
    if (!card) {
      return { valid: false, reason: "That card is not in your hand." };
    }

    if (state.currentTrick.length === 0) {
      if (card.suit === "spades" && !state.spadesBroken) {
        const hasNonSpade = hand.some((c) => c.suit !== "spades");
        if (hasNonSpade) {
          return {
            valid: false,
            reason: "Spades cannot be led until broken.",
          };
        }
      }
      return { valid: true };
    }

    const ledSuit = state.ledSuit ?? state.currentTrick[0].card.suit;
    if (card.suit !== ledSuit && hand.some((c) => c.suit === ledSuit)) {
      return {
        valid: false,
        reason: `You must follow ${SUIT_NAMES[ledSuit]}.`,
      };
    }
    return { valid: true };
  }

  if (state.phase === "round_end") {
    if (action.type !== "next_hand") {
      return { valid: false, reason: "Deal the next hand to continue." };
    }
    return { valid: true };
  }

  return { valid: false, reason: "Unsupported action." };
}

export const engine: GameEngine<SpadesState, SpadesView, SpadesAction, SpadesConfig> = {
  slug: "spades",

  createInitialState(players, config, seed) {
    const normalizedPlayers = normalizePlayers(players);
    const normalizedConfig = normalizeConfig(config);
    const baseSeed = seed ?? randomSeed();
    const dealerIndex = 0;
    const firstBidderIndex = (dealerIndex + 1) % SPADES_PLAYER_COUNT;
    const hands = dealHands(normalizedPlayers, baseSeed, 1);

    const firstBidder = normalizedPlayers[firstBidderIndex];
    const state: SpadesState = {
      players: normalizedPlayers,
      config: normalizedConfig,
      seed: baseSeed,
      handNumber: 1,
      dealerIndex,
      currentTurnIndex: firstBidderIndex,
      phase: "bidding",
      turnNumber: 0,
      hands,
      bids: emptyBids(normalizedPlayers),
      tricksWon: emptyTricks(normalizedPlayers),
      teamScores: [0, 0],
      teamBags: [0, 0],
      spadesBroken: false,
      currentTrick: [],
      ledSuit: null,
      lastTrick: null,
      trickNumber: 1,
      lastRoundSummary: null,
      result: null,
      statusText: `Hand 1 — Waiting for ${firstBidder.name} to bid.`,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Spades begins! First team to ${normalizedConfig.targetScore} points wins.`,
      }),
      makeEvent("shuffle", { message: "Shuffling the deck." }),
      makeEvent("card_deal", { message: "Dealt 13 cards to each player." }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    return activePlayerIds(state);
  },

  getLegalActions(state, playerId) {
    if (!activePlayerIds(state).includes(playerId)) return [];

    if (state.phase === "bidding") {
      const actions: SpadesAction[] = [];
      for (let amount = SPADES_MIN_BID; amount <= SPADES_MAX_BID; amount++) {
        actions.push({ type: "bid", amount });
      }
      return actions;
    }

    if (state.phase === "playing") {
      const hand = state.hands[playerId] ?? [];
      return getPlayableCards(state, hand).map((card) => ({
        type: "play",
        cardId: card.id,
      }));
    }

    if (state.phase === "round_end") {
      return [{ type: "next_hand" }];
    }

    return [];
  },

  validateAction(state, playerId, action) {
    return validate(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validate(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const events: GameEvent[] = [];

    if (action.type === "bid") {
      const actor = state.players.find((p) => p.id === playerId)!;
      const nextBids: Record<string, number | null> = {
        ...state.bids,
        [playerId]: action.amount,
      };
      const bidText = action.amount === 0 ? "Nil" : String(action.amount);
      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: `${actor.name} bid ${bidText}.`,
          payload: { kind: "bid", amount: action.amount },
        })
      );

      const allBid = state.players.every((p) => nextBids[p.id] !== null);
      if (allBid) {
        const leaderIndex = (state.dealerIndex + 1) % SPADES_PLAYER_COUNT;
        const leader = state.players[leaderIndex];
        events.push(
          makeEvent("turn_change", {
            actorId: leader.id,
            message: `Bidding complete. ${leader.name} leads trick 1.`,
          })
        );
        return {
          state: {
            ...state,
            bids: nextBids,
            phase: "playing",
            currentTurnIndex: leaderIndex,
            trickNumber: 1,
            turnNumber: state.turnNumber + 1,
            statusText: `Bidding complete — ${leader.name} leads trick 1.`,
          },
          events,
        };
      }

      const nextTurnIndex = (state.currentTurnIndex + 1) % SPADES_PLAYER_COUNT;
      const nextPlayer = state.players[nextTurnIndex];
      return {
        state: {
          ...state,
          bids: nextBids,
          currentTurnIndex: nextTurnIndex,
          turnNumber: state.turnNumber + 1,
          statusText: `${actor.name} bid ${bidText}. Waiting for ${nextPlayer.name} to bid.`,
        },
        events,
      };
    }

    if (action.type === "play") {
      const actor = state.players.find((p) => p.id === playerId)!;
      const hand = state.hands[playerId] ?? [];
      const card = hand.find((c) => c.id === action.cardId)!;
      const nextHands: Record<string, Card[]> = {
        ...state.hands,
        [playerId]: hand.filter((c) => c.id !== action.cardId),
      };

      const play: TrickPlay = {
        playerId,
        seatIndex: actor.seatIndex,
        card,
      };
      const nextTrick = [...state.currentTrick, play];
      const ledSuit: Suit =
        state.currentTrick.length === 0 ? card.suit : (state.ledSuit ?? state.currentTrick[0].card.suit);
      const justBrokeSpades = !state.spadesBroken && card.suit === "spades";
      const spadesBroken = state.spadesBroken || card.suit === "spades";

      events.push(
        makeEvent("card_play", {
          actorId: playerId,
          message: `${actor.name} played ${cardLabel(card)}.`,
          payload: { cardId: card.id, suit: card.suit, rank: card.rank },
        })
      );

      if (justBrokeSpades) {
        events.push(
          makeEvent("info", {
            actorId: playerId,
            message: `Spades are broken!`,
            payload: { kind: "spades_broken" },
          })
        );
      }

      if (nextTrick.length < SPADES_PLAYER_COUNT) {
        const nextTurnIndex = (state.currentTurnIndex + 1) % SPADES_PLAYER_COUNT;
        const nextPlayer = state.players[nextTurnIndex];
        return {
          state: {
            ...state,
            hands: nextHands,
            currentTrick: nextTrick,
            ledSuit,
            spadesBroken,
            currentTurnIndex: nextTurnIndex,
            turnNumber: state.turnNumber + 1,
            statusText: `${nextPlayer.name}'s turn — follow ${SUIT_NAMES[ledSuit]}.`,
          },
          events,
        };
      }

      // Trick complete
      const winningPlay = resolveTrickWinner(nextTrick, ledSuit);
      const winner = state.players[winningPlay.seatIndex];
      const nextTricksWon: Record<string, number> = {
        ...state.tricksWon,
        [winningPlay.playerId]: (state.tricksWon[winningPlay.playerId] ?? 0) + 1,
      };
      const completedTrick: CompletedTrick = {
        plays: nextTrick,
        ledSuit,
        winnerId: winningPlay.playerId,
        winnerSeatIndex: winningPlay.seatIndex,
      };

      events.push(
        makeEvent("info", {
          actorId: winner.id,
          message: `${winner.name} won trick ${state.trickNumber} with ${cardLabel(winningPlay.card)}.`,
          payload: {
            kind: "trick_won",
            trickNumber: state.trickNumber,
            winnerId: winner.id,
          },
        })
      );

      if (state.trickNumber < SPADES_HAND_SIZE) {
        const nextTrickNumber = state.trickNumber + 1;
        return {
          state: {
            ...state,
            hands: nextHands,
            tricksWon: nextTricksWon,
            spadesBroken,
            currentTrick: [],
            ledSuit: null,
            lastTrick: completedTrick,
            trickNumber: nextTrickNumber,
            currentTurnIndex: winningPlay.seatIndex,
            turnNumber: state.turnNumber + 1,
            statusText: `${winner.name} took the trick and leads trick ${nextTrickNumber}.`,
          },
          events,
        };
      }

      // Hand complete — compute team scores
      const summary0 = scoreTeam(state, 0, nextTricksWon);
      const summary1 = scoreTeam(state, 1, nextTricksWon);
      const nextTeamScores: [number, number] = [summary0.scoreAfter, summary1.scoreAfter];
      const nextTeamBags: [number, number] = [summary0.bagsAfter, summary1.bagsAfter];
      const roundSummary: SpadesRoundSummary = {
        handNumber: state.handNumber,
        teams: [summary0, summary1],
      };

      const roundMsg = `Hand ${state.handNumber} complete — ${teamLabel(state.players, 0)}: ${summary0.totalDelta >= 0 ? "+" : ""}${summary0.totalDelta} (${summary0.scoreAfter}), ${teamLabel(state.players, 1)}: ${summary1.totalDelta >= 0 ? "+" : ""}${summary1.totalDelta} (${summary1.scoreAfter}).`;
      events.push(makeEvent("round_end", { message: roundMsg }));

      const [s0, s1] = nextTeamScores;
      const reachedThreshold =
        s0 >= state.config.targetScore ||
        s1 >= state.config.targetScore ||
        s0 <= SPADES_MERCY_FLOOR ||
        s1 <= SPADES_MERCY_FLOOR;

      if (reachedThreshold && s0 !== s1) {
        const winningTeam: SpadesTeam = s0 > s1 ? 0 : 1;
        const [winSeatA, winSeatB] = getTeamSeats(winningTeam);
        const winners = [state.players[winSeatA].id, state.players[winSeatB].id];
        const scores = buildPlayerScores(state.players, nextTeamScores);
        const summary = `${teamLabel(state.players, winningTeam)} win ${Math.max(s0, s1)} to ${Math.min(s0, s1)}!`;
        const result: GameResult = {
          winners,
          isDraw: false,
          scores,
          summary,
          details: {
            winningTeam,
            teamScores: nextTeamScores,
            teamBags: nextTeamBags,
            handNumber: state.handNumber,
          },
        };

        events.push(makeEvent("game_over", { message: summary }));

        return {
          state: {
            ...state,
            hands: nextHands,
            tricksWon: nextTricksWon,
            teamScores: nextTeamScores,
            teamBags: nextTeamBags,
            spadesBroken,
            currentTrick: [],
            ledSuit: null,
            lastTrick: completedTrick,
            lastRoundSummary: roundSummary,
            phase: "finished",
            result,
            turnNumber: state.turnNumber + 1,
            statusText: summary,
          },
          events,
        };
      }

      const tieSuffix =
        reachedThreshold && s0 === s1
          ? " Scores are tied — deal a tiebreaker hand!"
          : "";

      return {
        state: {
          ...state,
          hands: nextHands,
          tricksWon: nextTricksWon,
          teamScores: nextTeamScores,
          teamBags: nextTeamBags,
          spadesBroken,
          currentTrick: [],
          ledSuit: null,
          lastTrick: completedTrick,
          lastRoundSummary: roundSummary,
          phase: "round_end",
          turnNumber: state.turnNumber + 1,
          statusText: `${roundMsg}${tieSuffix}`,
        },
        events,
      };
    }

    // action.type === "next_hand"
    const nextHandNumber = state.handNumber + 1;
    const nextDealerIndex = (state.dealerIndex + 1) % SPADES_PLAYER_COUNT;
    const firstBidderIndex = (nextDealerIndex + 1) % SPADES_PLAYER_COUNT;
    const nextHands = dealHands(state.players, state.seed, nextHandNumber);
    const firstBidder = state.players[firstBidderIndex];

    events.push(makeEvent("shuffle", { message: `Shuffling for hand ${nextHandNumber}.` }));
    events.push(makeEvent("card_deal", { message: "Dealt 13 cards to each player." }));

    return {
      state: {
        ...state,
        handNumber: nextHandNumber,
        dealerIndex: nextDealerIndex,
        currentTurnIndex: firstBidderIndex,
        phase: "bidding",
        turnNumber: state.turnNumber + 1,
        hands: nextHands,
        bids: emptyBids(state.players),
        tricksWon: emptyTricks(state.players),
        spadesBroken: false,
        currentTrick: [],
        ledSuit: null,
        lastTrick: null,
        trickNumber: 1,
        statusText: `Hand ${nextHandNumber} — Waiting for ${firstBidder.name} to bid.`,
      },
      events,
    };
  },

  sanitizeState(state, viewerId) {
    const viewerHand =
      viewerId !== null && state.hands[viewerId]
        ? sortCards(state.hands[viewerId], "suit", true).map((c) => ({ ...c }))
        : [];

    const handCount: Record<string, number> = {};
    for (const p of state.players) {
      handCount[p.id] = state.hands[p.id]?.length ?? 0;
    }

    return {
      slug: "spades",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: activePlayerIds(state),
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result
        ? {
            ...state.result,
            winners: [...state.result.winners],
            scores: { ...state.result.scores },
          }
        : null,
      scores: buildPlayerScores(state.players, state.teamScores),
      config: { ...state.config },
      viewerId,
      myHand: viewerHand,
      handCount,
      bids: { ...state.bids },
      tricksWon: { ...state.tricksWon },
      teamScores: [state.teamScores[0], state.teamScores[1]],
      teamBags: [state.teamBags[0], state.teamBags[1]],
      spadesBroken: state.spadesBroken,
      currentTrick: state.currentTrick.map((play) => ({
        ...play,
        card: { ...play.card },
      })),
      ledSuit: state.ledSuit,
      lastTrick: state.lastTrick
        ? {
            ...state.lastTrick,
            plays: state.lastTrick.plays.map((play) => ({
              ...play,
              card: { ...play.card },
            })),
          }
        : null,
      dealerIndex: state.dealerIndex,
      currentTurnIndex: state.currentTurnIndex,
      handNumber: state.handNumber,
      trickNumber: state.trickNumber,
      lastRoundSummary: state.lastRoundSummary
        ? {
            handNumber: state.lastRoundSummary.handNumber,
            teams: [
              {
                ...state.lastRoundSummary.teams[0],
                playerIds: [...state.lastRoundSummary.teams[0].playerIds] as [string, string],
                nilResults: state.lastRoundSummary.teams[0].nilResults.map((n) => ({ ...n })),
              },
              {
                ...state.lastRoundSummary.teams[1],
                playerIds: [...state.lastRoundSummary.teams[1].playerIds] as [string, string],
                nilResults: state.lastRoundSummary.teams[1].nilResults.map((n) => ({ ...n })),
              },
            ],
          }
        : null,
    };
  },

  getResult(state) {
    return state.result;
  },
};
