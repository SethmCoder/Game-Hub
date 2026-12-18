import { createRng, nextSeed, randomSeed } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  STARTING_DICE,
  type LiarsAction,
  type LiarsBid,
  type LiarsConfig,
  type LiarsReveal,
  type LiarsState,
  type LiarsView,
} from "./types";

const FACE_NAMES: Record<number, string> = {
  1: "1s",
  2: "2s",
  3: "3s",
  4: "4s",
  5: "5s",
  6: "6s",
};

export function formatBid(quantity: number, face: number): string {
  return `${quantity} × ${FACE_NAMES[face] ?? `${face}s`}`;
}

export function isMatchingDie(die: number, face: number): boolean {
  if (face === 1) return die === 1;
  return die === face || die === 1;
}

export function countMatchingInCup(cup: readonly number[], face: number): number {
  let count = 0;
  for (const d of cup) {
    if (isMatchingDie(d, face)) count++;
  }
  return count;
}

export function isBidHigher(
  quantity: number,
  face: number,
  currentBid: LiarsBid | null
): boolean {
  if (!currentBid) return true;
  if (quantity > currentBid.quantity) return true;
  return quantity === currentBid.quantity && face > currentBid.face;
}

export function getTotalDice(diceCounts: Record<string, number>): number {
  let total = 0;
  for (const count of Object.values(diceCounts)) {
    if (count > 0) total += count;
  }
  return total;
}

function getSurvivors(
  players: readonly SeatConfig[],
  diceCounts: Record<string, number>
): SeatConfig[] {
  return players.filter((p) => (diceCounts[p.id] ?? 0) > 0);
}

function findNextSurvivorIndex(
  players: readonly SeatConfig[],
  diceCounts: Record<string, number>,
  fromIndex: number
): number {
  const n = players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    if ((diceCounts[players[idx].id] ?? 0) > 0) return idx;
  }
  return fromIndex;
}

function rollCups(
  players: readonly SeatConfig[],
  diceCounts: Record<string, number>,
  seed: string,
  round: number
): Record<string, number[]> {
  const rng = createRng(nextSeed(seed, `round-${round}`));
  const cups: Record<string, number[]> = {};
  for (const p of players) {
    const count = diceCounts[p.id] ?? 0;
    const cup: number[] = [];
    for (let i = 0; i < count; i++) {
      cup.push(Math.floor(rng() * 6) + 1);
    }
    cup.sort((a, b) => a - b);
    cups[p.id] = cup;
  }
  return cups;
}

function cloneCups(cups: Record<string, number[]>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, dice] of Object.entries(cups)) {
    out[id] = [...dice];
  }
  return out;
}

export const engine: GameEngine<
  LiarsState,
  LiarsView,
  LiarsAction,
  LiarsConfig
> = {
  slug: "liars-dice",

  createInitialState(players, config, seed) {
    const normalized = players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
    const initialSeed = seed ?? randomSeed();
    const startDice =
      typeof config?.startingDice === "number" &&
      Number.isInteger(config.startingDice) &&
      config.startingDice >= 1 &&
      config.startingDice <= 6
        ? config.startingDice
        : STARTING_DICE;

    const diceCounts: Record<string, number> = {};
    for (const p of normalized) {
      diceCounts[p.id] = startDice;
    }

    const cups = rollCups(normalized, diceCounts, initialSeed, 1);
    const starterName = normalized[0]?.name ?? "Player 1";
    const statusText = `Round 1 • ${starterName} makes the opening bid`;

    const state: LiarsState = {
      slug: "liars-dice",
      players: normalized,
      seed: initialSeed,
      phase: "bidding",
      round: 1,
      turnNumber: 0,
      currentPlayerIndex: 0,
      nextStarterId: null,
      diceCounts,
      cups,
      currentBid: null,
      bidHistory: [],
      lastReveal: null,
      statusText,
      result: null,
    };

    return {
      state,
      events: [
        makeEvent("game_start", { message: statusText }),
        makeEvent("dice_roll", { message: "All players shake their cups." }),
      ],
    };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished") return [];
    if (state.phase === "round_end") {
      return getSurvivors(state.players, state.diceCounts).map((p) => p.id);
    }
    const current = state.players[state.currentPlayerIndex];
    return current && (state.diceCounts[current.id] ?? 0) > 0 ? [current.id] : [];
  },

  getLegalActions(state, playerId) {
    if (state.phase === "finished") return [];

    if (state.phase === "round_end") {
      if ((state.diceCounts[playerId] ?? 0) > 0) {
        return [{ type: "next_round" }];
      }
      return [];
    }

    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) return [];

    const actions: LiarsAction[] = [];
    if (state.currentBid !== null) {
      actions.push({ type: "call_liar" });
    }

    const totalDice = getTotalDice(state.diceCounts);
    for (let quantity = 1; quantity <= totalDice; quantity++) {
      for (let face = 1; face <= 6; face++) {
        if (isBidHigher(quantity, face, state.currentBid)) {
          actions.push({ type: "bid", quantity, face });
        }
      }
    }

    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "Game has already ended." };
    }

    if (state.phase === "round_end") {
      if (action.type !== "next_round") {
        return { valid: false, reason: "Start the next round to continue." };
      }
      if ((state.diceCounts[playerId] ?? 0) <= 0) {
        return { valid: false, reason: "Eliminated players cannot advance the round." };
      }
      return { valid: true };
    }

    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (action.type === "call_liar") {
      if (state.currentBid === null) {
        return { valid: false, reason: "You cannot call Liar before an opening bid." };
      }
      return { valid: true };
    }

    if (action.type === "bid") {
      const totalDice = getTotalDice(state.diceCounts);
      if (
        typeof action.quantity !== "number" ||
        !Number.isInteger(action.quantity) ||
        action.quantity < 1 ||
        action.quantity > totalDice
      ) {
        return { valid: false, reason: `Quantity must be between 1 and ${totalDice}.` };
      }
      if (
        typeof action.face !== "number" ||
        !Number.isInteger(action.face) ||
        action.face < 1 ||
        action.face > 6
      ) {
        return { valid: false, reason: "Face value must be between 1 and 6." };
      }
      if (!isBidHigher(action.quantity, action.face, state.currentBid)) {
        return { valid: false, reason: "Your bid must be strictly higher than the current bid." };
      }
      return { valid: true };
    }

    return { valid: false, reason: "Unknown action." };
  },

  applyAction(state, playerId, action) {
    const events: GameEvent[] = [];

    if (action.type === "next_round") {
      const nextRound = state.round + 1;
      const cups = rollCups(state.players, state.diceCounts, state.seed, nextRound);
      let starterIdx = state.players.findIndex(
        (p) => p.id === state.nextStarterId && (state.diceCounts[p.id] ?? 0) > 0
      );
      if (starterIdx === -1) {
        starterIdx = state.players.findIndex((p) => (state.diceCounts[p.id] ?? 0) > 0);
      }
      const starter = state.players[starterIdx];
      const statusText = `Round ${nextRound} • ${starter.name} makes the opening bid`;

      events.push(
        makeEvent("dice_roll", {
          actorId: playerId,
          message: `Round ${nextRound}: dice rolled!`,
        })
      );

      return {
        state: {
          ...state,
          phase: "bidding",
          round: nextRound,
          turnNumber: state.turnNumber + 1,
          currentPlayerIndex: starterIdx,
          nextStarterId: null,
          cups,
          currentBid: null,
          bidHistory: [],
          lastReveal: null,
          statusText,
        },
        events,
      };
    }

    const actor = state.players[state.currentPlayerIndex];

    if (action.type === "bid") {
      const bid: LiarsBid = {
        playerId,
        quantity: action.quantity,
        face: action.face,
      };
      const nextIdx = findNextSurvivorIndex(
        state.players,
        state.diceCounts,
        state.currentPlayerIndex
      );
      const nextPlayer = state.players[nextIdx];
      const bidLabel = formatBid(bid.quantity, bid.face);
      const statusText = `${actor.name} bid ${bidLabel} • ${nextPlayer.name}'s turn`;

      events.push(
        makeEvent("turn_change", {
          actorId: playerId,
          message: `${actor.name} bid ${bidLabel}`,
          payload: { quantity: bid.quantity, face: bid.face },
        })
      );

      return {
        state: {
          ...state,
          turnNumber: state.turnNumber + 1,
          currentPlayerIndex: nextIdx,
          currentBid: bid,
          bidHistory: [...state.bidHistory, bid],
          statusText,
        },
        events,
      };
    }

    // call_liar
    const bid = state.currentBid!;
    const matchingByPlayer: Record<string, number> = {};
    let actualCount = 0;

    for (const p of state.players) {
      const cup = state.cups[p.id] ?? [];
      const matches = countMatchingInCup(cup, bid.face);
      matchingByPlayer[p.id] = matches;
      actualCount += matches;
    }

    const bidderLied = actualCount < bid.quantity;
    const loserId = bidderLied ? bid.playerId : playerId;
    const nextCounts: Record<string, number> = {
      ...state.diceCounts,
      [loserId]: Math.max(0, (state.diceCounts[loserId] ?? 0) - 1),
    };
    const eliminatedId = nextCounts[loserId] === 0 ? loserId : null;

    const reveal: LiarsReveal = {
      bid,
      callerId: playerId,
      actualCount,
      matchingByPlayer,
      bidderLied,
      loserId,
      eliminatedId,
      revealedCups: cloneCups(state.cups),
    };

    const loserName = state.players.find((p) => p.id === loserId)?.name ?? "Player";
    const bidderName = state.players.find((p) => p.id === bid.playerId)?.name ?? "Player";
    const bidLabel = formatBid(bid.quantity, bid.face);

    const survivors = getSurvivors(state.players, nextCounts);

    events.push(
      makeEvent("round_end", {
        actorId: playerId,
        targetId: loserId,
        message: bidderLied
          ? `${actor.name} called Liar on ${bidderName}! Only ${actualCount} of ${bidLabel} — ${loserName} loses a die.`
          : `${actor.name} called Liar on ${bidderName}, but ${actualCount} matched ${bidLabel} — ${loserName} loses a die.`,
        payload: { actualCount, bidderLied, loserId },
      })
    );

    if (survivors.length <= 1) {
      const winner = survivors[0] ?? actor;
      const scores: Record<string, number> = {};
      for (const p of state.players) {
        scores[p.id] = nextCounts[p.id] ?? 0;
      }
      const summary = `${winner.name} is the last player standing with ${scores[winner.id]} ${scores[winner.id] === 1 ? "die" : "dice"}!`;
      const result: GameResult = {
        winners: [winner.id],
        isDraw: false,
        scores,
        summary,
      };
      events.push(
        makeEvent("game_over", {
          actorId: winner.id,
          message: summary,
        })
      );

      return {
        state: {
          ...state,
          phase: "finished",
          turnNumber: state.turnNumber + 1,
          diceCounts: nextCounts,
          lastReveal: reveal,
          statusText: summary,
          result,
        },
        events,
      };
    }

    const loserIdx = state.players.findIndex((p) => p.id === loserId);
    const nextStarterIdx =
      nextCounts[loserId] > 0
        ? loserIdx
        : findNextSurvivorIndex(state.players, nextCounts, loserIdx);
    const nextStarterId = state.players[nextStarterIdx].id;

    const statusText = eliminatedId
      ? `${actualCount} matched ${bidLabel} • ${loserName} is eliminated!`
      : `${actualCount} matched ${bidLabel} • ${loserName} loses a die`;

    return {
      state: {
        ...state,
        phase: "round_end",
        turnNumber: state.turnNumber + 1,
        diceCounts: nextCounts,
        nextStarterId,
        lastReveal: reveal,
        statusText,
      },
      events,
    };
  },

  sanitizeState(state, viewerId) {
    const isRevealed = state.phase === "round_end" || state.phase === "finished";
    const myDice = viewerId && state.cups[viewerId] ? [...state.cups[viewerId]] : [];
    const diceCounts: Record<string, number> = { ...state.diceCounts };
    const totalDiceInPlay = getTotalDice(diceCounts);

    return {
      slug: "liars-dice",
      players: state.players,
      currentPlayerIds:
        state.phase === "finished"
          ? []
          : state.phase === "round_end"
            ? getSurvivors(state.players, state.diceCounts).map((p) => p.id)
            : state.players[state.currentPlayerIndex]
              ? [state.players[state.currentPlayerIndex].id]
              : [],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores: diceCounts,
      round: state.round,
      currentPlayerIndex: state.currentPlayerIndex,
      diceCounts,
      totalDiceInPlay,
      myDice,
      revealedCups: isRevealed && state.lastReveal ? cloneCups(state.lastReveal.revealedCups) : null,
      currentBid: state.currentBid,
      bidHistory: state.bidHistory,
      lastReveal: isRevealed ? state.lastReveal : null,
    };
  },

  getResult(state) {
    return state.result;
  },
};
