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
  NUM_POINTS,
  TOTAL_CHECKERS,
  type BgAction,
  type BgColor,
  type BgCounts,
  type BgMoveAction,
  type BgPosition,
  type BgSource,
  type BgState,
  type BgTarget,
  type BgView,
  type BgWinType,
} from "./types";

export function opponentColor(color: BgColor): BgColor {
  return color === "ivory" ? "espresso" : "ivory";
}

export function colorSign(color: BgColor): 1 | -1 {
  return color === "ivory" ? 1 : -1;
}

export function createInitialPoints(): number[] {
  const points = new Array<number>(NUM_POINTS).fill(0);
  // Ivory (seat 0, positive): moves 23 -> 0, total 15
  points[23] = 2;
  points[12] = 5;
  points[7] = 3;
  points[5] = 5;
  // Espresso (seat 1, negative): moves 0 -> 23, total 15
  points[0] = -2;
  points[11] = -5;
  points[16] = -3;
  points[18] = -5;
  return points;
}

export function computePipCount(
  points: readonly number[],
  bar: Readonly<BgCounts>,
  color: BgColor
): number {
  let pips = bar[color] * (NUM_POINTS + 1);
  if (color === "ivory") {
    for (let i = 0; i < NUM_POINTS; i++) {
      const count = points[i];
      if (count > 0) {
        pips += count * (i + 1);
      }
    }
  } else {
    for (let i = 0; i < NUM_POINTS; i++) {
      const count = points[i];
      if (count < 0) {
        pips += -count * (NUM_POINTS - i);
      }
    }
  }
  return pips;
}

export function canBearOff(
  points: readonly number[],
  bar: Readonly<BgCounts>,
  color: BgColor
): boolean {
  if (bar[color] > 0) return false;
  if (color === "ivory") {
    for (let i = 6; i < NUM_POINTS; i++) {
      if (points[i] > 0) return false;
    }
    return true;
  }
  for (let i = 0; i < 18; i++) {
    if (points[i] < 0) return false;
  }
  return true;
}

function getFurthestHomePoint(
  points: readonly number[],
  color: BgColor
): number {
  if (color === "ivory") {
    for (let i = 5; i >= 0; i--) {
      if (points[i] > 0) return i;
    }
    return -1;
  }
  for (let i = 18; i < NUM_POINTS; i++) {
    if (points[i] < 0) return i;
  }
  return -1;
}

/**
 * Compute all legal single-die moves for `color` using `die` (1..6) on `pos`.
 */
export function getSingleDieMoves(
  pos: Readonly<BgPosition>,
  color: BgColor,
  die: number
): BgMoveAction[] {
  const sign = colorSign(color);
  const { points, bar } = pos;

  if (bar[color] > 0) {
    const entry = color === "ivory" ? NUM_POINTS - die : die - 1;
    if (entry < 0 || entry >= NUM_POINTS) return [];
    if (points[entry] * sign <= -2) return [];
    return [{ type: "move", from: "bar", to: entry, die }];
  }

  const dir = sign === 1 ? -1 : 1;
  const bearingOff = canBearOff(points, bar, color);
  const furthestHome = bearingOff ? getFurthestHomePoint(points, color) : -1;
  const moves: BgMoveAction[] = [];

  for (let i = 0; i < NUM_POINTS; i++) {
    if (points[i] * sign <= 0) continue;

    const dest = i + dir * die;
    if (dest >= 0 && dest < NUM_POINTS) {
      if (points[dest] * sign >= -1) {
        moves.push({ type: "move", from: i, to: dest, die });
      }
    } else if (bearingOff) {
      const dist = color === "ivory" ? i + 1 : NUM_POINTS - i;
      if (die === dist || (die > dist && i === furthestHome)) {
        moves.push({ type: "move", from: i, to: "off", die });
      }
    }
  }

  return moves;
}

export function applySingleMove(
  pos: Readonly<BgPosition>,
  color: BgColor,
  move: Pick<BgMoveAction, "from" | "to">
): { position: BgPosition; hit: boolean } {
  const sign = colorSign(color);
  const opp = opponentColor(color);
  const points = [...pos.points];
  const bar: BgCounts = { ...pos.bar };
  const borneOff: BgCounts = { ...pos.borneOff };

  if (move.from === "bar") {
    bar[color] -= 1;
  } else {
    points[move.from] -= sign;
  }

  let hit = false;
  if (move.to === "off") {
    borneOff[color] += 1;
  } else if (points[move.to] * sign === -1) {
    points[move.to] = sign;
    bar[opp] += 1;
    hit = true;
  } else {
    points[move.to] += sign;
  }

  return {
    position: { points, bar, borneOff },
    hit,
  };
}

export function positionKey(pos: Readonly<BgPosition>): string {
  return `${pos.points.join(",")}|${pos.bar.ivory},${pos.bar.espresso}|${pos.borneOff.ivory},${pos.borneOff.espresso}`;
}

function removeOneDie(dice: readonly number[], die: number): number[] {
  const next = [...dice];
  const idx = next.indexOf(die);
  if (idx !== -1) {
    next.splice(idx, 1);
  }
  return next;
}

function deduplicateMoves(moves: readonly BgMoveAction[]): BgMoveAction[] {
  const seen = new Set<string>();
  const out: BgMoveAction[] = [];
  for (const m of moves) {
    const key = `${m.from}->${m.to}:${m.die}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(m);
    }
  }
  return out;
}

/**
 * Maximum number of identical dice (of value `die`, `count` available) playable from `pos`.
 * Reaching 15 borne-off checkers immediately satisfies the full remaining count.
 */
function maxIdenticalDicePlayable(
  pos: Readonly<BgPosition>,
  color: BgColor,
  die: number,
  count: number,
  memo: Map<string, number>
): number {
  if (count <= 0) return 0;
  if (pos.borneOff[color] >= TOTAL_CHECKERS) return count;

  const key = `${positionKey(pos)}|${count}`;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;

  const moves = getSingleDieMoves(pos, color, die);
  if (moves.length === 0) {
    memo.set(key, 0);
    return 0;
  }
  if (count === 1) {
    memo.set(key, 1);
    return 1;
  }

  let best = 1;
  for (const move of moves) {
    const { position: nextPos } = applySingleMove(pos, color, move);
    if (nextPos.borneOff[color] >= TOTAL_CHECKERS) {
      memo.set(key, count);
      return count;
    }
    const sub = 1 + maxIdenticalDicePlayable(nextPos, color, die, count - 1, memo);
    if (sub > best) {
      best = sub;
      if (best === count) break;
    }
  }

  memo.set(key, best);
  return best;
}

/**
 * Computes all legal first moves for `color` given `remainingDice`, enforcing:
 * - Bar re-entry priority
 * - Must use the maximum possible number of dice (for both distinct dice and doubles)
 * - When 2 distinct dice remain and only 1 can be used (both individually legal), must use the larger die
 * - Deduplicates identical `(from, to, die)` moves
 */
export function computeLegalMoves(
  pos: Readonly<BgPosition>,
  color: BgColor,
  remainingDice: readonly number[]
): BgMoveAction[] {
  if (remainingDice.length === 0 || pos.borneOff[color] >= TOTAL_CHECKERS) {
    return [];
  }

  const uniqueDice = Array.from(new Set(remainingDice));

  // Single die or doubles (all remaining dice equal)
  if (uniqueDice.length === 1) {
    const die = uniqueDice[0];
    const firstMoves = deduplicateMoves(getSingleDieMoves(pos, color, die));
    if (firstMoves.length === 0 || remainingDice.length === 1) {
      return firstMoves;
    }

    const totalDice = remainingDice.length;
    const memo = new Map<string, number>();
    const scored: { move: BgMoveAction; maxUsed: number }[] = [];
    let globalMax = 0;

    for (const move of firstMoves) {
      const { position: nextPos } = applySingleMove(pos, color, move);
      const maxUsed =
        nextPos.borneOff[color] >= TOTAL_CHECKERS
          ? totalDice
          : 1 +
            maxIdenticalDicePlayable(nextPos, color, die, totalDice - 1, memo);
      scored.push({ move, maxUsed });
      if (maxUsed > globalMax) globalMax = maxUsed;
    }

    return scored
      .filter((entry) => entry.maxUsed === globalMax)
      .map((entry) => entry.move);
  }

  // Two distinct dice remaining
  const [d1, d2] = uniqueDice;
  const moves1 = deduplicateMoves(getSingleDieMoves(pos, color, d1));
  const moves2 = deduplicateMoves(getSingleDieMoves(pos, color, d2));

  if (moves1.length === 0 && moves2.length === 0) return [];

  const twoDieMoves: BgMoveAction[] = [];

  for (const m of moves1) {
    const { position: nextPos } = applySingleMove(pos, color, m);
    if (
      nextPos.borneOff[color] >= TOTAL_CHECKERS ||
      getSingleDieMoves(nextPos, color, d2).length > 0
    ) {
      twoDieMoves.push(m);
    }
  }

  for (const m of moves2) {
    const { position: nextPos } = applySingleMove(pos, color, m);
    if (
      nextPos.borneOff[color] >= TOTAL_CHECKERS ||
      getSingleDieMoves(nextPos, color, d1).length > 0
    ) {
      twoDieMoves.push(m);
    }
  }

  if (twoDieMoves.length > 0) {
    return deduplicateMoves(twoDieMoves);
  }

  // Only 1 die can be played: if both are individually legal, require the higher die
  if (moves1.length > 0 && moves2.length > 0) {
    return d1 > d2 ? moves1 : moves2;
  }

  return moves1.length > 0 ? moves1 : moves2;
}

function getPlayerForColor(state: BgState, color: BgColor): SeatConfig {
  return color === "ivory" ? state.players[0] : state.players[1];
}

function colorLabel(color: BgColor): string {
  return color === "ivory" ? "Ivory" : "Espresso";
}

function formatPointLabel(point: BgSource | BgTarget, color: BgColor): string {
  if (point === "bar") return "Bar";
  if (point === "off") return "Off";
  const num = color === "ivory" ? point + 1 : NUM_POINTS - point;
  return `${num}`;
}

function formatDiceList(dice: readonly number[]): string {
  if (dice.length === 0) return "";
  return dice.join(", ");
}

function buildGameResult(
  state: BgState,
  winnerColor: BgColor,
  finalPos: BgPosition
): { result: GameResult; winType: BgWinType; pointsWon: number } {
  const loserColor = opponentColor(winnerColor);
  const winner = getPlayerForColor(state, winnerColor);
  const loser = getPlayerForColor(state, loserColor);
  const loserSign = colorSign(loserColor);

  let winType: BgWinType = "standard";
  let pointsWon = 1;

  if (finalPos.borneOff[loserColor] === 0) {
    let loserInWinnerHome = false;
    const homeStart = winnerColor === "ivory" ? 0 : 18;
    const homeEnd = winnerColor === "ivory" ? 5 : 23;
    for (let i = homeStart; i <= homeEnd; i++) {
      if (finalPos.points[i] * loserSign > 0) {
        loserInWinnerHome = true;
        break;
      }
    }

    if (finalPos.bar[loserColor] > 0 || loserInWinnerHome) {
      winType = "backgammon";
      pointsWon = 3;
    } else {
      winType = "gammon";
      pointsWon = 2;
    }
  }

  const label =
    winType === "backgammon"
      ? "a Backgammon (3 pts)"
      : winType === "gammon"
        ? "a Gammon (2 pts)"
        : "(1 pt)";

  const loserPips = computePipCount(finalPos.points, finalPos.bar, loserColor);

  const result: GameResult = {
    winners: [winner.id],
    isDraw: false,
    scores: {
      [winner.id]: pointsWon,
      [loser.id]: 0,
    },
    summary: `${winner.name} (${colorLabel(winnerColor)}) wins ${label}!`,
    details: {
      winType,
      pointsWon,
      winnerColor,
      loserColor,
      loserBorneOff: finalPos.borneOff[loserColor],
      loserPips,
      turnNumber: state.turnNumber,
    },
  };

  return { result, winType, pointsWon };
}

function getActiveIds(state: BgState): string[] {
  if (state.phase === "finished" || state.result !== null) return [];
  return [getPlayerForColor(state, state.currentTurn).id];
}

function computeLegalActionsForState(
  state: BgState,
  playerId: string
): BgAction[] {
  if (state.phase === "finished" || state.result !== null) return [];
  const activePlayer = getPlayerForColor(state, state.currentTurn);
  if (activePlayer.id !== playerId) return [];

  if (state.phase === "roll") {
    return [{ type: "roll" }];
  }

  const moves = computeLegalMoves(state, state.currentTurn, state.remainingDice);
  if (moves.length === 0) {
    return [{ type: "pass_turn" }];
  }
  return moves;
}

function validateBgAction(
  state: BgState,
  playerId: string,
  action: BgAction
): ValidationResult {
  if (state.phase === "finished" || state.result !== null) {
    return { valid: false, reason: "The game has already finished." };
  }
  if (!state.players.some((p) => p.id === playerId)) {
    return { valid: false, reason: "Player is not seated in this game." };
  }
  const activePlayer = getPlayerForColor(state, state.currentTurn);
  if (activePlayer.id !== playerId) {
    return { valid: false, reason: `It is ${activePlayer.name}'s turn.` };
  }

  if (action.type === "roll") {
    if (state.phase !== "roll") {
      return { valid: false, reason: "You have already rolled this turn." };
    }
    return { valid: true };
  }

  if (action.type === "pass_turn") {
    if (state.phase !== "move") {
      return { valid: false, reason: "You must roll the dice first." };
    }
    const moves = computeLegalMoves(state, state.currentTurn, state.remainingDice);
    if (moves.length > 0) {
      return { valid: false, reason: "You still have legal moves remaining." };
    }
    return { valid: true };
  }

  if (action.type === "move") {
    if (state.phase !== "move") {
      return { valid: false, reason: "Roll the dice before moving a checker." };
    }
    const legal = computeLegalMoves(state, state.currentTurn, state.remainingDice);
    const match = legal.some(
      (m) => m.from === action.from && m.to === action.to && m.die === action.die
    );
    if (!match) {
      if (state.bar[state.currentTurn] > 0 && action.from !== "bar") {
        return {
          valid: false,
          reason: "You must re-enter checkers from the bar first.",
        };
      }
      return {
        valid: false,
        reason: "That move is not legal with the remaining dice.",
      };
    }
    return { valid: true };
  }

  return { valid: false, reason: "Unknown Backgammon action." };
}

export const engine: GameEngine<BgState, BgView, BgAction> = {
  slug: "backgammon",

  createInitialState(players, _config, seed) {
    if (players.length !== 2) {
      throw new Error(
        `Backgammon requires exactly 2 players (received ${players.length}).`
      );
    }

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const resolvedSeed = seed ?? randomSeed();
    const statusText = `${seats[0].name} (Ivory) to roll.`;

    const state: BgState = {
      players: seats,
      points: createInitialPoints(),
      bar: { ivory: 0, espresso: 0 },
      borneOff: { ivory: 0, espresso: 0 },
      currentTurn: "ivory",
      phase: "roll",
      dice: null,
      lastDice: null,
      lastDiceOwner: null,
      remainingDice: [],
      rollNumber: 0,
      moveNumber: 0,
      turnNumber: 1,
      lastMessage: "Roll the dice to begin.",
      lastMove: null,
      lastRollBlocked: false,
      statusText,
      result: null,
      seed: resolvedSeed,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} (Ivory) vs ${seats[1].name} (Espresso) — Backgammon begins!`,
        payload: {
          ivoryPlayerId: seats[0].id,
          espressoPlayerId: seats[1].id,
        },
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    return getActiveIds(state);
  },

  getLegalActions(state, playerId) {
    return computeLegalActionsForState(state, playerId);
  },

  validateAction(state, playerId, action) {
    return validateBgAction(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validateBgAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const color = state.currentTurn;
    const opp = opponentColor(color);
    const actor = getPlayerForColor(state, color);
    const nextPlayer = getPlayerForColor(state, opp);

    if (action.type === "roll") {
      const rng = createRng(nextSeed(state.seed, "roll:" + state.turnNumber));
      const d1 = Math.floor(rng() * 6) + 1;
      const d2 = Math.floor(rng() * 6) + 1;
      const isDoubles = d1 === d2;
      const remainingDice = isDoubles ? [d1, d1, d1, d1] : [d1, d2];
      const nextRollNumber = state.rollNumber + 1;
      const rolled: [number, number] = [d1, d2];

      const legalMoves = computeLegalMoves(state, color, remainingDice);

      if (legalMoves.length === 0) {
        const blockedMsg = "No legal moves — turn passes";
        const statusText = `${actor.name} rolled ${d1}–${d2} (${blockedMsg}). ${nextPlayer.name} to roll.`;
        const nextState: BgState = {
          ...state,
          currentTurn: opp,
          phase: "roll",
          dice: null,
          lastDice: rolled,
          lastDiceOwner: color,
          remainingDice: [],
          rollNumber: nextRollNumber,
          turnNumber: state.turnNumber + 1,
          lastMessage: blockedMsg,
          lastRollBlocked: true,
          statusText,
        };

        // Keep dice_roll last so eventSound plays the dice effect
        const events: GameEvent[] = [
          makeEvent("dice_roll", {
            actorId: actor.id,
            message: `${actor.name} rolled ${d1}–${d2}. ${blockedMsg}.`,
            payload: { dice: rolled, blocked: true, doubles: isDoubles },
          }),
        ];

        return { state: nextState, events };
      }

      const rollMsg = isDoubles
        ? `${actor.name} rolled double ${d1}s! (4 moves)`
        : `${actor.name} rolled ${d1} & ${d2}`;
      const statusText = `${rollMsg} — ${remainingDice.length} ${remainingDice.length === 1 ? "move" : "moves"} left.`;

      const nextState: BgState = {
        ...state,
        phase: "move",
        dice: rolled,
        lastDice: rolled,
        lastDiceOwner: color,
        remainingDice,
        rollNumber: nextRollNumber,
        lastMessage: rollMsg,
        lastRollBlocked: false,
        statusText,
      };

      const events: GameEvent[] = [
        makeEvent("dice_roll", {
          actorId: actor.id,
          message: rollMsg,
          payload: { dice: rolled, blocked: false, doubles: isDoubles },
        }),
      ];

      return { state: nextState, events };
    }

    if (action.type === "pass_turn") {
      const msg = "No legal moves — turn passes";
      const nextState: BgState = {
        ...state,
        currentTurn: opp,
        phase: "roll",
        dice: null,
        remainingDice: [],
        turnNumber: state.turnNumber + 1,
        lastMessage: msg,
        lastRollBlocked: true,
        statusText: `${actor.name}: ${msg}. ${nextPlayer.name} to roll.`,
      };

      const events: GameEvent[] = [
        makeEvent("turn_change", {
          actorId: nextPlayer.id,
          message: `${actor.name} passed. ${nextPlayer.name} to roll.`,
        }),
      ];

      return { state: nextState, events };
    }

    // Move action
    const { position: nextPos, hit } = applySingleMove(state, color, action);
    const nextRemaining = removeOneDie(state.remainingDice, action.die);
    const nextMoveNumber = state.moveNumber + 1;
    const fromLabel = formatPointLabel(action.from, color);
    const toLabel = formatPointLabel(action.to, color);

    const lastMove = {
      from: action.from,
      to: action.to,
      die: action.die,
      color,
      hit,
      moveNumber: nextMoveNumber,
    };

    const moveDesc = hit
      ? `${actor.name} moved ${fromLabel} → ${toLabel} and hit a blot!`
      : action.to === "off"
        ? `${actor.name} bore off from ${fromLabel} (${action.die}).`
        : `${actor.name} moved ${fromLabel} → ${toLabel} (${action.die}).`;

    const moveEvent = makeEvent(hit ? "piece_capture" : "piece_move", {
      actorId: actor.id,
      targetId: hit ? nextPlayer.id : null,
      message: moveDesc,
      payload: {
        from: action.from,
        to: action.to,
        die: action.die,
        hit,
        color,
      },
    });

    // Check victory
    if (nextPos.borneOff[color] >= TOTAL_CHECKERS) {
      const { result, winType, pointsWon } = buildGameResult(
        state,
        color,
        nextPos
      );
      const nextState: BgState = {
        ...state,
        points: nextPos.points,
        bar: nextPos.bar,
        borneOff: nextPos.borneOff,
        phase: "finished",
        dice: null,
        remainingDice: [],
        moveNumber: nextMoveNumber,
        lastMove,
        lastMessage: result.summary,
        lastRollBlocked: false,
        statusText: result.summary,
        result,
      };

      const events: GameEvent[] = [
        moveEvent,
        makeEvent("game_over", {
          actorId: actor.id,
          message: result.summary,
          payload: { winType, pointsWon, winners: result.winners },
        }),
      ];

      return { state: nextState, events };
    }

    // Check if turn ends (no remaining dice or no legal moves left)
    const furtherMoves =
      nextRemaining.length > 0
        ? computeLegalMoves(nextPos, color, nextRemaining)
        : [];

    if (nextRemaining.length === 0 || furtherMoves.length === 0) {
      const blockedRemaining = nextRemaining.length > 0;
      const lastMessage = blockedRemaining
        ? "No legal moves — turn passes"
        : moveDesc;
      const statusText = blockedRemaining
        ? `${moveDesc} No legal moves left — ${nextPlayer.name} (${colorLabel(opp)}) to roll.`
        : `${nextPlayer.name} (${colorLabel(opp)}) to roll.`;

      const nextState: BgState = {
        ...state,
        points: nextPos.points,
        bar: nextPos.bar,
        borneOff: nextPos.borneOff,
        currentTurn: opp,
        phase: "roll",
        dice: null,
        remainingDice: [],
        moveNumber: nextMoveNumber,
        turnNumber: state.turnNumber + 1,
        lastMove,
        lastMessage,
        lastRollBlocked: blockedRemaining,
        statusText,
      };

      // Keep moveEvent last so eventSound plays piece_move / piece_capture
      return { state: nextState, events: [moveEvent] };
    }

    // More moves remain in this turn
    const statusText = `${actor.name} (${colorLabel(color)}) to move — dice left: ${formatDiceList(nextRemaining)}.`;
    const nextState: BgState = {
      ...state,
      points: nextPos.points,
      bar: nextPos.bar,
      borneOff: nextPos.borneOff,
      remainingDice: nextRemaining,
      moveNumber: nextMoveNumber,
      lastMove,
      lastMessage: moveDesc,
      lastRollBlocked: false,
      statusText,
    };

    return { state: nextState, events: [moveEvent] };
  },

  sanitizeState(state, viewerId) {
    const [p0, p1] = state.players;
    const playerColors: Record<string, BgColor> = {
      [p0.id]: "ivory",
      [p1.id]: "espresso",
    };
    const viewerColor =
      viewerId && viewerId in playerColors ? playerColors[viewerId] : null;

    const pips: BgCounts = {
      ivory: computePipCount(state.points, state.bar, "ivory"),
      espresso: computePipCount(state.points, state.bar, "espresso"),
    };

    const scores = state.result
      ? { ...state.result.scores }
      : {
          [p0.id]: state.borneOff.ivory,
          [p1.id]: state.borneOff.espresso,
        };

    return {
      slug: "backgammon",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: getActiveIds(state),
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores,
      points: [...state.points],
      bar: { ...state.bar },
      borneOff: { ...state.borneOff },
      pips,
      currentTurn: state.currentTurn,
      dice: state.dice ? [state.dice[0], state.dice[1]] : null,
      lastDice: state.lastDice ? [state.lastDice[0], state.lastDice[1]] : null,
      lastDiceOwner: state.lastDiceOwner,
      remainingDice: [...state.remainingDice],
      rollNumber: state.rollNumber,
      moveNumber: state.moveNumber,
      lastMessage: state.lastMessage,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      lastRollBlocked: state.lastRollBlocked,
      viewerColor,
      playerColors,
    };
  },

  getResult(state) {
    return state.result;
  },
};
