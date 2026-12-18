import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  AXIAL_DIRS,
  MARBLES_PER_PLAYER,
  type AxialCoord,
  type ChineseCheckersAction,
  type ChineseCheckersConfig,
  type ChineseCheckersState,
  type ChineseCheckersView,
  type CornerIndex,
} from "./types";

const MAX_TURNS = 1000;

export function coordKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function parseCoordKey(key: string): { q: number; r: number; s: number } | null {
  const parts = key.split(",");
  if (parts.length !== 2) return null;
  const q = Number(parts[0]);
  const r = Number(parts[1]);
  if (!Number.isInteger(q) || !Number.isInteger(r)) return null;
  return { q, r, s: -q - r };
}

export function getCornerForCoord(q: number, r: number): CornerIndex | -1 {
  const s = -q - r;
  if (r >= 5 && r <= 8 && q >= -4 && q <= 0 && s >= -4 && s <= 0) return 0;
  if (q <= -5 && q >= -8 && r >= 0 && r <= 4 && s >= 0 && s <= 4) return 1;
  if (s >= 5 && s <= 8 && q >= -4 && q <= 0 && r >= -4 && r <= 0) return 2;
  if (r <= -5 && r >= -8 && q >= 0 && q <= 4 && s >= 0 && s <= 4) return 3;
  if (q >= 5 && q <= 8 && r >= -4 && r <= 0 && s >= -4 && s <= 0) return 4;
  if (s <= -5 && s >= -8 && q >= 0 && q <= 4 && r >= 0 && r <= 4) return 5;
  return -1;
}

export function getOppositeCorner(corner: CornerIndex): CornerIndex {
  return ((corner + 3) % 6) as CornerIndex;
}

export function hexDistance(
  a: { q: number; r: number; s: number },
  b: { q: number; r: number; s: number }
): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.s - b.s)) / 2;
}

export const CORNER_TIPS: Record<CornerIndex, { q: number; r: number; s: number }> = {
  0: { q: -4, r: 8, s: -4 },
  1: { q: -8, r: 4, s: 4 },
  2: { q: -4, r: -4, s: 8 },
  3: { q: 4, r: -8, s: 4 },
  4: { q: 8, r: -4, s: -4 },
  5: { q: 4, r: 4, s: -8 },
};

function buildStarCoords(): AxialCoord[] {
  const coords: AxialCoord[] = [];
  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      const s = -q - r;
      const inCenter = Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) <= 4;
      const corner = getCornerForCoord(q, r);
      if (inCenter || corner !== -1) {
        coords.push({ q, r, s, key: coordKey(q, r), corner });
      }
    }
  }
  return coords;
}

export const STAR_COORDS: readonly AxialCoord[] = buildStarCoords();

export const COORD_BY_KEY: ReadonlyMap<string, AxialCoord> = new Map(
  STAR_COORDS.map((c) => [c.key, c])
);

export const CORNER_CELLS: Record<CornerIndex, readonly string[]> = {
  0: STAR_COORDS.filter((c) => c.corner === 0).map((c) => c.key),
  1: STAR_COORDS.filter((c) => c.corner === 1).map((c) => c.key),
  2: STAR_COORDS.filter((c) => c.corner === 2).map((c) => c.key),
  3: STAR_COORDS.filter((c) => c.corner === 3).map((c) => c.key),
  4: STAR_COORDS.filter((c) => c.corner === 4).map((c) => c.key),
  5: STAR_COORDS.filter((c) => c.corner === 5).map((c) => c.key),
};

const CORNERS_BY_PLAYER_COUNT: Record<number, readonly CornerIndex[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
};

function getAssignedCorners(count: number): readonly CornerIndex[] {
  const clamped = Math.max(2, Math.min(6, count));
  return CORNERS_BY_PLAYER_COUNT[clamped];
}

export interface ReachableTarget {
  to: string;
  path: string[];
  isJump: boolean;
}

export function getReachableTargets(
  board: Readonly<Record<string, number>>,
  fromKey: string
): ReachableTarget[] {
  const start = COORD_BY_KEY.get(fromKey);
  if (!start) return [];

  const results: ReachableTarget[] = [];
  const added = new Set<string>([fromKey]);

  // 1-step adjacent moves
  for (const [dq, dr] of AXIAL_DIRS) {
    const nk = coordKey(start.q + dq, start.r + dr);
    if (board[nk] === -1 && !added.has(nk)) {
      added.add(nk);
      results.push({ to: nk, path: [fromKey, nk], isJump: false });
    }
  }

  // BFS single & multi-hop jumps over any occupied adjacent hole
  const visitedJump = new Set<string>([fromKey]);
  const queue: { q: number; r: number; path: string[] }[] = [
    { q: start.q, r: start.r, path: [fromKey] },
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dq, dr] of AXIAL_DIRS) {
      const midKey = coordKey(cur.q + dq, cur.r + dr);
      const midVal = board[midKey];
      if (midVal === undefined || midVal === -1) continue;

      const landQ = cur.q + 2 * dq;
      const landR = cur.r + 2 * dr;
      const landKey = coordKey(landQ, landR);
      if (board[landKey] === -1 && !visitedJump.has(landKey)) {
        visitedJump.add(landKey);
        const newPath = [...cur.path, landKey];
        if (!added.has(landKey)) {
          added.add(landKey);
          results.push({ to: landKey, path: newPath, isJump: true });
        }
        queue.push({ q: landQ, r: landR, path: newPath });
      }
    }
  }

  return results;
}

function getPlayerGoalCount(
  board: Readonly<Record<string, number>>,
  seatIndex: number,
  goalCorner: CornerIndex
): number {
  let count = 0;
  for (const key of CORNER_CELLS[goalCorner]) {
    if (board[key] === seatIndex) count++;
  }
  return count;
}

function computeGoalCounts(state: ChineseCheckersState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of state.players) {
    const goal = getOppositeCorner(state.homeCorners[p.id]);
    counts[p.id] = getPlayerGoalCount(state.board, p.seatIndex, goal);
  }
  return counts;
}

function getPlayerLegalMoves(
  board: Readonly<Record<string, number>>,
  seatIndex: number
): ChineseCheckersAction[] {
  const actions: ChineseCheckersAction[] = [];
  for (const coord of STAR_COORDS) {
    if (board[coord.key] !== seatIndex) continue;
    const targets = getReachableTargets(board, coord.key);
    for (const t of targets) {
      actions.push({ type: "move", from: coord.key, to: t.to });
    }
  }
  return actions;
}

function getStatusText(state: ChineseCheckersState): string {
  if (state.phase === "finished" && state.result) {
    return state.result.summary;
  }
  const active = state.players[state.currentPlayerIndex];
  return active.name === "You" ? "Your turn" : `${active.name}'s turn`;
}

export const engine: GameEngine<
  ChineseCheckersState,
  ChineseCheckersView,
  ChineseCheckersAction,
  ChineseCheckersConfig
> = {
  slug: "chinese-checkers",

  createInitialState(players, _config, seed = "chinese-checkers-default") {
    const seats = players.slice(0, 6).map((p) => ({ ...p }));
    const corners = getAssignedCorners(seats.length);

    const board: Record<string, number> = {};
    for (const c of STAR_COORDS) {
      board[c.key] = -1;
    }

    const homeCorners: Record<string, CornerIndex> = {};
    seats.forEach((p, idx) => {
      const corner = corners[idx];
      homeCorners[p.id] = corner;
      for (const key of CORNER_CELLS[corner]) {
        board[key] = p.seatIndex;
      }
    });

    const state: ChineseCheckersState = {
      slug: "chinese-checkers",
      seed,
      players: seats,
      phase: "playing",
      currentPlayerIndex: 0,
      board,
      homeCorners,
      turnNumber: 1,
      lastMove: null,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Chinese Checkers begun! ${seats[0].name} moves first.`,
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
    const active = state.players[state.currentPlayerIndex];
    if (active.id !== playerId) return [];
    return getPlayerLegalMoves(state.board, active.seatIndex);
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "Game is already finished." };
    }
    if (!action || typeof action !== "object" || typeof action.type !== "string") {
      return { valid: false, reason: "Invalid action." };
    }
    const active = state.players[state.currentPlayerIndex];
    if (active.id !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }
    if (action.type !== "move") {
      return { valid: false, reason: `Unknown action type: ${action.type}.` };
    }

    const move = action as { from?: unknown; to?: unknown };
    if (typeof move.from !== "string" || typeof move.to !== "string") {
      return { valid: false, reason: "Move requires 'from' and 'to' coordinates." };
    }
    if (!COORD_BY_KEY.has(move.from) || !COORD_BY_KEY.has(move.to)) {
      return { valid: false, reason: "Coordinate is outside the star board." };
    }
    if (state.board[move.from] !== active.seatIndex) {
      return { valid: false, reason: "No marble belonging to you at that hole." };
    }
    if (state.board[move.to] !== -1) {
      return { valid: false, reason: "Destination hole is occupied." };
    }

    const reachable = getReachableTargets(state.board, move.from);
    if (!reachable.some((t) => t.to === move.to)) {
      return { valid: false, reason: "Destination hole is not reachable." };
    }

    return { valid: true };
  },

  applyAction(state, playerId, action) {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const actor = state.players[state.currentPlayerIndex];
    const reachable = getReachableTargets(state.board, action.from);
    const chosen = reachable.find((t) => t.to === action.to)!;

    const nextBoard: Record<string, number> = {
      ...state.board,
      [action.from]: -1,
      [action.to]: actor.seatIndex,
    };

    const events: GameEvent[] = [];
    const hops = chosen.path.length - 1;
    events.push(
      makeEvent("piece_move", {
        actorId: playerId,
        message: chosen.isJump
          ? `${actor.name} hopped ${hops > 1 ? `${hops} times` : "over a marble"}.`
          : `${actor.name} stepped a marble.`,
        payload: { from: action.from, to: action.to, path: chosen.path },
      })
    );

    const lastMove = {
      playerId,
      seatIndex: actor.seatIndex,
      from: action.from,
      to: action.to,
      path: chosen.path,
      isJump: chosen.isJump,
      turnNumber: state.turnNumber,
    };

    const goalCorner = getOppositeCorner(state.homeCorners[playerId]);
    const inGoal = getPlayerGoalCount(nextBoard, actor.seatIndex, goalCorner);

    if (inGoal >= MARBLES_PER_PLAYER) {
      const nextState: ChineseCheckersState = {
        ...state,
        phase: "finished",
        board: nextBoard,
        lastMove,
        result: null,
      };
      const scores = computeGoalCounts(nextState);
      const result: GameResult = {
        winners: [playerId],
        isDraw: false,
        scores,
        summary: `${actor.name} filled the opposite star tip!`,
      };
      nextState.result = result;
      events.push(
        makeEvent("game_over", {
          actorId: playerId,
          message: result.summary,
          payload: { winners: [playerId], scores },
        })
      );
      return { state: nextState, events };
    }

    // Turn limit safeguard
    if (state.turnNumber >= MAX_TURNS) {
      const nextState: ChineseCheckersState = {
        ...state,
        phase: "finished",
        board: nextBoard,
        lastMove,
        result: null,
      };
      const scores = computeGoalCounts(nextState);
      const maxScore = Math.max(...Object.values(scores));
      const winners = state.players
        .filter((p) => scores[p.id] === maxScore)
        .map((p) => p.id);
      const isDraw = winners.length > 1;
      const result: GameResult = {
        winners,
        isDraw,
        scores,
        summary: isDraw
          ? `Turn limit reached — draw at ${maxScore} marbles home!`
          : `Turn limit reached — ${
              state.players.find((p) => p.id === winners[0])?.name
            } wins with ${maxScore} marbles home!`,
      };
      nextState.result = result;
      events.push(
        makeEvent("game_over", {
          actorId: winners[0],
          message: result.summary,
          payload: { winners, isDraw, scores },
        })
      );
      return { state: nextState, events };
    }

    // Advance to next player who has at least one legal move
    let nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
    let found = false;
    for (let offset = 1; offset <= state.players.length; offset++) {
      const idx = (state.currentPlayerIndex + offset) % state.players.length;
      if (getPlayerLegalMoves(nextBoard, state.players[idx].seatIndex).length > 0) {
        nextIndex = idx;
        found = true;
        break;
      }
    }

    if (!found) {
      const nextState: ChineseCheckersState = {
        ...state,
        phase: "finished",
        board: nextBoard,
        lastMove,
        result: null,
      };
      const scores = computeGoalCounts(nextState);
      const result: GameResult = {
        winners: [],
        isDraw: true,
        scores,
        summary: "No legal moves remain — draw!",
      };
      nextState.result = result;
      events.push(makeEvent("game_over", { message: result.summary }));
      return { state: nextState, events };
    }

    const nextState: ChineseCheckersState = {
      ...state,
      currentPlayerIndex: nextIndex,
      board: nextBoard,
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

  sanitizeState(state) {
    const goalCorners: Record<string, CornerIndex> = {};
    for (const p of state.players) {
      goalCorners[p.id] = getOppositeCorner(state.homeCorners[p.id]);
    }
    const goalCounts = computeGoalCounts(state);

    return {
      slug: "chinese-checkers",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: this.getActivePlayerIds(state),
      statusText: getStatusText(state),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result ? { ...state.result } : null,
      board: { ...state.board },
      homeCorners: { ...state.homeCorners },
      goalCorners,
      goalCounts,
      lastMove: state.lastMove
        ? { ...state.lastMove, path: [...state.lastMove.path] }
        : null,
      scores: { ...goalCounts },
    };
  },

  getResult(state) {
    return state.result;
  },
};
