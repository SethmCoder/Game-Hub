import { createRng } from "@/lib/game-engine/rng";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  ALL_KINDS,
  estimateShanten,
  estimateShantenFromCounts,
  isHonorIndex,
  isNumberedSuit,
  kindToIndex,
} from "./handEval";
import type { MahjongAction, MahjongTile, MahjongView, TileSuit } from "./types";

function isValueHonor(
  tile: MahjongTile,
  seatWind: number,
  prevalentWind: number
): boolean {
  if (tile.suit === "dragon") return true;
  if (tile.suit === "wind") {
    return tile.value === seatWind || tile.value === prevalentWind;
  }
  return false;
}

function isValueHonorIndex(
  idx: number,
  seatWind: number,
  prevalentWind: number
): boolean {
  if (idx >= 31 && idx <= 33) return true;
  if (idx >= 27 && idx <= 30) {
    const w = idx - 26;
    return w === seatWind || w === prevalentWind;
  }
  return false;
}

function buildHandCounts(hand: readonly MahjongTile[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const t of hand) {
    const idx = kindToIndex(t.kind);
    if (idx >= 0) counts[idx] += 1;
  }
  return counts;
}

function buildVisibleCounts(view: MahjongView): {
  totalVisible: number[];
  seenElsewhere: number[];
} {
  const seenElsewhere = new Array<number>(34).fill(0);
  for (const id of view.seatOrder) {
    const pv = view.playerViews[id];
    if (!pv) continue;
    for (const d of pv.discards) {
      const idx = kindToIndex(d.kind);
      if (idx >= 0) seenElsewhere[idx] += 1;
    }
    for (const m of pv.melds) {
      for (const t of m.tiles) {
        if (t.kind === "hidden") continue;
        const idx = kindToIndex(t.kind);
        if (idx >= 0) seenElsewhere[idx] += 1;
      }
    }
  }
  const totalVisible = [...seenElsewhere];
  for (const t of view.myHand) {
    const idx = kindToIndex(t.kind);
    if (idx >= 0) totalVisible[idx] += 1;
  }
  return { totalVisible, seenElsewhere };
}

function tileConnectivity(counts: number[], idx: number): number {
  let score = 0;
  // Duplicates (excluding itself)
  score += Math.max(0, counts[idx] - 1) * 4;
  if (idx < 27) {
    const pos = idx % 9;
    if (pos >= 1 && counts[idx - 1] > 0) score += 3;
    if (pos <= 7 && counts[idx + 1] > 0) score += 3;
    if (pos >= 2 && counts[idx - 2] > 0) score += 1.5;
    if (pos <= 6 && counts[idx + 2] > 0) score += 1.5;
    // Slight preference for middle tiles (3..7) over terminals (1,9)
    if (pos >= 2 && pos <= 6) score += 1;
    else if (pos === 1 || pos === 7) score += 0.5;
  }
  return score;
}

function computeUkeire(
  counts: number[],
  openMeldCount: number,
  baseShanten: number,
  totalVisible: number[]
): number {
  if (baseShanten < 0) return 0;
  let ukeire = 0;

  for (let k = 0; k < 34; k++) {
    const live = 4 - totalVisible[k];
    if (live <= 0 || counts[k] >= 4) continue;

    // Fast skip: only test tiles related to existing hand (unless 13 orphans is close)
    let relevant = counts[k] > 0;
    if (!relevant && k < 27) {
      const pos = k % 9;
      if (
        (pos >= 1 && counts[k - 1] > 0) ||
        (pos <= 7 && counts[k + 1] > 0) ||
        (pos >= 2 && counts[k - 2] > 0) ||
        (pos <= 6 && counts[k + 2] > 0)
      ) {
        relevant = true;
      }
    }
    if (!relevant && baseShanten <= 2 && openMeldCount === 0) {
      relevant = true;
    }
    if (!relevant) continue;

    counts[k] += 1;
    const nextShanten = estimateShantenFromCounts(counts, openMeldCount);
    counts[k] -= 1;

    if (nextShanten < baseShanten) {
      ukeire += live;
    }
  }
  return ukeire;
}

function getSuitDistribution(
  hand: readonly MahjongTile[],
  melds: readonly { tiles: readonly MahjongTile[] }[]
): { dominantSuit: TileSuit | null; dominantCount: number; honorCount: number } {
  const suitCounts: Record<"dots" | "bamboo" | "characters", number> = {
    dots: 0,
    bamboo: 0,
    characters: 0,
  };
  let honorCount = 0;

  const add = (t: MahjongTile) => {
    if (t.kind === "hidden") return;
    if (isNumberedSuit(t.suit)) suitCounts[t.suit] += 1;
    else honorCount += 1;
  };
  for (const t of hand) add(t);
  for (const m of melds) {
    for (const t of m.tiles) add(t);
  }

  let dominantSuit: TileSuit | null = null;
  let dominantCount = 0;
  for (const suit of ["dots", "bamboo", "characters"] as const) {
    if (suitCounts[suit] > dominantCount) {
      dominantCount = suitCounts[suit];
      dominantSuit = suit;
    }
  }
  return { dominantSuit, dominantCount, honorCount };
}

function bestPostDiscardShanten(
  remainingHand: readonly MahjongTile[],
  openMeldCount: number
): number {
  const counts = buildHandCounts(remainingHand);
  let best = 99;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 0) continue;
    counts[i] -= 1;
    const s = estimateShantenFromCounts(counts, openMeldCount);
    counts[i] += 1;
    if (s < best) best = s;
  }
  return best;
}

function chooseClaimAction(
  view: MahjongView,
  playerId: string,
  difficulty: AIDifficulty,
  legalActions: MahjongAction[],
  rng: () => number
): MahjongAction {
  const hu = legalActions.find((a) => a.type === "claim_hu");
  if (hu) return hu;

  const pass = legalActions.find((a) => a.type === "claim_pass") ?? legalActions[0];
  const nonPass = legalActions.filter((a) => a.type !== "claim_pass");
  if (nonPass.length === 0 || !view.lastDiscard) return pass;

  if (difficulty === "easy") {
    if (rng() > 0.18) return pass;
    const idx = Math.floor(rng() * nonPass.length);
    return nonPass[idx];
  }

  const pv = view.playerViews[playerId];
  const seatWind = pv?.seatWind ?? 1;
  const melds = pv?.melds ?? [];
  const openMeldCount = melds.length;
  const discardTile = view.lastDiscard.tile;
  const curShanten = estimateShanten(view.myHand, openMeldCount);
  const { dominantSuit, dominantCount } = getSuitDistribution(view.myHand, melds);
  const chasingFlush =
    difficulty === "hard" &&
    dominantSuit !== null &&
    (dominantCount >= 8 || view.config.minFaan >= 3);

  const counts = buildHandCounts(view.myHand);
  let pairsAndTrips = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) pairsAndTrips += 1;
  }
  const hasOpenChow = melds.some((m) => m.type === "chow");
  const chasingAllPungs =
    difficulty === "hard" && !hasOpenChow && pairsAndTrips + openMeldCount >= 5;

  const isValHonor = isValueHonor(discardTile, seatWind, view.prevalentWind);

  // Evaluate Kong
  const kong = legalActions.find((a) => a.type === "claim_kong");
  if (kong) {
    if (isValHonor) return kong;
    if (!chasingFlush || discardTile.suit === dominantSuit || !isNumberedSuit(discardTile.suit)) {
      const rem = removeByKind(view.myHand, discardTile.kind, 3);
      if (estimateShanten(rem, openMeldCount + 1) <= curShanten) {
        return kong;
      }
    }
  }

  // Evaluate Pung
  const pung = legalActions.find((a) => a.type === "claim_pung");
  if (pung) {
    if (isValHonor) return pung;
    const fitsFlush =
      !chasingFlush || discardTile.suit === dominantSuit || !isNumberedSuit(discardTile.suit);
    if (fitsFlush) {
      const rem = removeByKind(view.myHand, discardTile.kind, 2);
      const afterShanten = bestPostDiscardShanten(rem, openMeldCount + 1);
      if (chasingAllPungs && afterShanten <= curShanten) return pung;
      if (afterShanten < curShanten) {
        if (difficulty === "medium" || view.config.minFaan === 0 || chasingFlush || chasingAllPungs) {
          return pung;
        }
        // In hard mode with minFaan >= 1, avoid locking in a worthless pung early unless tenpai
        if (afterShanten <= 0 || openMeldCount >= 1) {
          return pung;
        }
      }
    }
  }

  // Evaluate Chow
  const chows = legalActions.filter(
    (a): a is Extract<MahjongAction, { type: "claim_chow" }> => a.type === "claim_chow"
  );
  if (chows.length > 0 && !chasingAllPungs) {
    const fitsFlush = !chasingFlush || discardTile.suit === dominantSuit;
    if (fitsFlush) {
      let bestChow: MahjongAction | null = null;
      let bestChowShanten = curShanten;

      for (const chow of chows) {
        const dropSet = new Set<string>(chow.tileIds);
        const rem = view.myHand.filter((t) => !dropSet.has(t.id));
        const afterShanten = bestPostDiscardShanten(rem, openMeldCount + 1);
        if (afterShanten < bestChowShanten) {
          bestChowShanten = afterShanten;
          bestChow = chow;
        }
      }

      if (bestChow) {
        if (difficulty === "medium" && (view.config.minFaan < 3 || discardTile.suit === dominantSuit)) {
          return bestChow;
        }
        if (
          difficulty === "hard" &&
          (chasingFlush ||
            bestChowShanten <= 0 ||
            (view.config.minFaan <= 1 && !melds.some((m) => m.type === "pung")))
        ) {
          return bestChow;
        }
      }
    }
  }

  return pass;
}

function removeByKind(
  hand: readonly MahjongTile[],
  kind: string,
  count: number
): MahjongTile[] {
  let removed = 0;
  return hand.filter((t) => {
    if (t.kind === kind && removed < count) {
      removed += 1;
      return false;
    }
    return true;
  });
}

function chooseDiscardAction(
  view: MahjongView,
  playerId: string,
  difficulty: AIDifficulty,
  legalActions: MahjongAction[],
  rng: () => number
): MahjongAction {
  const selfHu = legalActions.find((a) => a.type === "self_hu");
  if (selfHu) return selfHu;

  const pv = view.playerViews[playerId];
  const seatWind = pv?.seatWind ?? 1;
  const melds = pv?.melds ?? [];
  const openMeldCount = melds.length;

  // Consider Kong declarations
  const addKong = legalActions.find((a) => a.type === "add_kong");
  if (addKong) {
    if (difficulty !== "easy" || rng() < 0.4) return addKong;
  }

  const concealedKong = legalActions.find(
    (a): a is Extract<MahjongAction, { type: "concealed_kong" }> =>
      a.type === "concealed_kong"
  );
  if (concealedKong) {
    if (difficulty === "easy") {
      if (rng() < 0.3) return concealedKong;
    } else {
      const kIdx = kindToIndex(concealedKong.kind);
      if (isHonorIndex(kIdx)) return concealedKong;
      const curS = estimateShanten(view.myHand, openMeldCount);
      const rem = removeByKind(view.myHand, concealedKong.kind, 4);
      if (estimateShanten(rem, openMeldCount + 1) <= curS) {
        return concealedKong;
      }
    }
  }

  const discards = legalActions.filter(
    (a): a is Extract<MahjongAction, { type: "discard" }> => a.type === "discard"
  );
  if (discards.length === 0) return legalActions[0];
  if (discards.length === 1) return discards[0];

  const tileById = new Map<string, MahjongTile>();
  for (const t of view.myHand) tileById.set(t.id, t);
  const counts = buildHandCounts(view.myHand);

  if (difficulty === "easy") {
    if (rng() < 0.5) {
      const isolated = discards.filter((d) => {
        const t = tileById.get(d.tileId);
        if (!t) return false;
        const idx = kindToIndex(t.kind);
        return idx >= 0 && tileConnectivity(counts, idx) <= 0.5;
      });
      if (isolated.length > 0) {
        return isolated[Math.floor(rng() * isolated.length)];
      }
    }
    return discards[Math.floor(rng() * discards.length)];
  }

  // Deduplicate candidate discards by kind for speed
  const actionByKind = new Map<string, Extract<MahjongAction, { type: "discard" }>>();
  for (const d of discards) {
    const t = tileById.get(d.tileId);
    if (t && !actionByKind.has(t.kind)) {
      actionByKind.set(t.kind, d);
    }
  }

  const { totalVisible, seenElsewhere } = buildVisibleCounts(view);
  const { dominantSuit, dominantCount } = getSuitDistribution(view.myHand, melds);
  const chasingFlush =
    difficulty === "hard" &&
    dominantSuit !== null &&
    (dominantCount >= 8 || view.config.minFaan >= 3);
  const lateWall = difficulty === "hard" && view.wallCount < 35;

  let pairCount = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 2) pairCount += 1;
  }

  let bestAction = discards[0];
  let bestScore = -Infinity;

  for (const [kind, action] of actionByKind.entries()) {
    const idx = kindToIndex(kind);
    if (idx < 0) continue;

    counts[idx] -= 1;
    const shanten = estimateShantenFromCounts(counts, openMeldCount);

    // Primary objective: minimize shanten
    let score = -shanten * 1000;

    if (difficulty === "medium") {
      // Tie-break: discard isolated non-value honors first, then least-connected tiles
      const isVal = isValueHonorIndex(idx, seatWind, view.prevalentWind);
      const isHon = isHonorIndex(idx);
      const conn = tileConnectivity(
        (() => {
          counts[idx] += 1;
          return counts;
        })(),
        idx
      );
      counts[idx] -= 1;

      score -= conn * 4;
      if (isHon && !isVal && counts[idx] === 0) score += 25;
      if (isVal && counts[idx] >= 1) score -= 22;
      score += rng() * 0.5;
    } else {
      // Hard: ukeire + flush/pair potential + late-wall safety
      const ukeire = computeUkeire(counts, openMeldCount, shanten, totalVisible);
      score += ukeire * 18;

      const isVal = isValueHonorIndex(idx, seatWind, view.prevalentWind);
      const isHon = isHonorIndex(idx);
      const suit = tileById.get(action.tileId)?.suit;

      // Protect value honor pairs/triplets
      if (isVal && counts[idx] >= 1) score -= 45;
      if (isVal && counts[idx] === 0) score -= 6;
      // Shed isolated non-value honors
      if (isHon && !isVal && counts[idx] === 0) score += 32;

      // Avoid breaking the sole pair
      if (counts[idx] === 1 && pairCount <= 1) score -= 18;

      // Flush shaping
      if (chasingFlush && suit) {
        if (isNumberedSuit(suit) && suit !== dominantSuit) {
          score += view.config.minFaan >= 3 ? 95 : 42;
        } else if (suit === dominantSuit) {
          score -= 18;
        }
      }

      // Connectivity tie-breaker
      counts[idx] += 1;
      const conn = tileConnectivity(counts, idx);
      counts[idx] -= 1;
      score -= conn * 2.5;

      // Late-wall defensive safety (tiles already visible in discards/melds are safer)
      if (lateWall) {
        const safeCount = seenElsewhere[idx];
        score += safeCount * 14;
        if (isHon && safeCount >= 1) score += 10;
      }

      // Slight preference to shed dead kinds (all other copies already gone)
      const remainingCopies = 4 - totalVisible[idx];
      if (remainingCopies === 0 && counts[idx] === 0) score += 12;

      // Tiny deterministic jitter
      score += (ALL_KINDS.length - idx) * 0.001 + rng() * 0.05;
    }

    counts[idx] += 1;

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

export const ai: GameAI<MahjongView, MahjongAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      return { type: "claim_pass" };
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const rng = createRng(
      `${view.turnNumber}:${view.wallCount}:${playerId}:${view.phase}:${legalActions.length}`
    );

    if (view.phase === "claim") {
      return chooseClaimAction(view, playerId, difficulty, legalActions, rng);
    }
    return chooseDiscardAction(view, playerId, difficulty, legalActions, rng);
  },
};
