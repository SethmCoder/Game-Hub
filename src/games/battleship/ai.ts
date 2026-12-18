import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { getShipCells, isInBounds } from "./engine";
import {
  BOARD_SIZE,
  FLEET_SPECS,
  type BattleshipAction,
  type BattleshipView,
} from "./types";

type FireAction = Extract<BattleshipAction, { type: "fire" }>;

const ORTHO_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickRandomTop<T>(scored: { item: T; score: number }[]): T {
  let best = -Infinity;
  for (const s of scored) {
    if (s.score > best) best = s.score;
  }
  const top = scored.filter((s) => s.score >= best - 0.0001).map((s) => s.item);
  return pickRandom(top);
}

function getUnsunkHits(view: BattleshipView): [number, number][] {
  const sunkSet = new Set<string>();
  for (const ship of view.opponentSunkShips) {
    if (!ship.sunk) continue;
    for (const [r, c] of getShipCells(ship)) {
      sunkSet.add(`${r},${c}`);
    }
  }
  const hits: [number, number][] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (view.opponentShots[r][c] === "hit" && !sunkSet.has(`${r},${c}`)) {
        hits.push([r, c]);
      }
    }
  }
  return hits;
}

function getRemainingShipLengths(view: BattleshipView): number[] {
  const sunkIds = new Set(
    view.opponentSunkShips.filter((s) => s.sunk).map((s) => s.id)
  );
  const lengths = FLEET_SPECS.filter((s) => !sunkIds.has(s.id)).map((s) => s.length);
  return lengths.length > 0 ? lengths : [2];
}

function chooseMedium(
  view: BattleshipView,
  fires: readonly FireAction[],
  fireMap: Map<string, FireAction>
): FireAction {
  const unsunkHits = getUnsunkHits(view);
  if (unsunkHits.length > 0) {
    const targets: FireAction[] = [];
    const seen = new Set<string>();
    for (const [r, c] of unsunkHits) {
      for (const [dr, dc] of ORTHO_DIRS) {
        const key = `${r + dr},${c + dc}`;
        if (!seen.has(key) && fireMap.has(key)) {
          seen.add(key);
          targets.push(fireMap.get(key)!);
        }
      }
    }
    if (targets.length > 0) {
      return pickRandom(targets);
    }
  }
  return pickRandom(fires);
}

function chooseHard(
  view: BattleshipView,
  fires: readonly FireAction[],
  fireMap: Map<string, FireAction>
): FireAction {
  const grid = view.opponentShots;
  const unsunkHits = getUnsunkHits(view);
  const unsunkHitSet = new Set(unsunkHits.map(([r, c]) => `${r},${c}`));
  const remainingLengths = getRemainingShipLengths(view);
  const maxRemLen = Math.max(...remainingLengths);

  // Target mode: prioritize extending adjacent collinear unsunk hits
  if (unsunkHits.length >= 2) {
    const lineExtensions: { item: FireAction; score: number }[] = [];
    const seen = new Set<string>();

    // Check horizontal and vertical runs
    for (const [r, c] of unsunkHits) {
      // Horizontal
      if (unsunkHitSet.has(`${r},${c + 1}`)) {
        let left = c;
        while (unsunkHitSet.has(`${r},${left - 1}`)) left--;
        let right = c + 1;
        while (unsunkHitSet.has(`${r},${right + 1}`)) right++;
        const runLen = right - left + 1;

        for (const endCol of [left - 1, right + 1]) {
          const key = `${r},${endCol}`;
          const act = fireMap.get(key);
          if (act && !seen.has(key)) {
            seen.add(key);
            lineExtensions.push({ item: act, score: runLen });
          }
        }
      }
      // Vertical
      if (unsunkHitSet.has(`${r + 1},${c}`)) {
        let top = r;
        while (unsunkHitSet.has(`${top - 1},${c}`)) top--;
        let bottom = r + 1;
        while (unsunkHitSet.has(`${bottom + 1},${c}`)) bottom++;
        const runLen = bottom - top + 1;

        for (const endRow of [top - 1, bottom + 1]) {
          const key = `${endRow},${c}`;
          const act = fireMap.get(key);
          if (act && !seen.has(key)) {
            seen.add(key);
            lineExtensions.push({ item: act, score: runLen });
          }
        }
      }
    }

    if (lineExtensions.length > 0) {
      return pickRandomTop(lineExtensions);
    }
  }

  // Target mode: single unsunk hit(s) — shoot orthogonal neighbor with most open runway
  if (unsunkHits.length > 0) {
    const scored: { item: FireAction; score: number }[] = [];
    const seen = new Set<string>();
    for (const [r, c] of unsunkHits) {
      for (const [dr, dc] of ORTHO_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        const key = `${nr},${nc}`;
        const act = fireMap.get(key);
        if (!act || seen.has(key)) continue;
        seen.add(key);

        let open = 1;
        for (let step = 1; step < maxRemLen; step++) {
          const sr = nr + dr * step;
          const sc = nc + dc * step;
          if (!isInBounds(sr, sc) || grid[sr][sc] === "miss") break;
          open++;
        }
        // Also count open space in opposite direction behind the hit
        for (let step = 1; step < maxRemLen; step++) {
          const sr = r - dr * step;
          const sc = c - dc * step;
          if (!isInBounds(sr, sc) || grid[sr][sc] === "miss") break;
          open++;
        }
        scored.push({ item: act, score: open });
      }
    }
    if (scored.length > 0) {
      return pickRandomTop(scored);
    }
  }

  // Hunt mode: probability density over remaining ship lengths + checkerboard parity bonus
  const sunkSet = new Set<string>();
  for (const ship of view.opponentSunkShips) {
    if (!ship.sunk) continue;
    for (const [r, c] of getShipCells(ship)) {
      sunkSet.add(`${r},${c}`);
    }
  }

  const heat: number[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => 0)
  );

  for (const len of remainingLengths) {
    // Horizontal
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c <= BOARD_SIZE - len; c++) {
        let valid = true;
        for (let i = 0; i < len; i++) {
          const cell = grid[r][c + i];
          if (cell === "miss" || sunkSet.has(`${r},${c + i}`)) {
            valid = false;
            break;
          }
        }
        if (valid) {
          for (let i = 0; i < len; i++) heat[r][c + i] += 1;
        }
      }
    }
    // Vertical
    for (let r = 0; r <= BOARD_SIZE - len; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        let valid = true;
        for (let i = 0; i < len; i++) {
          const cell = grid[r + i][c];
          if (cell === "miss" || sunkSet.has(`${r + i},${c}`)) {
            valid = false;
            break;
          }
        }
        if (valid) {
          for (let i = 0; i < len; i++) heat[r + i][c] += 1;
        }
      }
    }
  }

  const scored = fires.map((act) => {
    const parityBonus = (act.row + act.col) % 2 === 0 ? 1.5 : 0;
    return { item: act, score: heat[act.row][act.col] + parityBonus };
  });

  return pickRandomTop(scored);
}

export const ai: GameAI<BattleshipView, BattleshipAction> = {
  chooseAction(
    view: BattleshipView,
    _playerId: string,
    difficulty: AIDifficulty,
    legalActions: BattleshipAction[]
  ): BattleshipAction {
    if (legalActions.length <= 1 || view.phase === "placement") {
      return legalActions[0];
    }

    const fires = legalActions.filter((a): a is FireAction => a.type === "fire");
    if (fires.length === 0) return legalActions[0];

    if (difficulty === "easy") {
      return pickRandom(fires);
    }

    const fireMap = new Map<string, FireAction>();
    for (const f of fires) {
      fireMap.set(`${f.row},${f.col}`, f);
    }

    if (difficulty === "medium") {
      return chooseMedium(view, fires, fireMap);
    }

    return chooseHard(view, fires, fireMap);
  },
};
