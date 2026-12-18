import type { FaanItem, MahjongMeld, MahjongTile, TileSuit } from "./types";

const NUMBERED_SUITS: readonly TileSuit[] = ["dots", "bamboo", "characters"];

const SUIT_DISPLAY: Record<TileSuit, string> = {
  dots: "Dots",
  bamboo: "Bamboo",
  characters: "Characters",
  wind: "Wind",
  dragon: "Dragon",
};

const WIND_NAMES: Record<number, string> = {
  1: "East",
  2: "South",
  3: "West",
  4: "North",
};

const WIND_SHORT: Record<number, string> = {
  1: "E",
  2: "S",
  3: "W",
  4: "N",
};

const WIND_GLYPHS: Record<number, string> = {
  1: "東",
  2: "南",
  3: "西",
  4: "北",
};

const DRAGON_NAMES: Record<number, string> = {
  1: "Red",
  2: "Green",
  3: "White",
};

const DRAGON_GLYPHS: Record<number, string> = {
  1: "中",
  2: "發",
  3: "白",
};

const CHINESE_NUMERALS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

const SUIT_GLYPH_SUFFIX: Record<"dots" | "bamboo" | "characters", string> = {
  dots: "筒",
  bamboo: "索",
  characters: "萬",
};

export const ALL_KINDS: readonly string[] = (() => {
  const kinds: string[] = [];
  for (const suit of NUMBERED_SUITS) {
    for (let v = 1; v <= 9; v++) kinds.push(`${suit}_${v}`);
  }
  for (let v = 1; v <= 4; v++) kinds.push(`wind_${v}`);
  for (let v = 1; v <= 3; v++) kinds.push(`dragon_${v}`);
  return kinds;
})();

const KIND_TO_INDEX: Readonly<Record<string, number>> = (() => {
  const map: Record<string, number> = {};
  ALL_KINDS.forEach((k, i) => {
    map[k] = i;
  });
  return map;
})();

export const ORPHAN_INDICES: readonly number[] = [
  0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33,
];

const ORPHAN_SET = new Set<number>(ORPHAN_INDICES);

export function kindToIndex(kind: string): number {
  return KIND_TO_INDEX[kind] ?? -1;
}

export function isNumberedSuit(suit: TileSuit): suit is "dots" | "bamboo" | "characters" {
  return suit === "dots" || suit === "bamboo" || suit === "characters";
}

export function isHonorIndex(idx: number): boolean {
  return idx >= 27 && idx <= 33;
}

export function windName(wind: number): string {
  return WIND_NAMES[wind] ?? "East";
}

export function windShort(wind: number): string {
  return WIND_SHORT[wind] ?? "E";
}

export function windGlyph(wind: number): string {
  return WIND_GLYPHS[wind] ?? "東";
}

export function createTileSet(): MahjongTile[] {
  const tiles: MahjongTile[] = [];
  for (const suit of NUMBERED_SUITS) {
    for (let value = 1; value <= 9; value++) {
      const kind = `${suit}_${value}`;
      for (let copy = 0; copy < 4; copy++) {
        tiles.push({ id: `${kind}_${copy}`, suit, value, kind });
      }
    }
  }
  for (let value = 1; value <= 4; value++) {
    const kind = `wind_${value}`;
    for (let copy = 0; copy < 4; copy++) {
      tiles.push({ id: `${kind}_${copy}`, suit: "wind", value, kind });
    }
  }
  for (let value = 1; value <= 3; value++) {
    const kind = `dragon_${value}`;
    for (let copy = 0; copy < 4; copy++) {
      tiles.push({ id: `${kind}_${copy}`, suit: "dragon", value, kind });
    }
  }
  return tiles;
}

export function sortTiles(tiles: readonly MahjongTile[]): MahjongTile[] {
  return [...tiles].sort((a, b) => {
    const ia = kindToIndex(a.kind);
    const ib = kindToIndex(b.kind);
    if (ia !== ib) return ia - ib;
    return a.id.localeCompare(b.id);
  });
}

export function tileLabel(tile: MahjongTile): string {
  if (tile.suit === "wind") return `${WIND_NAMES[tile.value] ?? tile.value} Wind`;
  if (tile.suit === "dragon") return `${DRAGON_NAMES[tile.value] ?? tile.value} Dragon`;
  return `${tile.value} ${SUIT_DISPLAY[tile.suit]}`;
}

export function tileGlyph(tile: MahjongTile): string {
  if (tile.suit === "wind") return WIND_GLYPHS[tile.value] ?? "?";
  if (tile.suit === "dragon") return DRAGON_GLYPHS[tile.value] ?? "?";
  return `${CHINESE_NUMERALS[tile.value] ?? tile.value}${SUIT_GLYPH_SUFFIX[tile.suit]}`;
}

export function kindsToCounts(kinds: readonly string[]): number[] | null {
  const counts = new Array<number>(34).fill(0);
  for (const kind of kinds) {
    const idx = kindToIndex(kind);
    if (idx < 0) return null;
    counts[idx] += 1;
    if (counts[idx] > 4) return null;
  }
  return counts;
}

const meldsMemo = new Map<string, boolean>();
const MAX_MEMO_SIZE = 50000;

function canFormMeldsMemo(counts: number[], remaining: number): boolean {
  if (remaining === 0) return true;
  const key = counts.join("");
  const cached = meldsMemo.get(key);
  if (cached !== undefined) return cached;

  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      first = i;
      break;
    }
  }
  if (first < 0) return false;

  let result = false;

  // Try pung (triplet)
  if (counts[first] >= 3) {
    counts[first] -= 3;
    if (canFormMeldsMemo(counts, remaining - 3)) {
      result = true;
    }
    counts[first] += 3;
  }

  // Try chow (sequence) for numbered suits
  if (!result && first < 27 && first % 9 <= 6) {
    if (counts[first + 1] > 0 && counts[first + 2] > 0) {
      counts[first] -= 1;
      counts[first + 1] -= 1;
      counts[first + 2] -= 1;
      if (canFormMeldsMemo(counts, remaining - 3)) {
        result = true;
      }
      counts[first] += 1;
      counts[first + 1] += 1;
      counts[first + 2] += 1;
    }
  }

  if (meldsMemo.size >= MAX_MEMO_SIZE) {
    meldsMemo.clear();
  }
  meldsMemo.set(key, result);
  return result;
}

export function canFormStandardWin(concealedKinds: readonly string[]): boolean {
  const len = concealedKinds.length;
  if (len < 2 || (len - 2) % 3 !== 0) return false;
  const counts = kindsToCounts(concealedKinds);
  if (!counts) return false;

  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const ok = canFormMeldsMemo(counts, len - 2);
      counts[i] += 2;
      if (ok) return true;
    }
  }
  return false;
}

export function isSevenPairs(concealedKinds: readonly string[]): boolean {
  if (concealedKinds.length !== 14) return false;
  const counts = kindsToCounts(concealedKinds);
  if (!counts) return false;
  let pairCount = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 2) {
      pairCount += 1;
    } else if (counts[i] !== 0) {
      return false;
    }
  }
  return pairCount === 7;
}

export function isThirteenOrphans(concealedKinds: readonly string[]): boolean {
  if (concealedKinds.length !== 14) return false;
  const counts = kindsToCounts(concealedKinds);
  if (!counts) return false;
  let uniqueOrphans = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      if (!ORPHAN_SET.has(i)) return false;
      uniqueOrphans += 1;
    }
  }
  return uniqueOrphans === 13;
}

interface ParsedMeld {
  type: "chow" | "pung" | "kong";
  index: number; // first tile index for chow, tile index for pung/kong
}

interface StandardDecomposition {
  pair: number;
  melds: ParsedMeld[];
}

function collectDecompositions(
  counts: number[],
  remaining: number,
  current: ParsedMeld[],
  out: ParsedMeld[][]
): void {
  if (remaining === 0) {
    out.push([...current]);
    return;
  }
  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      first = i;
      break;
    }
  }
  if (first < 0) return;

  if (counts[first] >= 3) {
    counts[first] -= 3;
    current.push({ type: "pung", index: first });
    collectDecompositions(counts, remaining - 3, current, out);
    current.pop();
    counts[first] += 3;
  }

  if (first < 27 && first % 9 <= 6 && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first] -= 1;
    counts[first + 1] -= 1;
    counts[first + 2] -= 1;
    current.push({ type: "chow", index: first });
    collectDecompositions(counts, remaining - 3, current, out);
    current.pop();
    counts[first] += 1;
    counts[first + 1] += 1;
    counts[first + 2] += 1;
  }
}

function getAllStandardDecompositions(
  counts: number[],
  len: number
): StandardDecomposition[] {
  const results: StandardDecomposition[] = [];
  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const meldSets: ParsedMeld[][] = [];
      collectDecompositions(counts, len - 2, [], meldSets);
      for (const melds of meldSets) {
        results.push({ pair: i, melds });
      }
      counts[i] += 2;
    }
  }
  return results;
}

function suitFlushBonus(allTiles: readonly MahjongTile[]): FaanItem | null {
  const numbered = new Set<TileSuit>();
  let hasHonors = false;
  for (const tile of allTiles) {
    if (isNumberedSuit(tile.suit)) {
      numbered.add(tile.suit);
    } else {
      hasHonors = true;
    }
  }
  if (numbered.size === 0) {
    return { name: "All Honors", faan: 10 };
  }
  if (numbered.size === 1 && !hasHonors) {
    return { name: "Full Flush", faan: 7 };
  }
  if (numbered.size === 1 && hasHonors) {
    return { name: "Half Flush", faan: 3 };
  }
  return null;
}

export interface WinEvaluation {
  isWin: boolean;
  totalFaan: number;
  breakdown: FaanItem[];
}

export function evaluateWinningHand(opts: {
  concealed: readonly MahjongTile[];
  melds: readonly MahjongMeld[];
  selfDraw: boolean;
  seatWind: number;
  prevalentWind: number;
  isLastTile?: boolean;
}): WinEvaluation {
  const { concealed, melds, selfDraw, seatWind, prevalentWind, isLastTile } = opts;
  const concealedKinds = concealed.map((t) => t.kind);
  const allTiles: MahjongTile[] = [...concealed];
  for (const m of melds) {
    for (const t of m.tiles) allTiles.push(t);
  }

  let best: WinEvaluation | null = null;

  const consider = (breakdown: FaanItem[]) => {
    const totalFaan = breakdown.reduce((sum, item) => sum + item.faan, 0);
    if (!best || totalFaan > best.totalFaan) {
      best = { isWin: true, totalFaan, breakdown };
    }
  };

  // Special hands (only valid with no declared melds)
  if (melds.length === 0 && concealed.length === 14) {
    if (isThirteenOrphans(concealedKinds)) {
      consider([{ name: "Thirteen Orphans", faan: 10 }]);
    }

    if (isSevenPairs(concealedKinds)) {
      const breakdown: FaanItem[] = [{ name: "Seven Pairs", faan: 4 }];
      if (selfDraw) breakdown.push({ name: "Self-Draw", faan: 1 });
      if (isLastTile) breakdown.push({ name: "Last Tile", faan: 1 });
      const flush = suitFlushBonus(allTiles);
      if (flush) breakdown.push(flush);
      consider(breakdown);
    }
  }

  // Standard 4 melds + 1 pair
  const expectedConcealed = 14 - melds.length * 3;
  if (melds.length <= 4 && concealed.length === expectedConcealed) {
    const counts = kindsToCounts(concealedKinds);
    if (counts) {
      const decomps = getAllStandardDecompositions(counts, concealed.length);
      if (decomps.length > 0) {
        const parsedDeclared: ParsedMeld[] = melds.map((m) => {
          const sorted = sortTiles(m.tiles);
          return {
            type: m.type,
            index: kindToIndex(sorted[0]?.kind ?? ""),
          };
        });
        const allMeldsConcealed = melds.every((m) => m.concealed);
        const flush = suitFlushBonus(allTiles);

        for (const decomp of decomps) {
          const combined = [...parsedDeclared, ...decomp.melds];
          const breakdown: FaanItem[] = [];

          if (selfDraw) {
            breakdown.push({ name: "Self-Draw", faan: 1 });
          }
          if (allMeldsConcealed) {
            breakdown.push({ name: "Concealed Hand", faan: 1 });
          }

          if (combined.every((m) => m.type === "chow")) {
            breakdown.push({ name: "All Chow", faan: 1 });
          } else if (combined.every((m) => m.type === "pung" || m.type === "kong")) {
            breakdown.push({ name: "All Pungs", faan: 3 });
          }

          for (const m of combined) {
            if (m.type === "pung" || m.type === "kong") {
              if (m.index >= 31 && m.index <= 33) {
                const dVal = m.index - 30;
                breakdown.push({
                  name: `${DRAGON_NAMES[dVal] ?? "Dragon"} Dragon`,
                  faan: 1,
                });
              } else if (m.index >= 27 && m.index <= 30) {
                const wVal = m.index - 26;
                if (wVal === seatWind) {
                  breakdown.push({
                    name: `Seat Wind (${WIND_NAMES[wVal]})`,
                    faan: 1,
                  });
                }
                if (wVal === prevalentWind) {
                  breakdown.push({
                    name: `Prevalent Wind (${WIND_NAMES[wVal]})`,
                    faan: 1,
                  });
                }
              }
            }
          }

          if (flush) {
            breakdown.push(flush);
          }

          if (isLastTile) {
            breakdown.push({ name: "Last Tile", faan: 1 });
          }

          if (breakdown.length === 0) {
            breakdown.push({ name: "Chicken Hand", faan: 0 });
          }

          consider(breakdown);
        }
      }
    }
  }

  return best ?? { isWin: false, totalFaan: 0, breakdown: [] };
}

/**
 * Fast exact shanten calculator for standard + Seven Pairs + Thirteen Orphans.
 * Returns -1 for a winning hand, 0 for tenpai, 1 for 1-shanten, etc.
 */
export function estimateShanten(
  concealed: readonly MahjongTile[],
  openMeldCount: number
): number {
  const counts = new Array<number>(34).fill(0);
  for (const tile of concealed) {
    const idx = kindToIndex(tile.kind);
    if (idx >= 0) counts[idx] += 1;
  }
  return estimateShantenFromCounts(counts, openMeldCount);
}

type SuitCombo = readonly [melds: number, taatsu: number];

const suitComboMemo = new Map<string, SuitCombo[]>();
const MAX_SUIT_MEMO_SIZE = 30000;

function getSuitCombos(suitCounts: number[]): SuitCombo[] {
  const key = suitCounts.join("");
  const cached = suitComboMemo.get(key);
  if (cached) return cached;

  const bestByMelds = [-1, -1, -1, -1, -1];

  const record = (melds: number, taatsu: number) => {
    const cappedMelds = Math.min(4, melds);
    const cappedTaatsu = Math.min(4, taatsu);
    if (cappedTaatsu > bestByMelds[cappedMelds]) {
      bestByMelds[cappedMelds] = cappedTaatsu;
    }
  };

  const scanTaatsu = (i: number, melds: number, taatsu: number, rem: number) => {
    while (i < 9 && suitCounts[i] === 0) i++;
    if (i >= 9) {
      record(melds, taatsu);
      return;
    }
    if (taatsu + (rem >> 1) <= bestByMelds[Math.min(4, melds)]) return;

    if (suitCounts[i] >= 2) {
      suitCounts[i] -= 2;
      scanTaatsu(i, melds, taatsu + 1, rem - 2);
      suitCounts[i] += 2;
    }
    if (i <= 7 && suitCounts[i + 1] > 0) {
      suitCounts[i] -= 1;
      suitCounts[i + 1] -= 1;
      scanTaatsu(i, melds, taatsu + 1, rem - 2);
      suitCounts[i] += 1;
      suitCounts[i + 1] += 1;
    }
    if (i <= 6 && suitCounts[i + 2] > 0) {
      suitCounts[i] -= 1;
      suitCounts[i + 2] -= 1;
      scanTaatsu(i, melds, taatsu + 1, rem - 2);
      suitCounts[i] += 1;
      suitCounts[i + 2] += 1;
    }
    scanTaatsu(i + 1, melds, taatsu, rem - suitCounts[i]);
  };

  const scanMelds = (i: number, melds: number, rem: number) => {
    while (i < 9 && suitCounts[i] === 0) i++;
    if (i >= 9) {
      let left = 0;
      for (let k = 0; k < 9; k++) left += suitCounts[k];
      scanTaatsu(0, melds, 0, left);
      return;
    }
    if (suitCounts[i] >= 3) {
      suitCounts[i] -= 3;
      scanMelds(i, melds + 1, rem - 3);
      suitCounts[i] += 3;
    }
    if (i <= 6 && suitCounts[i + 1] > 0 && suitCounts[i + 2] > 0) {
      suitCounts[i] -= 1;
      suitCounts[i + 1] -= 1;
      suitCounts[i + 2] -= 1;
      scanMelds(i, melds + 1, rem - 3);
      suitCounts[i] += 1;
      suitCounts[i + 1] += 1;
      suitCounts[i + 2] += 1;
    }
    scanMelds(i + 1, melds, rem - suitCounts[i]);
  };

  let total = 0;
  for (let k = 0; k < 9; k++) total += suitCounts[k];
  scanMelds(0, 0, total);

  const result: SuitCombo[] = [];
  for (let m = 4; m >= 0; m--) {
    const t = bestByMelds[m];
    if (t < 0) continue;
    const dominated = result.some(([rm, rt]) => rm >= m && rt >= t);
    if (!dominated) result.push([m, t]);
  }
  if (result.length === 0) result.push([0, 0]);

  if (suitComboMemo.size >= MAX_SUIT_MEMO_SIZE) {
    suitComboMemo.clear();
  }
  suitComboMemo.set(key, result);
  return result;
}

export function estimateShantenFromCounts(
  counts: number[],
  openMeldCount: number
): number {
  let minShanten = 8 - 2 * openMeldCount;

  const evalStandard = (hasPair: number) => {
    let honorMelds = 0;
    let honorTaatsu = 0;
    for (let h = 27; h < 34; h++) {
      if (counts[h] >= 3) honorMelds += 1;
      else if (counts[h] === 2) honorTaatsu += 1;
    }
    const c0 = getSuitCombos(counts.slice(0, 9));
    const c1 = getSuitCombos(counts.slice(9, 18));
    const c2 = getSuitCombos(counts.slice(18, 27));

    for (const [m0, t0] of c0) {
      for (const [m1, t1] of c1) {
        for (const [m2, t2] of c2) {
          const totalMelds = openMeldCount + honorMelds + m0 + m1 + m2;
          const rawTaatsu = honorTaatsu + t0 + t1 + t2;
          const usableTaatsu = Math.min(rawTaatsu, Math.max(0, 4 - totalMelds));
          const shanten = 8 - 2 * totalMelds - usableTaatsu - hasPair;
          if (shanten < minShanten) minShanten = shanten;
        }
      }
    }
  };

  evalStandard(0);

  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      evalStandard(1);
      counts[i] += 2;
      if (minShanten === -1) return -1;
    }
  }

  // Special hands shanten when no open melds
  if (openMeldCount === 0) {
    // Seven pairs
    let pairs = 0;
    let unique = 0;
    for (let i = 0; i < 34; i++) {
      if (counts[i] >= 1) unique += 1;
      if (counts[i] >= 2) pairs += 1;
    }
    const sevenPairsShanten = 6 - pairs + Math.max(0, 7 - unique);
    if (sevenPairsShanten < minShanten) minShanten = sevenPairsShanten;

    // Thirteen orphans
    let uniqueOrphans = 0;
    let hasOrphanPair = 0;
    for (const oi of ORPHAN_INDICES) {
      if (counts[oi] >= 1) uniqueOrphans += 1;
      if (counts[oi] >= 2) hasOrphanPair = 1;
    }
    const orphansShanten = 13 - uniqueOrphans - hasOrphanPair;
    if (orphansShanten < minShanten) minShanten = orphansShanten;
  }

  return minShanten;
}
