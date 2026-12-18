import { createRng, nextSeed, shuffleArray } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  BOARD_SIZE,
  FLEET_SPECS,
  ROW_LABELS,
  TOTAL_SHIP_CELLS,
  type BattleshipAction,
  type BattleshipConfig,
  type BattleshipState,
  type BattleshipView,
  type ShipPlacement,
  type ShipState,
  type ShotGrid,
} from "./types";

function createEmptyGrid(): ShotGrid {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null)
  );
}

function cloneGrid(grid: ShotGrid): ShotGrid {
  return grid.map((row) => [...row]);
}

function cloneShip(ship: ShipState): ShipState {
  return { ...ship };
}

export function isInBounds(row: number, col: number): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    row < BOARD_SIZE &&
    col >= 0 &&
    col < BOARD_SIZE
  );
}

export function getShipCells(
  placement: Pick<ShipPlacement, "row" | "col" | "length" | "horizontal">
): [number, number][] {
  const cells: [number, number][] = [];
  for (let i = 0; i < placement.length; i++) {
    const r = placement.horizontal ? placement.row : placement.row + i;
    const c = placement.horizontal ? placement.col + i : placement.col;
    cells.push([r, c]);
  }
  return cells;
}

export function formatCoord(row: number, col: number): string {
  const label = ROW_LABELS[row] ?? "?";
  return `${label}${col + 1}`;
}

export function validateFleetPlacements(placements: unknown): ValidationResult {
  if (!Array.isArray(placements)) {
    return { valid: false, reason: "Placements must be an array." };
  }
  if (placements.length !== FLEET_SPECS.length) {
    return { valid: false, reason: `Must place all ${FLEET_SPECS.length} ships.` };
  }

  const seenIds = new Set<string>();
  const occupied = new Set<string>();

  for (const raw of placements) {
    if (!raw || typeof raw !== "object") {
      return { valid: false, reason: "Invalid ship placement entry." };
    }
    const p = raw as Partial<ShipPlacement>;
    if (typeof p.id !== "string" || seenIds.has(p.id)) {
      return { valid: false, reason: "Duplicate or invalid ship id." };
    }
    const spec = FLEET_SPECS.find((s) => s.id === p.id);
    if (!spec) {
      return { valid: false, reason: `Unknown ship id: ${p.id}.` };
    }
    if (typeof p.horizontal !== "boolean") {
      return { valid: false, reason: "Ship orientation must be boolean." };
    }
    if (typeof p.row !== "number" || typeof p.col !== "number") {
      return { valid: false, reason: "Ship coordinates must be numbers." };
    }
    if (!isInBounds(p.row, p.col)) {
      return { valid: false, reason: `${spec.name} starts out of bounds.` };
    }
    if (p.length !== undefined && p.length !== spec.length) {
      return { valid: false, reason: `${spec.name} length must be ${spec.length}.` };
    }

    const cells = getShipCells({
      row: p.row,
      col: p.col,
      length: spec.length,
      horizontal: p.horizontal,
    });

    for (const [r, c] of cells) {
      if (!isInBounds(r, c)) {
        return { valid: false, reason: `${spec.name} extends out of bounds.` };
      }
      const key = `${r},${c}`;
      if (occupied.has(key)) {
        return { valid: false, reason: `${spec.name} overlaps another ship.` };
      }
      occupied.add(key);
    }

    seenIds.add(p.id);
  }

  return { valid: true };
}

export function generateRandomFleet(seed: string): ShipPlacement[] {
  const rng = createRng(seed);
  const occupied = new Set<string>();
  const placements: ShipPlacement[] = [];

  for (const spec of FLEET_SPECS) {
    const candidates: ShipPlacement[] = [];
    for (let horizontal = 0; horizontal < 2; horizontal++) {
      const isHoriz = horizontal === 1;
      const maxRow = isHoriz ? BOARD_SIZE - 1 : BOARD_SIZE - spec.length;
      const maxCol = isHoriz ? BOARD_SIZE - spec.length : BOARD_SIZE - 1;
      for (let r = 0; r <= maxRow; r++) {
        for (let c = 0; c <= maxCol; c++) {
          const candidate: ShipPlacement = {
            id: spec.id,
            name: spec.name,
            length: spec.length,
            row: r,
            col: c,
            horizontal: isHoriz,
          };
          const cells = getShipCells(candidate);
          if (cells.every(([cr, cc]) => !occupied.has(`${cr},${cc}`))) {
            candidates.push(candidate);
          }
        }
      }
    }

    if (candidates.length === 0) {
      // Deterministic fallback layout: place all 5 ships on separate rows
      return FLEET_SPECS.map((s, idx) => ({
        id: s.id,
        name: s.name,
        length: s.length,
        row: idx * 2,
        col: 0,
        horizontal: true,
      }));
    }

    const shuffled = shuffleArray(candidates, rng);
    const chosen = shuffled[0];
    for (const [cr, cc] of getShipCells(chosen)) {
      occupied.add(`${cr},${cc}`);
    }
    placements.push(chosen);
  }

  return placements;
}

function getOpponentId(state: BattleshipState, playerId: string): string {
  const opp = state.players.find((p) => p.id !== playerId);
  return opp ? opp.id : state.players[0].id;
}

function countHitsOnBoard(grid: ShotGrid): number {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c] === "hit") count++;
    }
  }
  return count;
}

function computeScores(state: BattleshipState): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const p of state.players) {
    const oppId = getOpponentId(state, p.id);
    scores[p.id] = countHitsOnBoard(state.incomingShots[oppId]);
  }
  return scores;
}

function getStatusText(state: BattleshipState): string {
  if (state.phase === "finished" && state.result) {
    return state.result.summary;
  }
  if (state.phase === "placement") {
    const waiting = state.players.filter((p) => !state.ready[p.id]);
    if (waiting.length === state.players.length) {
      return "Deploy your fleet to begin.";
    }
    if (waiting.length === 1) {
      return `Waiting for ${waiting[0].name} to deploy.`;
    }
    return "Deploying fleets...";
  }
  const active = state.players[state.currentPlayerIndex];
  return `${active.name}'s turn to fire.`;
}

function toShipStates(placements: readonly ShipPlacement[]): ShipState[] {
  return placements.map((p) => {
    const spec = FLEET_SPECS.find((s) => s.id === p.id);
    return {
      id: p.id,
      name: spec?.name ?? p.name,
      length: spec?.length ?? p.length,
      row: p.row,
      col: p.col,
      horizontal: p.horizontal,
      hits: 0,
      sunk: false,
    };
  });
}

export const engine: GameEngine<
  BattleshipState,
  BattleshipView,
  BattleshipAction,
  BattleshipConfig
> = {
  slug: "battleship",

  createInitialState(players, _config, seed = "battleship-default") {
    const seats = players.slice(0, 2);
    const ready: Record<string, boolean> = {};
    const fleets: Record<string, ShipState[]> = {};
    const incomingShots: Record<string, ShotGrid> = {};
    const autoPlaceCounter: Record<string, number> = {};

    for (const p of seats) {
      ready[p.id] = false;
      fleets[p.id] = [];
      incomingShots[p.id] = createEmptyGrid();
      autoPlaceCounter[p.id] = 0;
    }

    const state: BattleshipState = {
      slug: "battleship",
      seed,
      players: seats.map((p) => ({ ...p })),
      phase: "placement",
      currentPlayerIndex: 0,
      ready,
      fleets,
      incomingShots,
      autoPlaceCounter,
      turnNumber: 0,
      lastShot: null,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: "Battle stations! Deploy your fleet.",
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished") return [];
    if (state.phase === "placement") {
      return state.players.filter((p) => !state.ready[p.id]).map((p) => p.id);
    }
    return [state.players[state.currentPlayerIndex].id];
  },

  getLegalActions(state, playerId) {
    const active = this.getActivePlayerIds(state);
    if (!active.includes(playerId)) return [];

    if (state.phase === "placement") {
      return [{ type: "auto_place" }];
    }

    const oppId = getOpponentId(state, playerId);
    const oppGrid = state.incomingShots[oppId];
    const actions: BattleshipAction[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (oppGrid[r][c] === null) {
          actions.push({ type: "fire", row: r, col: c });
        }
      }
    }
    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "Game is already finished." };
    }
    if (!action || typeof action !== "object" || typeof action.type !== "string") {
      return { valid: false, reason: "Invalid action." };
    }
    const active = this.getActivePlayerIds(state);
    if (!active.includes(playerId)) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (state.phase === "placement") {
      if (state.ready[playerId]) {
        return { valid: false, reason: "Fleet is already deployed." };
      }
      if (action.type === "auto_place") {
        return { valid: true };
      }
      if (action.type === "place_fleet") {
        return validateFleetPlacements((action as { placements?: unknown }).placements);
      }
      return { valid: false, reason: "Must deploy your fleet during placement." };
    }

    if (action.type === "fire") {
      const fire = action as { row?: unknown; col?: unknown };
      if (typeof fire.row !== "number" || typeof fire.col !== "number") {
        return { valid: false, reason: "Target coordinates must be numbers." };
      }
      if (!isInBounds(fire.row, fire.col)) {
        return { valid: false, reason: "Target coordinates are out of bounds." };
      }
      const oppId = getOpponentId(state, playerId);
      if (state.incomingShots[oppId][fire.row][fire.col] !== null) {
        return { valid: false, reason: "That coordinate has already been fired upon." };
      }
      return { valid: true };
    }

    return { valid: false, reason: `Unknown action type: ${action.type}.` };
  },

  applyAction(state, playerId, action) {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const events: GameEvent[] = [];
    const actor = state.players.find((p) => p.id === playerId)!;

    if (action.type === "auto_place" || action.type === "place_fleet") {
      const counter = state.autoPlaceCounter[playerId] ?? 0;
      const placements =
        action.type === "auto_place"
          ? generateRandomFleet(nextSeed(state.seed, `fleet:${playerId}:${counter}`))
          : action.placements;

      const nextReady = { ...state.ready, [playerId]: true };
      const nextFleets: Record<string, ShipState[]> = {};
      for (const p of state.players) {
        nextFleets[p.id] =
          p.id === playerId
            ? toShipStates(placements)
            : state.fleets[p.id].map(cloneShip);
      }

      const bothReady = state.players.every((p) => nextReady[p.id]);
      const nextState: BattleshipState = {
        ...state,
        phase: bothReady ? "playing" : "placement",
        currentPlayerIndex: 0,
        ready: nextReady,
        fleets: nextFleets,
        autoPlaceCounter: {
          ...state.autoPlaceCounter,
          [playerId]: counter + 1,
        },
        turnNumber: bothReady ? 1 : state.turnNumber,
      };

      events.push(
        makeEvent("piece_move", {
          actorId: playerId,
          message: `${actor.name} deployed their fleet.`,
        })
      );

      if (bothReady) {
        events.push(
          makeEvent("turn_change", {
            actorId: nextState.players[0].id,
            message: `All fleets deployed! ${nextState.players[0].name} fires first.`,
          })
        );
      }

      return { state: nextState, events };
    }

    // action.type === "fire"
    const { row, col } = action;
    const oppId = getOpponentId(state, playerId);
    const opponent = state.players.find((p) => p.id === oppId)!;

    const nextOppFleet = state.fleets[oppId].map(cloneShip);
    let hitShip: ShipState | null = null;
    for (const ship of nextOppFleet) {
      const cells = getShipCells(ship);
      if (cells.some(([r, c]) => r === row && c === col)) {
        ship.hits += 1;
        if (ship.hits >= ship.length) {
          ship.sunk = true;
        }
        hitShip = ship;
        break;
      }
    }

    const shotResult = hitShip ? "hit" : "miss";
    const nextOppGrid = cloneGrid(state.incomingShots[oppId]);
    nextOppGrid[row][col] = shotResult;

    const nextIncomingShots: Record<string, ShotGrid> = {
      ...state.incomingShots,
      [oppId]: nextOppGrid,
    };

    const nextFleets: Record<string, ShipState[]> = {
      ...state.fleets,
      [oppId]: nextOppFleet,
    };

    const allSunk = nextOppFleet.every((s) => s.sunk);
    const nextTurnNumber = state.turnNumber + 1;

    const lastShot = {
      shooterId: playerId,
      targetId: oppId,
      row,
      col,
      result: shotResult as "hit" | "miss",
      sunkShipName: hitShip?.sunk ? hitShip.name : undefined,
      turnNumber: state.turnNumber,
    };

    const coordText = formatCoord(row, col);
    if (hitShip?.sunk) {
      events.push(
        makeEvent("piece_capture", {
          actorId: playerId,
          targetId: oppId,
          message: `${actor.name} fired at ${coordText} and sunk ${opponent.name}'s ${hitShip.name}!`,
          payload: { row, col, result: "hit", sunk: hitShip.name },
        })
      );
    } else if (hitShip) {
      events.push(
        makeEvent("piece_drop", {
          actorId: playerId,
          targetId: oppId,
          message: `${actor.name} hit a ship at ${coordText}!`,
          payload: { row, col, result: "hit" },
        })
      );
    } else {
      events.push(
        makeEvent("info", {
          actorId: playerId,
          targetId: oppId,
          message: `${actor.name} missed at ${coordText}.`,
          payload: { row, col, result: "miss" },
        })
      );
    }

    const nextState: BattleshipState = {
      ...state,
      phase: allSunk ? "finished" : "playing",
      currentPlayerIndex: allSunk
        ? state.currentPlayerIndex
        : 1 - state.currentPlayerIndex,
      fleets: nextFleets,
      incomingShots: nextIncomingShots,
      turnNumber: allSunk ? state.turnNumber : nextTurnNumber,
      lastShot,
      result: null,
    };

    if (allSunk) {
      const scores = computeScores(nextState);
      const result: GameResult = {
        winners: [playerId],
        isDraw: false,
        scores,
        summary: `${actor.name} sunk the entire enemy fleet!`,
      };
      nextState.result = result;
      events.push(
        makeEvent("game_over", {
          actorId: playerId,
          message: result.summary,
          payload: { winners: result.winners, scores },
        })
      );
    } else {
      const nextActor = nextState.players[nextState.currentPlayerIndex];
      events.push(
        makeEvent("turn_change", {
          actorId: nextActor.id,
        })
      );
    }

    return { state: nextState, events };
  },

  sanitizeState(state, viewerId) {
    const isFinished = state.phase === "finished";
    const viewerSeat = viewerId
      ? state.players.find((p) => p.id === viewerId) ?? null
      : null;

    const myPlayerId = viewerSeat ? viewerSeat.id : null;
    const primaryId = viewerSeat ? viewerSeat.id : state.players[0].id;
    const opponentPlayerId = getOpponentId(state, primaryId);

    const sunkShipsByPlayer: Record<string, ShipState[]> = {};
    const allIncomingShots: Record<string, ShotGrid> = {};
    const remainingShipCells: Record<string, number> = {};

    for (const p of state.players) {
      sunkShipsByPlayer[p.id] = state.fleets[p.id]
        .filter((s) => s.sunk)
        .map(cloneShip);
      allIncomingShots[p.id] = cloneGrid(state.incomingShots[p.id]);
      const hitsTaken = countHitsOnBoard(state.incomingShots[p.id]);
      remainingShipCells[p.id] = Math.max(0, TOTAL_SHIP_CELLS - hitsTaken);
    }

    const revealedFleets = isFinished
      ? Object.fromEntries(
          state.players.map((p) => [p.id, state.fleets[p.id].map(cloneShip)])
        )
      : null;

    const myFleet = viewerSeat
      ? state.fleets[viewerSeat.id].map(cloneShip)
      : isFinished
        ? state.fleets[primaryId].map(cloneShip)
        : [];

    const opponentSunkShips = isFinished
      ? state.fleets[opponentPlayerId].map(cloneShip)
      : sunkShipsByPlayer[opponentPlayerId];

    const scores = computeScores(state);

    return {
      slug: "battleship",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: this.getActivePlayerIds(state),
      statusText: getStatusText(state),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result ? { ...state.result } : null,
      boardSize: BOARD_SIZE,
      myPlayerId,
      opponentPlayerId,
      ready: { ...state.ready },
      myFleet,
      myIncomingShots: cloneGrid(state.incomingShots[primaryId]),
      opponentShots: cloneGrid(state.incomingShots[opponentPlayerId]),
      opponentSunkShips,
      sunkShipsByPlayer,
      revealedFleets,
      allIncomingShots,
      remainingShipCells,
      lastShot: state.lastShot ? { ...state.lastShot } : null,
      scores,
    };
  },

  sanitizeEvent(event) {
    // Placement events never carry coordinates; fire events only carry public outcomes.
    return event;
  },

  getResult(state) {
    return state.result;
  },
};
