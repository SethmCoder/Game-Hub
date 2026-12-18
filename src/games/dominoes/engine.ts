import { createRng, nextSeed, shuffleArray } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  MAX_PIP,
  type DominoAction,
  type DominoConfig,
  type DominoEnd,
  type DominoState,
  type DominoTile,
  type DominoView,
} from "./types";

function buildDoubleSixDeck(): DominoTile[] {
  const deck: DominoTile[] = [];
  for (let a = 0; a <= MAX_PIP; a++) {
    for (let b = a; b <= MAX_PIP; b++) {
      deck.push({ id: `dom_${a}_${b}`, a, b });
    }
  }
  return deck;
}

function cloneTile(tile: DominoTile): DominoTile {
  return { id: tile.id, a: tile.a, b: tile.b };
}

export function tilePipSum(tile: DominoTile): number {
  return tile.a + tile.b;
}

export function handPipSum(hand: readonly DominoTile[]): number {
  let sum = 0;
  for (const t of hand) sum += t.a + t.b;
  return sum;
}

export function canMatchEnd(tile: DominoTile, endValue: number): boolean {
  return tile.a === endValue || tile.b === endValue;
}

export function orientTileForEnd(
  tile: DominoTile,
  end: DominoEnd,
  endValue: number
): DominoTile {
  if (end === "left") {
    // tile.b must touch leftEnd
    return tile.b === endValue
      ? { id: tile.id, a: tile.a, b: tile.b }
      : { id: tile.id, a: tile.b, b: tile.a };
  }
  // end === "right": tile.a must touch rightEnd
  return tile.a === endValue
    ? { id: tile.id, a: tile.a, b: tile.b }
    : { id: tile.id, a: tile.b, b: tile.a };
}

function pickStartingPlayerIndex(
  statePlayers: readonly { id: string }[],
  hands: Record<string, DominoTile[]>
): number {
  let bestIdx = 0;
  let bestDouble = -1;
  let bestSum = -1;
  let bestHigh = -1;

  for (let i = 0; i < statePlayers.length; i++) {
    const hand = hands[statePlayers[i].id];
    for (const t of hand) {
      if (t.a === t.b && t.a > bestDouble) {
        bestDouble = t.a;
        bestIdx = i;
      }
      if (bestDouble === -1) {
        const s = t.a + t.b;
        const h = Math.max(t.a, t.b);
        if (s > bestSum || (s === bestSum && h > bestHigh)) {
          bestSum = s;
          bestHigh = h;
          bestIdx = i;
        }
      }
    }
  }

  return bestIdx;
}

function getPlayableActions(
  hand: readonly DominoTile[],
  chain: readonly DominoTile[]
): Extract<DominoAction, { type: "play" }>[] {
  if (chain.length === 0) {
    return hand.map((t) => ({ type: "play", tileId: t.id, end: "left" }));
  }

  const leftEnd = chain[0].a;
  const rightEnd = chain[chain.length - 1].b;
  const actions: Extract<DominoAction, { type: "play" }>[] = [];

  for (const t of hand) {
    if (canMatchEnd(t, leftEnd)) {
      actions.push({ type: "play", tileId: t.id, end: "left" });
    }
    if (canMatchEnd(t, rightEnd)) {
      actions.push({ type: "play", tileId: t.id, end: "right" });
    }
  }

  return actions;
}

function getStatusText(state: DominoState): string {
  if (state.phase === "finished" && state.result) {
    return state.result.summary;
  }
  const active = state.players[state.currentPlayerIndex];
  return `${active.name}'s turn`;
}

export const engine: GameEngine<
  DominoState,
  DominoView,
  DominoAction,
  DominoConfig
> = {
  slug: "dominoes",

  createInitialState(players, _config, seed = "dominoes-default") {
    const seats = players.slice(0, 4).map((p) => ({ ...p }));
    const deck = shuffleArray(buildDoubleSixDeck(), createRng(nextSeed(seed, "deck")));
    const dealCount = seats.length <= 2 ? 7 : 5;

    const hands: Record<string, DominoTile[]> = {};
    let cursor = 0;
    for (const p of seats) {
      hands[p.id] = deck.slice(cursor, cursor + dealCount).map(cloneTile);
      cursor += dealCount;
    }
    const boneyard = deck.slice(cursor).map(cloneTile);
    const startingIndex = pickStartingPlayerIndex(seats, hands);

    const state: DominoState = {
      slug: "dominoes",
      seed,
      players: seats,
      phase: "playing",
      currentPlayerIndex: startingIndex,
      hands,
      boneyard,
      chain: [],
      consecutivePasses: 0,
      turnNumber: 1,
      lastMove: null,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Dominoes dealt! ${seats[startingIndex].name} plays first.`,
      }),
      makeEvent("shuffle", {
        message: "Shuffled the double-six domino set.",
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished") return [];
    return [state.players[state.currentPlayerIndex].id];
  },

  getLegalActions(state, playerId) {
    if (state.phase === "finished") return [];
    const activeId = state.players[state.currentPlayerIndex].id;
    if (playerId !== activeId) return [];

    const hand = state.hands[playerId] ?? [];
    const plays = getPlayableActions(hand, state.chain);
    if (plays.length > 0) return plays;

    if (state.boneyard.length > 0) {
      return [{ type: "draw" }];
    }

    return [{ type: "pass" }];
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "Game is already finished." };
    }
    if (!action || typeof action !== "object" || typeof action.type !== "string") {
      return { valid: false, reason: "Invalid action." };
    }
    const activeId = state.players[state.currentPlayerIndex].id;
    if (playerId !== activeId) {
      return { valid: false, reason: "It is not your turn." };
    }

    const hand = state.hands[playerId] ?? [];
    const playable = getPlayableActions(hand, state.chain);

    if (action.type === "play") {
      const play = action as { tileId?: unknown; end?: unknown };
      if (typeof play.tileId !== "string") {
        return { valid: false, reason: "Missing tileId." };
      }
      if (play.end !== "left" && play.end !== "right") {
        return { valid: false, reason: "End must be 'left' or 'right'." };
      }
      const tile = hand.find((t) => t.id === play.tileId);
      if (!tile) {
        return { valid: false, reason: "That tile is not in your hand." };
      }
      if (state.chain.length === 0) {
        return { valid: true };
      }
      const endVal =
        play.end === "left"
          ? state.chain[0].a
          : state.chain[state.chain.length - 1].b;
      if (!canMatchEnd(tile, endVal)) {
        return {
          valid: false,
          reason: `Tile ${tile.a}|${tile.b} does not match ${play.end} end (${endVal}).`,
        };
      }
      return { valid: true };
    }

    if (action.type === "draw") {
      if (playable.length > 0) {
        return { valid: false, reason: "You must play a tile when you have a legal move." };
      }
      if (state.boneyard.length === 0) {
        return { valid: false, reason: "The boneyard is empty." };
      }
      return { valid: true };
    }

    if (action.type === "pass") {
      if (playable.length > 0) {
        return { valid: false, reason: "You cannot pass when you have a legal move." };
      }
      if (state.boneyard.length > 0) {
        return { valid: false, reason: "You must draw from the boneyard before passing." };
      }
      return { valid: true };
    }

    return {
      valid: false,
      reason: `Unknown action type: ${(action as { type: string }).type}.`,
    };
  },

  applyAction(state, playerId, action) {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const events: GameEvent[] = [];
    const actor = state.players.find((p) => p.id === playerId)!;

    if (action.type === "draw") {
      const drawn = cloneTile(state.boneyard[0]);
      const nextBoneyard = state.boneyard.slice(1).map(cloneTile);
      const nextHands: Record<string, DominoTile[]> = {};
      for (const p of state.players) {
        nextHands[p.id] =
          p.id === playerId
            ? [...state.hands[p.id].map(cloneTile), drawn]
            : state.hands[p.id].map(cloneTile);
      }

      events.push(
        makeEvent("tile_draw", {
          actorId: playerId,
          message: `${actor.name} drew a tile from the boneyard.`,
          payload: { boneyardCount: nextBoneyard.length },
        })
      );

      const nextState: DominoState = {
        ...state,
        hands: nextHands,
        boneyard: nextBoneyard,
        lastMove: {
          type: "draw",
          playerId,
          turnNumber: state.turnNumber,
        },
      };

      return { state: nextState, events };
    }

    if (action.type === "pass") {
      const nextPasses = state.consecutivePasses + 1;
      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: `${actor.name} passed.`,
        })
      );

      const isBlocked = nextPasses >= state.players.length;
      if (isBlocked) {
        const pipCounts: Record<string, number> = {};
        let minPips = Infinity;
        for (const p of state.players) {
          const pips = handPipSum(state.hands[p.id]);
          pipCounts[p.id] = pips;
          if (pips < minPips) minPips = pips;
        }
        const winners = state.players
          .filter((p) => pipCounts[p.id] === minPips)
          .map((p) => p.id);
        const isDraw = winners.length > 1;

        const scores: Record<string, number> = {};
        const totalPips = Object.values(pipCounts).reduce((a, b) => a + b, 0);
        for (const p of state.players) {
          if (!isDraw && p.id === winners[0]) {
            scores[p.id] = totalPips - pipCounts[p.id];
          } else {
            scores[p.id] = 0;
          }
        }

        const winnerName = state.players.find((p) => p.id === winners[0])?.name ?? "Player";
        const summary = isDraw
          ? `Game blocked! Tied at ${minPips} pips.`
          : `Game blocked! ${winnerName} wins with ${minPips} pips (+${scores[winners[0]]} pts).`;

        const result: GameResult = {
          winners,
          isDraw,
          scores,
          summary,
          details: { blocked: true, pipCounts },
        };

        events.push(
          makeEvent("game_over", {
            actorId: winners[0],
            message: summary,
            payload: { winners, isDraw, scores, pipCounts },
          })
        );

        const nextState: DominoState = {
          ...state,
          phase: "finished",
          consecutivePasses: nextPasses,
          lastMove: { type: "pass", playerId, turnNumber: state.turnNumber },
          result,
        };
        return { state: nextState, events };
      }

      const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
      const nextState: DominoState = {
        ...state,
        currentPlayerIndex: nextIndex,
        consecutivePasses: nextPasses,
        turnNumber: state.turnNumber + 1,
        lastMove: { type: "pass", playerId, turnNumber: state.turnNumber },
      };

      events.push(
        makeEvent("turn_change", {
          actorId: state.players[nextIndex].id,
        })
      );

      return { state: nextState, events };
    }

    // action.type === "play"
    const hand = state.hands[playerId];
    const tile = hand.find((t) => t.id === action.tileId)!;
    const nextChain = state.chain.map(cloneTile);
    let placed: DominoTile;

    if (nextChain.length === 0) {
      placed = cloneTile(tile);
      nextChain.push(placed);
    } else if (action.end === "left") {
      placed = orientTileForEnd(tile, "left", nextChain[0].a);
      nextChain.unshift(placed);
    } else {
      placed = orientTileForEnd(tile, "right", nextChain[nextChain.length - 1].b);
      nextChain.push(placed);
    }

    const nextHands: Record<string, DominoTile[]> = {};
    for (const p of state.players) {
      nextHands[p.id] =
        p.id === playerId
          ? state.hands[p.id].filter((t) => t.id !== tile.id).map(cloneTile)
          : state.hands[p.id].map(cloneTile);
    }

    events.push(
      makeEvent("tile_meld", {
        actorId: playerId,
        message: `${actor.name} played ${placed.a}|${placed.b}${
          state.chain.length > 0 ? ` on the ${action.end}` : ""
        }.`,
        payload: { tile: placed, end: action.end },
      })
    );

    const lastMove = {
      type: "play" as const,
      playerId,
      tile: placed,
      end: action.end,
      turnNumber: state.turnNumber,
    };

    // Check domino out (empty hand)
    if (nextHands[playerId].length === 0) {
      const pipCounts: Record<string, number> = {};
      let opponentPips = 0;
      for (const p of state.players) {
        const pips = handPipSum(nextHands[p.id]);
        pipCounts[p.id] = pips;
        if (p.id !== playerId) opponentPips += pips;
      }
      const scores: Record<string, number> = {};
      for (const p of state.players) {
        scores[p.id] = p.id === playerId ? opponentPips : 0;
      }

      const summary = `${actor.name} dominoed out! (+${opponentPips} pts)`;
      const result: GameResult = {
        winners: [playerId],
        isDraw: false,
        scores,
        summary,
        details: { blocked: false, pipCounts },
      };

      events.push(
        makeEvent("game_over", {
          actorId: playerId,
          message: summary,
          payload: { winners: [playerId], scores, pipCounts },
        })
      );

      const nextState: DominoState = {
        ...state,
        phase: "finished",
        hands: nextHands,
        chain: nextChain,
        consecutivePasses: 0,
        lastMove,
        result,
      };
      return { state: nextState, events };
    }

    const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
    const nextState: DominoState = {
      ...state,
      currentPlayerIndex: nextIndex,
      hands: nextHands,
      chain: nextChain,
      consecutivePasses: 0,
      turnNumber: state.turnNumber + 1,
      lastMove,
    };

    events.push(
      makeEvent("turn_change", {
        actorId: state.players[nextIndex].id,
      })
    );

    return { state: nextState, events };
  },

  sanitizeState(state, viewerId) {
    const isFinished = state.phase === "finished";
    const viewerSeat = viewerId
      ? state.players.find((p) => p.id === viewerId) ?? null
      : null;

    const handCounts: Record<string, number> = {};
    for (const p of state.players) {
      handCounts[p.id] = state.hands[p.id].length;
    }

    const myHand = viewerSeat ? state.hands[viewerSeat.id].map(cloneTile) : [];

    const revealedHands = isFinished
      ? Object.fromEntries(
          state.players.map((p) => [p.id, state.hands[p.id].map(cloneTile)])
        )
      : null;

    const pipCounts = isFinished
      ? Object.fromEntries(
          state.players.map((p) => [p.id, handPipSum(state.hands[p.id])])
        )
      : null;

    const scores = state.result
      ? { ...state.result.scores }
      : Object.fromEntries(state.players.map((p) => [p.id, 0]));

    const leftEnd = state.chain.length > 0 ? state.chain[0].a : null;
    const rightEnd =
      state.chain.length > 0 ? state.chain[state.chain.length - 1].b : null;

    return {
      slug: "dominoes",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: this.getActivePlayerIds(state),
      statusText: getStatusText(state),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result ? { ...state.result } : null,
      chain: state.chain.map(cloneTile),
      leftEnd,
      rightEnd,
      myPlayerId: viewerSeat ? viewerSeat.id : null,
      myHand,
      handCounts,
      boneyardCount: state.boneyard.length,
      consecutivePasses: state.consecutivePasses,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      revealedHands,
      pipCounts,
      scores,
    };
  },

  sanitizeEvent(event) {
    // Draw events contain only boneyardCount, never tile IDs or pips.
    return event;
  },

  getResult(state) {
    return state.result;
  },
};
