import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { getDiceCounts, isYahtzeeDice, scoreCategory } from "./engine";
import {
  ALL_CATEGORIES,
  MAX_ROLLS_PER_TURN,
  UPPER_CATEGORIES,
  type Scorecard,
  type YahtzeeAction,
  type YahtzeeCategory,
  type YahtzeeView,
} from "./types";

const BASELINE_EXPECTED: Record<YahtzeeCategory, number> = {
  ones: 2.5,
  twos: 5,
  threes: 8,
  fours: 11,
  fives: 14,
  sixes: 17,
  three_kind: 19,
  four_kind: 18,
  full_house: 22,
  small_straight: 25,
  large_straight: 30,
  yahtzee: 28,
  chance: 22,
};

const DUMP_PRIORITY: YahtzeeCategory[] = [
  "ones",
  "twos",
  "yahtzee",
  "large_straight",
  "four_kind",
  "threes",
  "small_straight",
  "full_house",
  "three_kind",
  "fours",
  "fives",
  "sixes",
  "chance",
];

function upperCategoryForFace(face: number): YahtzeeCategory {
  return UPPER_CATEGORIES[face - 1];
}

function holdMatchingRun(
  dice: readonly number[],
  run: readonly number[]
): [boolean, boolean, boolean, boolean, boolean] {
  const held: [boolean, boolean, boolean, boolean, boolean] = [false, false, false, false, false];
  const needed = new Set(run);
  for (let i = 0; i < 5; i++) {
    if (needed.has(dice[i])) {
      held[i] = true;
      needed.delete(dice[i]);
    }
  }
  return held;
}

function shouldStopAndScore(
  dice: readonly number[],
  card: Scorecard,
  rollsLeft: number,
  difficulty: AIDifficulty
): boolean {
  const isBonus = isYahtzeeDice(dice) && card.yahtzee === 50;
  if (isYahtzeeDice(dice) && (card.yahtzee === null || isBonus)) {
    return true;
  }
  if (card.large_straight === null && scoreCategory(dice, "large_straight") === 40) {
    return true;
  }
  if (card.full_house === null && scoreCategory(dice, "full_house") === 25) {
    // Only stop if not a pair of 6s+trips of 6s (already handled above)
    return rollsLeft === 1 || difficulty !== "hard";
  }
  if (
    difficulty === "easy" &&
    rollsLeft === 1 &&
    ALL_CATEGORIES.some((cat) => card[cat] === null && scoreCategory(dice, cat) >= 18)
  ) {
    return true;
  }
  return false;
}

function computeTargetHeld(
  dice: readonly number[],
  card: Scorecard,
  difficulty: AIDifficulty
): [boolean, boolean, boolean, boolean, boolean] {
  const counts = getDiceCounts(dice);
  const facesByCount = [1, 2, 3, 4, 5, 6]
    .filter((f) => counts[f] > 0)
    .sort((a, b) => counts[b] - counts[a] || b - a);

  const topFace = facesByCount[0];
  const topCount = counts[topFace] ?? 0;

  if (difficulty === "easy") {
    if (topCount >= 2) {
      return [
        dice[0] === topFace,
        dice[1] === topFace,
        dice[2] === topFace,
        dice[3] === topFace,
        dice[4] === topFace,
      ];
    }
    return [false, false, false, false, false];
  }

  // 4-of-a-kind: keep all 4 to chase Yahtzee / boost 4-of-a-kind / upper
  if (topCount >= 4) {
    return [
      dice[0] === topFace,
      dice[1] === topFace,
      dice[2] === topFace,
      dice[3] === topFace,
      dice[4] === topFace,
    ];
  }

  // 3-of-a-kind
  if (topCount === 3) {
    return [
      dice[0] === topFace,
      dice[1] === topFace,
      dice[2] === topFace,
      dice[3] === topFace,
      dice[4] === topFace,
    ];
  }

  // 4-in-a-row straight (chase large straight if open)
  const fourRuns = [
    [1, 2, 3, 4],
    [2, 3, 4, 5],
    [3, 4, 5, 6],
  ];
  const matchedFour = fourRuns.find((run) => run.every((v) => counts[v] >= 1));
  if (matchedFour && (card.large_straight === null || card.small_straight === null)) {
    return holdMatchingRun(dice, matchedFour);
  }

  // Two pairs
  const secondFace = facesByCount[1];
  const secondCount = secondFace ? counts[secondFace] : 0;
  if (topCount === 2 && secondCount === 2) {
    if (card.full_house === null) {
      return [
        dice[0] === topFace || dice[0] === secondFace,
        dice[1] === topFace || dice[1] === secondFace,
        dice[2] === topFace || dice[2] === secondFace,
        dice[3] === topFace || dice[3] === secondFace,
        dice[4] === topFace || dice[4] === secondFace,
      ];
    }
    // Keep the better pair (prefer open upper section or higher value)
    const keepFace =
      card[upperCategoryForFace(topFace)] === null
        ? topFace
        : card[upperCategoryForFace(secondFace)] === null
          ? secondFace
          : topFace;
    return [
      dice[0] === keepFace,
      dice[1] === keepFace,
      dice[2] === keepFace,
      dice[3] === keepFace,
      dice[4] === keepFace,
    ];
  }

  // Single pair: keep it unless hunting a straight on hard mode
  if (topCount === 2) {
    return [
      dice[0] === topFace,
      dice[1] === topFace,
      dice[2] === topFace,
      dice[3] === topFace,
      dice[4] === topFace,
    ];
  }

  // 3-in-a-row straight if straights are open
  if (card.small_straight === null || card.large_straight === null) {
    const threeRuns = [
      [2, 3, 4],
      [3, 4, 5],
      [1, 2, 3],
      [4, 5, 6],
    ];
    const matchedThree = threeRuns.find((run) => run.every((v) => counts[v] >= 1));
    if (matchedThree) {
      return holdMatchingRun(dice, matchedThree);
    }
  }

  // Hard fallback: keep high 6s/5s if their upper slot is open
  if (difficulty === "hard") {
    if (counts[6] > 0 && card.sixes === null) {
      return [dice[0] === 6, dice[1] === 6, dice[2] === 6, dice[3] === 6, dice[4] === 6];
    }
    if (counts[5] > 0 && card.fives === null) {
      return [dice[0] === 5, dice[1] === 5, dice[2] === 5, dice[3] === 5, dice[4] === 5];
    }
  }

  return [false, false, false, false, false];
}

function chooseBestCategory(
  dice: readonly number[],
  card: Scorecard,
  openCategories: YahtzeeCategory[],
  difficulty: AIDifficulty
): YahtzeeCategory {
  const isBonus = isYahtzeeDice(dice) && card.yahtzee === 50;

  if (difficulty === "easy") {
    // Pick highest raw score among open categories (simple greedy)
    let bestCat = openCategories[0];
    let bestPts = -1;
    for (const cat of openCategories) {
      const pts = scoreCategory(dice, cat, isBonus);
      if (pts > bestPts) {
        bestPts = pts;
        bestCat = cat;
      }
    }
    return bestCat;
  }

  // Always take Yahtzee when open and rolled
  if (openCategories.includes("yahtzee") && isYahtzeeDice(dice)) {
    return "yahtzee";
  }

  // Check if at least one category yields a positive score
  const scoring = openCategories.map((cat) => ({
    cat,
    pts: scoreCategory(dice, cat, isBonus),
  }));

  if (scoring.every((s) => s.pts === 0)) {
    // Dump least valuable category
    for (const candidate of DUMP_PRIORITY) {
      if (openCategories.includes(candidate)) return candidate;
    }
    return openCategories[0];
  }

  // Score relative to baseline expectation, rewarding upper-bonus pace
  let bestCat = openCategories[0];
  let bestUtility = -Infinity;

  for (const { cat, pts } of scoring) {
    let utility = pts - BASELINE_EXPECTED[cat];

    // Extra reward for hitting 3+ of an upper face (stays on pace for 63 bonus)
    if (UPPER_CATEGORIES.includes(cat as (typeof UPPER_CATEGORIES)[number])) {
      const face = UPPER_CATEGORIES.indexOf(cat as (typeof UPPER_CATEGORIES)[number]) + 1;
      if (pts >= face * 3) utility += 6;
      else if (pts === 0 && face <= 2) utility += 1;
    }

    // Slightly penalize burning Chance on a mediocre hand
    if (cat === "chance" && pts < 22) {
      utility -= 5;
    }

    // Strongly avoid taking 0 in high-upside categories when another positive option exists
    if (pts === 0) {
      const dumpIdx = DUMP_PRIORITY.indexOf(cat);
      utility = -40 - dumpIdx;
    }

    if (utility > bestUtility) {
      bestUtility = utility;
      bestCat = cat;
    }
  }

  return bestCat;
}

export const ai: GameAI<YahtzeeView, YahtzeeAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    const rollAction = legalActions.find((a) => a.type === "roll");
    if (view.rollsLeft === MAX_ROLLS_PER_TURN && rollAction) {
      return rollAction;
    }

    const card = view.scorecards[playerId];
    const openCategories = legalActions
      .filter((a): a is Extract<YahtzeeAction, { type: "score" }> => a.type === "score")
      .map((a) => a.category);

    if (
      view.rollsLeft > 0 &&
      rollAction &&
      card &&
      !shouldStopAndScore(view.dice, card, view.rollsLeft, difficulty)
    ) {
      const targetHeld = computeTargetHeld(view.dice, card, difficulty);
      // Toggle ONLY the first die whose current held differs from targetHeld to avoid toggle loops
      for (let i = 0; i < 5; i++) {
        if (Boolean(view.held[i]) !== targetHeld[i]) {
          const toggle = legalActions.find(
            (a) => a.type === "toggle_hold" && a.index === i
          );
          if (toggle) return toggle;
        }
      }
      return rollAction;
    }

    if (card && openCategories.length > 0) {
      const chosen = chooseBestCategory(view.dice, card, openCategories, difficulty);
      const scoreAction = legalActions.find(
        (a) => a.type === "score" && a.category === chosen
      );
      if (scoreAction) return scoreAction;
    }

    return legalActions[0];
  },
};
