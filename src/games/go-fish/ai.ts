import type { Rank } from "@/lib/game-engine/cards";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import type {
  GoFishAction,
  GoFishAskAction,
  GoFishAskLog,
  GoFishView,
} from "./types";

interface PlayerRankBelief {
  /** Minimum number of cards of this rank confirmed to be in the player's hand. */
  minKnown: number;
  /** Draw count of this player when they were last proven to hold 0 of this rank, or null. */
  deniedAtDrawCount: number | null;
  /** Most recent log id where this player was confirmed to hold this rank. */
  lastConfirmedId: number;
}

type BeliefTable = Map<string, Map<Rank, PlayerRankBelief>>;

function getOrCreateBelief(
  table: BeliefTable,
  playerId: string,
  rank: Rank
): PlayerRankBelief {
  let byRank = table.get(playerId);
  if (!byRank) {
    byRank = new Map<Rank, PlayerRankBelief>();
    table.set(playerId, byRank);
  }
  let belief = byRank.get(rank);
  if (!belief) {
    belief = {
      minKnown: 0,
      deniedAtDrawCount: null,
      lastConfirmedId: -1,
    };
    byRank.set(rank, belief);
  }
  return belief;
}

function clearRankBeliefs(table: BeliefTable, rank: Rank): void {
  for (const byRank of table.values()) {
    byRank.delete(rank);
  }
}

function buildBeliefs(
  history: readonly GoFishAskLog[],
  bookedRanks: ReadonlySet<Rank>,
  currentHandCounts: ReadonlyMap<string, number>,
  currentDrawCounts: ReadonlyMap<string, number>,
  trackExactCounts: boolean
): BeliefTable {
  const table: BeliefTable = new Map();

  // Track running draw counts from the logs in case targetDrawCountAtAsk is equal across turns
  const seenDraws = new Map<string, number>();

  for (const entry of history) {
    const {
      id,
      askerId,
      targetId,
      rank,
      gotCount,
      drewCard,
      drewMatch,
      booksCompleted,
      targetDrawCountAtAsk,
      askerDrawCountAfter,
    } = entry;

    seenDraws.set(targetId, targetDrawCountAtAsk);

    const askerBelief = getOrCreateBelief(table, askerId, rank);
    const targetBelief = getOrCreateBelief(table, targetId, rank);

    // Asking proves the asker held at least 1 card of `rank` before the ask.
    if (trackExactCounts) {
      askerBelief.minKnown = Math.max(askerBelief.minKnown, 1);
    } else {
      askerBelief.minKnown = 1;
    }
    askerBelief.deniedAtDrawCount = null;
    askerBelief.lastConfirmedId = id;

    if (gotCount > 0) {
      if (trackExactCounts) {
        askerBelief.minKnown += gotCount;
      }
      // Target surrendered all copies of `rank`
      targetBelief.minKnown = 0;
      targetBelief.deniedAtDrawCount = targetDrawCountAtAsk;
      targetBelief.lastConfirmedId = -1;
    } else {
      // Target had none of `rank`
      targetBelief.minKnown = 0;
      targetBelief.deniedAtDrawCount = targetDrawCountAtAsk;
      targetBelief.lastConfirmedId = -1;

      if (drewCard && drewMatch && trackExactCounts) {
        askerBelief.minKnown += 1;
      }
    }

    seenDraws.set(askerId, askerDrawCountAfter);

    // Any book completed during this ask removes all 4 copies from play
    for (const completedRank of booksCompleted) {
      clearRankBeliefs(table, completedRank);
    }
  }

  // Ensure all currently completed books are cleared and clamp to current hand counts
  for (const rank of bookedRanks) {
    clearRankBeliefs(table, rank);
  }

  for (const [pid, byRank] of table.entries()) {
    const handCount = currentHandCounts.get(pid) ?? 0;
    const currentDraws = currentDrawCounts.get(pid) ?? seenDraws.get(pid) ?? 0;
    if (handCount === 0) {
      for (const belief of byRank.values()) {
        belief.minKnown = 0;
        belief.deniedAtDrawCount = currentDraws;
      }
      continue;
    }
    for (const belief of byRank.values()) {
      if (belief.minKnown > handCount) {
        belief.minKnown = handCount;
      }
    }
  }

  return table;
}

function isAskAction(action: GoFishAction): action is GoFishAskAction {
  return action.type === "ask";
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function chooseEasy(
  askActions: readonly GoFishAskAction[],
  beliefs: BeliefTable
): GoFishAskAction {
  // Easy mostly picks randomly, occasionally remembering the single last ask
  if (Math.random() < 0.72) {
    return pickRandom(askActions);
  }

  const remembered = askActions.filter((action) => {
    const belief = beliefs.get(action.targetId)?.get(action.rank);
    return belief !== undefined && belief.minKnown > 0;
  });

  return remembered.length > 0 ? pickRandom(remembered) : pickRandom(askActions);
}

function chooseMedium(
  askActions: readonly GoFishAskAction[],
  beliefs: BeliefTable,
  myRankCounts: ReadonlyMap<Rank, number>,
  handCounts: ReadonlyMap<string, number>,
  drawCounts: ReadonlyMap<string, number>
): GoFishAskAction {
  let bestScore = -Infinity;
  let bestAction = askActions[0];

  for (const action of askActions) {
    const { targetId, rank } = action;
    const myCount = myRankCounts.get(rank) ?? 1;
    const belief = beliefs.get(targetId)?.get(rank);
    const targetDraws = drawCounts.get(targetId) ?? 0;
    const targetHandCount = handCounts.get(targetId) ?? 0;

    let score = Math.random() * 3.0;

    // Favor ranks the AI holds 2+ of
    if (myCount >= 3) {
      score += 11;
    } else if (myCount === 2) {
      score += 5.5;
    }

    if (belief && belief.minKnown > 0) {
      score += 16 + belief.minKnown * 2;
    } else if (belief && belief.deniedAtDrawCount !== null) {
      const drawsSince = Math.max(0, targetDraws - belief.deniedAtDrawCount);
      if (drawsSince === 0) {
        score -= 10;
      } else if (drawsSince === 1) {
        score -= 4;
      } else if (drawsSince === 2) {
        score -= 1.5;
      }
    }

    // Slight preference for opponents with larger hands when guessing
    score += Math.min(targetHandCount, 10) * 0.45;

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

function chooseHard(
  askActions: readonly GoFishAskAction[],
  beliefs: BeliefTable,
  myRankCounts: ReadonlyMap<Rank, number>,
  handCounts: ReadonlyMap<string, number>,
  drawCounts: ReadonlyMap<string, number>,
  pondCount: number
): GoFishAskAction {
  const uniqueTargets = new Set(askActions.map((a) => a.targetId));

  let bestScore = -Infinity;
  let bestAction = askActions[0];

  for (const action of askActions) {
    const { targetId, rank } = action;
    const myCount = myRankCounts.get(rank) ?? 1;
    const neededForBook = Math.max(0, 4 - myCount);
    const belief = beliefs.get(targetId)?.get(rank);
    const targetDraws = drawCounts.get(targetId) ?? 0;
    const targetHandCount = handCounts.get(targetId) ?? 0;

    let score = Math.random() * 0.75;

    const isConfirmed = belief !== undefined && belief.minKnown > 0;
    const deniedDrawsSince =
      belief && belief.deniedAtDrawCount !== null
        ? Math.max(0, targetDraws - belief.deniedAtDrawCount)
        : null;

    if (isConfirmed && belief) {
      // Confirmed hit!
      if (myCount + belief.minKnown >= 4) {
        // Immediate guaranteed book completion
        score += 140 + (myCount === 3 ? 10 : 0);
      } else {
        score += 55 + belief.minKnown * 18 + myCount * 12;
      }
      // Slight tie-breaker preferring more recent confirmations
      score += Math.min(belief.lastConfirmedId, 200) * 0.01;
    } else if (deniedDrawsSince === 0) {
      // Proven NOT to hold this rank (unless another card was somehow transferred without a log, which can't happen)
      score -= 80;
    } else {
      // Check if we can deduce this opponent MUST hold a copy by elimination
      let otherPossibleHolders = 0;
      for (const otherId of uniqueTargets) {
        if (otherId === targetId) continue;
        const otherBelief = beliefs.get(otherId)?.get(rank);
        const otherDraws = drawCounts.get(otherId) ?? 0;
        const otherImpossible =
          otherBelief !== undefined &&
          otherBelief.minKnown === 0 &&
          otherBelief.deniedAtDrawCount !== null &&
          otherDraws - otherBelief.deniedAtDrawCount === 0;
        if (!otherImpossible) {
          otherPossibleHolders++;
        }
      }

      if (pondCount === 0 && otherPossibleHolders === 0) {
        // All remaining copies of this rank are strictly in target's hand
        score += myCount === 3 ? 135 : 95 + myCount * 10;
      } else if (otherPossibleHolders === 0 && myCount === 3) {
        // The last missing card is either in target's hand or in the pond
        const hitChance =
          targetHandCount / Math.max(1, targetHandCount + pondCount);
        score += 24 + hitChance * 25;
      } else {
        // Unknown target — evaluate set progression and denial staleness
        if (myCount === 3) {
          score += 12;
        } else if (myCount === 2) {
          score += 7;
        } else {
          score += 3;
        }

        if (deniedDrawsSince !== null) {
          // Discount targets who denied recently and haven't drawn much
          const penalty = Math.max(0, 14 - deniedDrawsSince * 3.5);
          score -= penalty;
        }

        // Probability proxy: more missing cards and larger opponent hand = higher odds
        score += Math.min(targetHandCount, 12) * 0.8 + neededForBook * 0.9;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

function chooseByDifficulty(
  difficulty: AIDifficulty,
  view: GoFishView,
  playerId: string,
  askActions: readonly GoFishAskAction[]
): GoFishAskAction {
  const myRankCounts = new Map<Rank, number>();
  for (const card of view.myHand) {
    myRankCounts.set(card.rank, (myRankCounts.get(card.rank) ?? 0) + 1);
  }

  const bookedRanks = new Set<Rank>();
  for (const ranks of Object.values(view.books)) {
    for (const rank of ranks) {
      bookedRanks.add(rank);
    }
  }

  const handCounts = new Map<string, number>();
  const drawCounts = new Map<string, number>();
  for (const player of view.players) {
    if (player.id === playerId) continue;
    handCounts.set(player.id, player.handCount);
    drawCounts.set(player.id, player.drawCount);
  }

  if (difficulty === "easy") {
    const recent = view.askHistory.slice(-1);
    const beliefs = buildBeliefs(recent, bookedRanks, handCounts, drawCounts, false);
    return chooseEasy(askActions, beliefs);
  }

  if (difficulty === "medium") {
    const recent = view.askHistory.slice(-6);
    const beliefs = buildBeliefs(recent, bookedRanks, handCounts, drawCounts, false);
    return chooseMedium(askActions, beliefs, myRankCounts, handCounts, drawCounts);
  }

  const beliefs = buildBeliefs(
    view.askHistory,
    bookedRanks,
    handCounts,
    drawCounts,
    true
  );
  return chooseHard(
    askActions,
    beliefs,
    myRankCounts,
    handCounts,
    drawCounts,
    view.pondCount
  );
}

export const ai: GameAI<GoFishView, GoFishAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("Go Fish AI has no legal actions available.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const askActions = legalActions.filter(isAskAction);
    if (askActions.length === 0) {
      return legalActions[0];
    }

    return chooseByDifficulty(difficulty, view, playerId, askActions);
  },
};
