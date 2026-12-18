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
  ALL_CATEGORIES,
  CATEGORY_META,
  DICE_COUNT,
  LOWER_CATEGORIES,
  MAX_ROLLS_PER_TURN,
  TOTAL_ROUNDS,
  UPPER_BONUS_POINTS,
  UPPER_BONUS_THRESHOLD,
  UPPER_CATEGORIES,
  YAHTZEE_BONUS_POINTS,
  type Scorecard,
  type ScorecardTotals,
  type YahtzeeAction,
  type YahtzeeCategory,
  type YahtzeeConfig,
  type YahtzeeState,
  type YahtzeeView,
} from "./types";

const CATEGORY_SET = new Set<string>(ALL_CATEGORIES);

function createEmptyScorecard(): Scorecard {
  return {
    ones: null,
    twos: null,
    threes: null,
    fours: null,
    fives: null,
    sixes: null,
    three_kind: null,
    four_kind: null,
    full_house: null,
    small_straight: null,
    large_straight: null,
    yahtzee: null,
    chance: null,
  };
}

export function getDiceCounts(dice: readonly number[]): [number, number, number, number, number, number, number] {
  const counts: [number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) {
    if (d >= 1 && d <= 6) counts[d]++;
  }
  return counts;
}

export function isYahtzeeDice(dice: readonly number[]): boolean {
  if (dice.length !== DICE_COUNT) return false;
  const first = dice[0];
  return first >= 1 && first <= 6 && dice.every((d) => d === first);
}

export function scoreCategory(
  dice: readonly number[],
  category: YahtzeeCategory,
  isBonusYahtzee = false
): number {
  const counts = getDiceCounts(dice);
  const sum = dice.reduce((acc, d) => acc + d, 0);

  switch (category) {
    case "ones":
      return counts[1] * 1;
    case "twos":
      return counts[2] * 2;
    case "threes":
      return counts[3] * 3;
    case "fours":
      return counts[4] * 4;
    case "fives":
      return counts[5] * 5;
    case "sixes":
      return counts[6] * 6;
    case "three_kind":
      return counts.some((c) => c >= 3) ? sum : 0;
    case "four_kind":
      return counts.some((c) => c >= 4) ? sum : 0;
    case "full_house": {
      if (isBonusYahtzee) return 25;
      const hasThree = counts.some((c) => c === 3);
      const hasTwo = counts.some((c) => c === 2);
      return hasThree && hasTwo ? 25 : 0;
    }
    case "small_straight": {
      if (isBonusYahtzee) return 30;
      const runs = [
        [1, 2, 3, 4],
        [2, 3, 4, 5],
        [3, 4, 5, 6],
      ];
      return runs.some((run) => run.every((v) => counts[v] >= 1)) ? 30 : 0;
    }
    case "large_straight": {
      if (isBonusYahtzee) return 40;
      const low = [1, 2, 3, 4, 5].every((v) => counts[v] >= 1);
      const high = [2, 3, 4, 5, 6].every((v) => counts[v] >= 1);
      return low || high ? 40 : 0;
    }
    case "yahtzee":
      return isYahtzeeDice(dice) ? 50 : 0;
    case "chance":
      return sum;
  }
}

export function computeCardTotals(card: Scorecard, bonusCount: number): ScorecardTotals {
  let upperSubtotal = 0;
  let filledCount = 0;
  for (const cat of UPPER_CATEGORIES) {
    const val = card[cat];
    if (val !== null) {
      upperSubtotal += val;
      filledCount++;
    }
  }
  const upperBonus = upperSubtotal >= UPPER_BONUS_THRESHOLD ? UPPER_BONUS_POINTS : 0;
  const upperTotal = upperSubtotal + upperBonus;

  let lowerSubtotal = 0;
  for (const cat of LOWER_CATEGORIES) {
    const val = card[cat];
    if (val !== null) {
      lowerSubtotal += val;
      filledCount++;
    }
  }
  const yahtzeeBonus = bonusCount * YAHTZEE_BONUS_POINTS;
  const lowerTotal = lowerSubtotal + yahtzeeBonus;

  return {
    upperSubtotal,
    upperBonus,
    upperTotal,
    lowerSubtotal,
    yahtzeeBonus,
    lowerTotal,
    grandTotal: upperTotal + lowerTotal,
    filledCount,
  };
}

function computeAllTotals(
  players: readonly SeatConfig[],
  scorecards: Record<string, Scorecard>,
  yahtzeeBonuses: Record<string, number>
): Record<string, ScorecardTotals> {
  const totals: Record<string, ScorecardTotals> = {};
  for (const p of players) {
    totals[p.id] = computeCardTotals(scorecards[p.id], yahtzeeBonuses[p.id] ?? 0);
  }
  return totals;
}

function buildResult(
  players: readonly SeatConfig[],
  totals: Record<string, ScorecardTotals>
): GameResult {
  const scores: Record<string, number> = {};
  let best = -1;
  for (const p of players) {
    const total = totals[p.id]?.grandTotal ?? 0;
    scores[p.id] = total;
    if (total > best) best = total;
  }
  const winners = players.filter((p) => scores[p.id] === best).map((p) => p.id);
  const isDraw = players.length > 1 && winners.length > 1;

  let summary: string;
  if (players.length === 1) {
    summary = `Final score: ${best} points`;
  } else if (isDraw) {
    const names = winners
      .map((id) => players.find((p) => p.id === id)?.name ?? "Player")
      .join(" & ");
    summary = `Tied at ${best} points between ${names}!`;
  } else {
    const winnerName = players.find((p) => p.id === winners[0])?.name ?? "Player";
    summary = `${winnerName} wins with ${best} points!`;
  }

  return {
    winners,
    isDraw,
    scores,
    summary,
  };
}

function rollDiceTuple(
  seed: string,
  rollCounter: number,
  currentDice: readonly number[],
  held: readonly boolean[],
  rollAll: boolean
): [number, number, number, number, number] {
  const rng = createRng(nextSeed(seed, `roll-${rollCounter}`));
  const next: number[] = [];
  for (let i = 0; i < DICE_COUNT; i++) {
    if (!rollAll && held[i]) {
      next.push(currentDice[i]);
    } else {
      next.push(Math.floor(rng() * 6) + 1);
    }
  }
  return [next[0], next[1], next[2], next[3], next[4]];
}

export const engine: GameEngine<
  YahtzeeState,
  YahtzeeView,
  YahtzeeAction,
  YahtzeeConfig
> = {
  slug: "yahtzee",

  createInitialState(players, _config, seed) {
    const normalized = players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
    const initialSeed = seed ?? randomSeed();
    const scorecards: Record<string, Scorecard> = {};
    const yahtzeeBonuses: Record<string, number> = {};

    for (const p of normalized) {
      scorecards[p.id] = createEmptyScorecard();
      yahtzeeBonuses[p.id] = 0;
    }

    const firstName = normalized[0]?.name ?? "Player 1";
    const statusText = `Round 1/${TOTAL_ROUNDS} • ${firstName}'s turn — roll the dice`;

    const state: YahtzeeState = {
      slug: "yahtzee",
      players: normalized,
      seed: initialSeed,
      rollCounter: 0,
      phase: "playing",
      round: 1,
      currentPlayerIndex: 0,
      turnNumber: 0,
      dice: [1, 2, 3, 4, 5],
      held: [false, false, false, false, false],
      rollsLeft: MAX_ROLLS_PER_TURN,
      scorecards,
      yahtzeeBonuses,
      lastScored: null,
      statusText,
      result: null,
    };

    return {
      state,
      events: [makeEvent("game_start", { message: statusText })],
    };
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

    const actions: YahtzeeAction[] = [];

    if (state.rollsLeft > 0) {
      actions.push({ type: "roll" });
    }

    if (state.rollsLeft < MAX_ROLLS_PER_TURN && state.rollsLeft > 0) {
      for (let i = 0; i < DICE_COUNT; i++) {
        actions.push({ type: "toggle_hold", index: i });
      }
    }

    if (state.rollsLeft < MAX_ROLLS_PER_TURN) {
      const card = state.scorecards[playerId];
      for (const cat of ALL_CATEGORIES) {
        if (card[cat] === null) {
          actions.push({ type: "score", category: cat });
        }
      }
    }

    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "Game is already finished." };
    }
    const current = state.players[state.currentPlayerIndex];
    if (!current || current.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (action.type === "roll") {
      if (state.rollsLeft <= 0) {
        return { valid: false, reason: "No rolls remaining this turn." };
      }
      return { valid: true };
    }

    if (action.type === "toggle_hold") {
      if (state.rollsLeft >= MAX_ROLLS_PER_TURN || state.rollsLeft <= 0) {
        return { valid: false, reason: "You can only hold dice between rolls." };
      }
      if (
        typeof action.index !== "number" ||
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index >= DICE_COUNT
      ) {
        return { valid: false, reason: "Invalid die index." };
      }
      return { valid: true };
    }

    if (action.type === "score") {
      if (state.rollsLeft >= MAX_ROLLS_PER_TURN) {
        return { valid: false, reason: "Roll at least once before scoring." };
      }
      if (typeof action.category !== "string" || !CATEGORY_SET.has(action.category)) {
        return { valid: false, reason: "Unknown scoring category." };
      }
      const card = state.scorecards[playerId];
      if (card[action.category as YahtzeeCategory] !== null) {
        return { valid: false, reason: "That category is already scored." };
      }
      return { valid: true };
    }

    return { valid: false, reason: "Unknown action." };
  },

  applyAction(state, playerId, action) {
    const current = state.players[state.currentPlayerIndex];
    const events: GameEvent[] = [];

    if (action.type === "roll") {
      const rollAll = state.rollsLeft === MAX_ROLLS_PER_TURN;
      const nextRollCounter = state.rollCounter + 1;
      const nextDice = rollDiceTuple(state.seed, nextRollCounter, state.dice, state.held, rollAll);
      const nextHeld: [boolean, boolean, boolean, boolean, boolean] = rollAll
        ? [false, false, false, false, false]
        : [...state.held];
      const nextRollsLeft = state.rollsLeft - 1;
      const yahtzeeHit = isYahtzeeDice(nextDice);

      const statusText = yahtzeeHit
        ? `YAHTZEE! ${current.name} rolled five ${nextDice[0]}s!`
        : nextRollsLeft > 0
          ? `Round ${state.round}/${TOTAL_ROUNDS} • ${current.name} rolled (${nextRollsLeft} left)`
          : `Round ${state.round}/${TOTAL_ROUNDS} • ${current.name}, choose a category`;

      events.push(
        makeEvent("dice_roll", {
          actorId: playerId,
          message: yahtzeeHit
            ? `${current.name} rolled a YAHTZEE (${nextDice[0]}s)!`
            : `${current.name} rolled ${nextDice.join(", ")}`,
          payload: { dice: nextDice, rollsLeft: nextRollsLeft },
        })
      );

      return {
        state: {
          ...state,
          rollCounter: nextRollCounter,
          turnNumber: state.turnNumber + 1,
          dice: nextDice,
          held: nextHeld,
          rollsLeft: nextRollsLeft,
          statusText,
        },
        events,
      };
    }

    if (action.type === "toggle_hold") {
      const nextHeld: [boolean, boolean, boolean, boolean, boolean] = [...state.held];
      nextHeld[action.index] = !nextHeld[action.index];
      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: nextHeld[action.index]
            ? `${current.name} held die ${action.index + 1}`
            : `${current.name} released die ${action.index + 1}`,
        })
      );
      return {
        state: {
          ...state,
          turnNumber: state.turnNumber + 1,
          held: nextHeld,
        },
        events,
      };
    }

    // Score action
    const category = action.category;
    const prevCard = state.scorecards[playerId];
    const bonusAwarded =
      isYahtzeeDice(state.dice) && prevCard.yahtzee === 50;
    const points = scoreCategory(state.dice, category, bonusAwarded);

    const nextCard: Scorecard = {
      ...prevCard,
      [category]: points,
    };
    const nextScorecards: Record<string, Scorecard> = {
      ...state.scorecards,
      [playerId]: nextCard,
    };
    const nextBonuses: Record<string, number> = {
      ...state.yahtzeeBonuses,
      [playerId]: (state.yahtzeeBonuses[playerId] ?? 0) + (bonusAwarded ? 1 : 0),
    };

    const catLabel = CATEGORY_META[category].label;
    events.push(
      makeEvent("turn_change", {
        actorId: playerId,
        message: bonusAwarded
          ? `${current.name} scored ${points} in ${catLabel} (+${YAHTZEE_BONUS_POINTS} Yahtzee bonus!)`
          : `${current.name} scored ${points} in ${catLabel}`,
        payload: { category, points, bonusAwarded },
      })
    );

    const allTotals = computeAllTotals(state.players, nextScorecards, nextBonuses);
    const allDone = state.players.every((p) => allTotals[p.id].filledCount === TOTAL_ROUNDS);

    const lastScored = {
      playerId,
      category,
      points,
      bonusAwarded,
    };

    if (allDone) {
      const result = buildResult(state.players, allTotals);
      events.push(
        makeEvent("game_over", {
          actorId: result.winners[0] ?? null,
          message: result.summary,
        })
      );
      return {
        state: {
          ...state,
          phase: "finished",
          turnNumber: state.turnNumber + 1,
          held: [false, false, false, false, false],
          rollsLeft: 0,
          scorecards: nextScorecards,
          yahtzeeBonuses: nextBonuses,
          lastScored,
          statusText: result.summary,
          result,
        },
        events,
      };
    }

    const nextPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
    const nextRound = nextPlayerIndex === 0 ? state.round + 1 : state.round;
    const nextPlayer = state.players[nextPlayerIndex];
    const statusText = `Round ${nextRound}/${TOTAL_ROUNDS} • ${nextPlayer.name}'s turn — roll the dice`;

    return {
      state: {
        ...state,
        round: nextRound,
        currentPlayerIndex: nextPlayerIndex,
        turnNumber: state.turnNumber + 1,
        held: [false, false, false, false, false],
        rollsLeft: MAX_ROLLS_PER_TURN,
        scorecards: nextScorecards,
        yahtzeeBonuses: nextBonuses,
        lastScored,
        statusText,
      },
      events,
    };
  },

  sanitizeState(state) {
    const totals = computeAllTotals(state.players, state.scorecards, state.yahtzeeBonuses);
    const scores: Record<string, number> = {};
    for (const p of state.players) {
      scores[p.id] = totals[p.id].grandTotal;
    }

    return {
      slug: "yahtzee",
      players: state.players,
      currentPlayerIds:
        state.phase === "finished"
          ? []
          : state.players[state.currentPlayerIndex]
            ? [state.players[state.currentPlayerIndex].id]
            : [],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores,
      round: state.round,
      totalRounds: TOTAL_ROUNDS,
      currentPlayerIndex: state.currentPlayerIndex,
      rollCounter: state.rollCounter,
      dice: [...state.dice],
      held: [...state.held],
      rollsLeft: state.rollsLeft,
      scorecards: state.scorecards,
      yahtzeeBonuses: state.yahtzeeBonuses,
      totals,
      lastScored: state.lastScored,
    };
  },

  getResult(state) {
    return state.result;
  },
};
