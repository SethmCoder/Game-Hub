import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawHeader,
  drawStone,
  drawWoodPanel,
  text,
} from "./shared";

const W = 760;
const H = 860;
const PLAYER = 1;
const COMPUTER = 2;

/*
 0 -------- 1 -------- 2
 |          |          |
 |   3 ---- 4 ---- 5   |
 |   |      |      |   |
 |   |  6 - 7 - 8  |   |
 |   |  |       |  |   |
 9 - 10- 11     12-13-14
 |   |  |       |  |   |
 |   |  15- 16- 17 |   |
 |   |      |      |   |
 |   18---- 19---- 20  |
 |          |          |
 21------- 22-------- 23
*/
const GRID: [number, number][] = [
  [0, 0], [3, 0], [6, 0],
  [1, 1], [3, 1], [5, 1],
  [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3],
  [2, 4], [3, 4], [4, 4],
  [1, 5], [3, 5], [5, 5],
  [0, 6], [3, 6], [6, 6],
];

const ADJ: number[][] = [
  [1, 9],
  [0, 2, 4],
  [1, 14],
  [4, 10],
  [1, 3, 5, 7],
  [4, 13],
  [7, 11],
  [4, 6, 8],
  [7, 12],
  [0, 10, 21],
  [3, 9, 11, 18],
  [6, 10, 15],
  [8, 13, 17],
  [5, 12, 14, 20],
  [2, 13, 23],
  [11, 16],
  [15, 17, 19],
  [12, 16],
  [10, 19],
  [16, 18, 20, 22],
  [13, 19],
  [9, 22],
  [19, 21, 23],
  [14, 22],
];

const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11],
  [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7],
  [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];

const BOARD_LEFT = 130;
const BOARD_TOP = 140;
const UNIT = 83;

interface Move {
  from: number;
  to: number;
}

interface State {
  status: VideoStatus;
  board: number[];
  turn: number;
  toPlace: [number, number];
  removing: boolean;
  removalsLeft: number;
  selected: number;
  aiTimer: number;
  lastFrom: number;
  lastTo: number;
  lastRemoved: number;
  hover: number;
  winner: number;
  result: string;
  message: string;
  moves: number;
  quiet: number;
  repetitions: Record<string, number>;
  capturedByPlayer: number;
  capturedByComputer: number;
  millFlash: number[];
}

function create(): State {
  return {
    status: "ready",
    board: Array(24).fill(0),
    turn: PLAYER,
    toPlace: [9, 9],
    removing: false,
    removalsLeft: 0,
    selected: -1,
    aiTimer: 0,
    lastFrom: -1,
    lastTo: -1,
    lastRemoved: -1,
    hover: -1,
    winner: 0,
    result: "",
    message: "Place your nine pieces. Three in a line forms a mill and lets you remove an opposing piece.",
    moves: 0,
    quiet: 0,
    repetitions: {},
    capturedByPlayer: 0,
    capturedByComputer: 0,
    millFlash: [],
  };
}

function point(i: number): { x: number; y: number } {
  return { x: BOARD_LEFT + GRID[i][0] * UNIT, y: BOARD_TOP + GRID[i][1] * UNIT };
}

function opponent(who: number): number {
  return who === PLAYER ? COMPUTER : PLAYER;
}

function onBoard(board: number[], who: number): number {
  return board.filter((v) => v === who).length;
}

function handIndex(who: number): number {
  return who === PLAYER ? 0 : 1;
}

function placementDone(toPlace: [number, number]): boolean {
  return toPlace[0] === 0 && toPlace[1] === 0;
}

function canFly(board: number[], toPlace: [number, number], who: number): boolean {
  return placementDone(toPlace) && onBoard(board, who) === 3;
}

function millsAt(board: number[], pos: number, who: number): number[][] {
  if (board[pos] !== who) return [];
  return MILLS.filter((m) => m.includes(pos) && m.every((p) => board[p] === who));
}

function inMill(board: number[], pos: number): boolean {
  const who = board[pos];
  if (!who) return false;
  return MILLS.some((m) => m.includes(pos) && m.every((p) => board[p] === who));
}

function removable(board: number[], victim: number): number[] {
  const pieces: number[] = [];
  for (let i = 0; i < 24; i++) if (board[i] === victim) pieces.push(i);
  const free = pieces.filter((i) => !inMill(board, i));
  return free.length > 0 ? free : pieces;
}

function legalMoves(board: number[], toPlace: [number, number], who: number): Move[] {
  const moves: Move[] = [];
  if (toPlace[handIndex(who)] > 0) {
    for (let i = 0; i < 24; i++) if (board[i] === 0) moves.push({ from: -1, to: i });
    return moves;
  }
  const fly = canFly(board, toPlace, who);
  for (let from = 0; from < 24; from++) {
    if (board[from] !== who) continue;
    if (fly) {
      for (let to = 0; to < 24; to++) if (board[to] === 0) moves.push({ from, to });
    } else {
      for (const to of ADJ[from]) if (board[to] === 0) moves.push({ from, to });
    }
  }
  return moves;
}

function applyMove(board: number[], toPlace: [number, number], move: Move, who: number): number {
  if (move.from >= 0) board[move.from] = 0;
  else toPlace[handIndex(who)]--;
  board[move.to] = who;
  return millsAt(board, move.to, who).length;
}

function positionKey(s: State): string {
  return `${s.board.join("")}|${s.turn}|${s.toPlace.join("")}|${s.removing ? 1 : 0}`;
}

function finish(s: State, winner: number, draw: boolean, reason: string): void {
  s.winner = draw ? 3 : winner;
  s.removing = false;
  s.selected = -1;
  s.message = reason;
  if (draw) {
    s.status = "over";
    s.result = "Draw";
  } else if (winner === PLAYER) {
    s.status = "won";
    s.result = "You won";
  } else {
    s.status = "over";
    s.result = "Computer wins";
  }
}

function checkLoss(s: State, who: number): boolean {
  // who is the player about to move
  if (placementDone(s.toPlace) && onBoard(s.board, who) < 3) {
    const winner = opponent(who);
    finish(
      s,
      winner,
      false,
      who === PLAYER ? "You were reduced to fewer than three pieces." : "The computer was reduced to fewer than three pieces."
    );
    return true;
  }
  if (!s.removing && legalMoves(s.board, s.toPlace, who).length === 0) {
    const winner = opponent(who);
    finish(s, winner, false, who === PLAYER ? "You have no legal move." : "The computer has no legal move.");
    return true;
  }
  return false;
}

function recordRepetition(s: State): boolean {
  if (!placementDone(s.toPlace)) return false;
  const k = positionKey(s);
  s.repetitions[k] = (s.repetitions[k] ?? 0) + 1;
  if (s.repetitions[k] >= 3) {
    finish(s, 0, true, "The same position occurred three times.");
    return true;
  }
  if (s.quiet >= 100) {
    finish(s, 0, true, "No piece was captured for 50 moves by each side.");
    return true;
  }
  return false;
}

function passTurn(s: State): void {
  s.turn = opponent(s.turn);
  s.selected = -1;
  if (recordRepetition(s)) return;
  if (checkLoss(s, s.turn)) return;
  if (s.turn === COMPUTER) {
    s.aiTimer = 0.55;
    s.message = "Computer is thinking…";
  } else {
    s.message = describePlayerTurn(s);
  }
}

function describePlayerTurn(s: State): string {
  if (s.removing) return "Mill! Click an opposing piece to remove it. Pieces in a mill are protected unless all are in mills.";
  if (s.toPlace[0] > 0) return `Place a piece on an empty point. Pieces left to place: ${s.toPlace[0]}.`;
  if (canFly(s.board, s.toPlace, PLAYER)) return "You have three pieces and may fly to any empty point.";
  if (s.selected >= 0) return "Click a highlighted point to move the selected piece.";
  return "Select one of your pieces, then click an adjacent empty point.";
}

function afterPlacementOrMove(s: State, move: Move, who: number, mills: number): void {
  s.lastFrom = move.from;
  s.lastTo = move.to;
  s.moves++;
  if (mills > 0) {
    s.millFlash = millsAt(s.board, move.to, who).flat();
    const targets = removable(s.board, opponent(who));
    if (targets.length > 0) {
      s.removing = true;
      s.removalsLeft = Math.min(mills, targets.length);
      if (who === PLAYER) s.message = describePlayerTurn(s);
      else {
        s.aiTimer = 0.45;
        s.message = "Computer formed a mill and is choosing a piece to remove…";
      }
      return;
    }
  } else {
    s.millFlash = [];
    s.quiet++;
  }
  passTurn(s);
}

function removePiece(s: State, pos: number, who: number): void {
  const victim = opponent(who);
  if (!removable(s.board, victim).includes(pos)) return;
  s.board[pos] = 0;
  s.lastRemoved = pos;
  s.quiet = 0;
  if (who === PLAYER) s.capturedByPlayer++;
  else s.capturedByComputer++;
  s.removalsLeft--;
  const remaining = removable(s.board, victim);
  if (s.removalsLeft > 0 && remaining.length > 0 && onBoard(s.board, victim) > 0) {
    if (who === COMPUTER) s.aiTimer = 0.35;
    return;
  }
  s.removing = false;
  s.removalsLeft = 0;
  // Loss by fewer than 3 pieces is checked when the victim's turn begins, after placement ends.
  passTurn(s);
}

function potentialMills(board: number[], who: number): number {
  let count = 0;
  for (const m of MILLS) {
    let mine = 0;
    let empty = 0;
    for (const p of m) {
      if (board[p] === who) mine++;
      else if (board[p] === 0) empty++;
    }
    if (mine === 2 && empty === 1) count++;
  }
  return count;
}

function evaluate(board: number[], toPlace: [number, number], perspective: number): number {
  const opp = opponent(perspective);
  const mine = onBoard(board, perspective) + toPlace[handIndex(perspective)];
  const theirs = onBoard(board, opp) + toPlace[handIndex(opp)];
  let score = (mine - theirs) * 120;
  let closedMine = 0;
  let closedTheirs = 0;
  for (const m of MILLS) {
    if (m.every((p) => board[p] === perspective)) closedMine++;
    if (m.every((p) => board[p] === opp)) closedTheirs++;
  }
  score += (closedMine - closedTheirs) * 18;
  score += (potentialMills(board, perspective) - potentialMills(board, opp)) * 16;
  const mobMine = legalMoves(board, toPlace, perspective).length;
  const mobOpp = legalMoves(board, toPlace, opp).length;
  score += (mobMine - mobOpp) * 2;
  if (placementDone(toPlace)) {
    if (onBoard(board, opp) < 3) score += 10000;
    if (onBoard(board, perspective) < 3) score -= 10000;
    if (mobOpp === 0) score += 8000;
    if (mobMine === 0) score -= 8000;
  }
  // Double threats
  for (let i = 0; i < 24; i++) {
    if (board[i] !== 0) continue;
    let threats = 0;
    for (const m of MILLS) {
      if (!m.includes(i)) continue;
      if (m.every((p) => p === i || board[p] === perspective)) threats++;
    }
    if (threats >= 2) score += 25;
  }
  const junctions = [1, 4, 7, 10, 13, 16, 19, 22];
  for (const j of junctions) {
    if (board[j] === perspective) score += 3;
    if (board[j] === opp) score -= 3;
  }
  return score;
}

interface Sim {
  board: number[];
  toPlace: [number, number];
}

function cloneSim(board: number[], toPlace: [number, number]): Sim {
  return { board: board.slice(), toPlace: [toPlace[0], toPlace[1]] };
}

/** Choose removal that hurts opponent most, evaluated from remover's perspective. */
function bestRemoval(sim: Sim, remover: number): number {
  const options = removable(sim.board, opponent(remover));
  let best = options[0] ?? -1;
  let bestScore = -Infinity;
  for (const pos of options) {
    const saved = sim.board[pos];
    sim.board[pos] = 0;
    const score = evaluate(sim.board, sim.toPlace, remover) + Math.random();
    sim.board[pos] = saved;
    if (score > bestScore) {
      bestScore = score;
      best = pos;
    }
  }
  return best;
}

interface SearchLimit {
  nodes: number;
  max: number;
}

function search(
  sim: Sim,
  turn: number,
  depth: number,
  alpha: number,
  beta: number,
  perspective: number,
  limit: SearchLimit,
  pendingRemoval: number
): number {
  limit.nodes++;
  if (pendingRemoval > 0) {
    const options = removable(sim.board, opponent(turn));
    if (options.length === 0) {
      // no removal possible
    } else {
      const maximizing = turn === perspective;
      let best = maximizing ? -Infinity : Infinity;
      for (const pos of options) {
        const saved = sim.board[pos];
        sim.board[pos] = 0;
        const value =
          pendingRemoval > 1
            ? search(sim, turn, depth, alpha, beta, perspective, limit, pendingRemoval - 1)
            : search(sim, opponent(turn), depth - 1, alpha, beta, perspective, limit, 0);
        sim.board[pos] = saved;
        if (maximizing) {
          best = Math.max(best, value);
          alpha = Math.max(alpha, best);
        } else {
          best = Math.min(best, value);
          beta = Math.min(beta, best);
        }
        if (beta <= alpha || limit.nodes > limit.max) break;
      }
      return best;
    }
  }

  if (placementDone(sim.toPlace)) {
    if (onBoard(sim.board, turn) < 3) return turn === perspective ? -100000 - depth : 100000 + depth;
  }
  const moves = legalMoves(sim.board, sim.toPlace, turn);
  if (moves.length === 0 && sim.toPlace[handIndex(turn)] === 0) {
    return turn === perspective ? -100000 - depth : 100000 + depth;
  }
  if (depth <= 0 || limit.nodes > limit.max || moves.length === 0) {
    return evaluate(sim.board, sim.toPlace, perspective);
  }

  const maximizing = turn === perspective;
  let best = maximizing ? -Infinity : Infinity;
  const ordered = moves
    .map((m) => {
      const c = cloneSim(sim.board, sim.toPlace);
      const mills = applyMove(c.board, c.toPlace, m, turn);
      const center = [1, 4, 7, 10, 13, 16, 19, 22].includes(m.to) ? 2 : 0;
      return { m, score: mills * 1000 + center + (m.to % 2) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, depth >= 3 ? 10 : 16);

  for (const { m } of ordered) {
    const c = cloneSim(sim.board, sim.toPlace);
    const mills = applyMove(c.board, c.toPlace, m, turn);
    const value =
      mills > 0 && removable(c.board, opponent(turn)).length > 0
        ? search(c, turn, depth, alpha, beta, perspective, limit, mills)
        : search(c, opponent(turn), depth - 1, alpha, beta, perspective, limit, 0);
    if (maximizing) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha || limit.nodes > limit.max) break;
  }
  return best;
}

function chooseAiMove(s: State): Move | null {
  const moves = legalMoves(s.board, s.toPlace, COMPUTER)
    .map((m) => {
      const c = cloneSim(s.board, s.toPlace);
      const mills = applyMove(c.board, c.toPlace, m, COMPUTER);
      return { m, score: mills * 1000 + evaluate(c.board, c.toPlace, COMPUTER) };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.m);
  if (moves.length === 0) return null;
  const depth = moves.length > 24 ? 2 : 3;
  const limit: SearchLimit = { nodes: 0, max: 3500 };
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const c = cloneSim(s.board, s.toPlace);
    const mills = applyMove(c.board, c.toPlace, m, COMPUTER);
    let value: number;
    if (mills > 0 && removable(c.board, PLAYER).length > 0) {
      value = search(c, COMPUTER, depth, -Infinity, Infinity, COMPUTER, limit, mills);
    } else {
      value = search(c, PLAYER, depth - 1, -Infinity, Infinity, COMPUTER, limit, 0);
    }
    value += Math.random() * 2;
    if (value > bestScore) {
      bestScore = value;
      best = m;
    }
    if (limit.nodes > limit.max) break;
  }
  return best;
}

function hitPoint(x: number, y: number): number {
  let best = -1;
  let bestD = 30;
  for (let i = 0; i < 24; i++) {
    const p = point(i);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function playerMove(s: State, move: Move): void {
  const legal = legalMoves(s.board, s.toPlace, PLAYER);
  if (!legal.some((m) => m.from === move.from && m.to === move.to)) return;
  const mills = applyMove(s.board, s.toPlace, move, PLAYER);
  afterPlacementOrMove(s, move, PLAYER, mills);
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.hover = hitPoint(input.pointer.x, input.pointer.y);

  if (s.turn === COMPUTER) {
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    if (s.removing) {
      const sim = cloneSim(s.board, s.toPlace);
      const pos = bestRemoval(sim, COMPUTER);
      if (pos >= 0) removePiece(s, pos, COMPUTER);
      else {
        s.removing = false;
        passTurn(s);
      }
      return;
    }
    const move = chooseAiMove(s);
    if (!move) {
      checkLoss(s, COMPUTER);
      if (s.status === "playing") passTurn(s);
      return;
    }
    const legal = legalMoves(s.board, s.toPlace, COMPUTER);
    const chosen = legal.some((m) => m.from === move.from && m.to === move.to) ? move : legal[0];
    if (!chosen) {
      if (!checkLoss(s, COMPUTER)) passTurn(s);
      return;
    }
    const mills = applyMove(s.board, s.toPlace, chosen, COMPUTER);
    afterPlacementOrMove(s, chosen, COMPUTER, mills);
    return;
  }

  if (!input.pointer.released) return;
  const pos = hitPoint(input.pointer.x, input.pointer.y);
  if (pos < 0) {
    s.selected = -1;
    return;
  }

  if (s.removing) {
    if (s.board[pos] === COMPUTER && removable(s.board, COMPUTER).includes(pos)) {
      removePiece(s, pos, PLAYER);
    } else if (s.board[pos] === COMPUTER) {
      s.message = "That piece is in a mill. Remove a piece outside a mill.";
    } else {
      s.message = "Click one of the computer's pieces to remove it.";
    }
    return;
  }

  if (s.toPlace[0] > 0) {
    if (s.board[pos] === 0) playerMove(s, { from: -1, to: pos });
    else s.message = "Choose an empty point.";
    return;
  }

  if (s.board[pos] === PLAYER) {
    s.selected = pos;
    s.message = describePlayerTurn(s);
    return;
  }
  if (s.selected >= 0 && s.board[pos] === 0) {
    const legal = legalMoves(s.board, s.toPlace, PLAYER);
    if (legal.some((m) => m.from === s.selected && m.to === pos)) {
      playerMove(s, { from: s.selected, to: pos });
    } else {
      s.message = "That piece cannot move there. Choose a highlighted point.";
    }
    return;
  }
  s.message = describePlayerTurn(s);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  const phase = !placementDone(s.toPlace) ? "Placement" : canFly(s.board, s.toPlace, s.turn) ? "Flying" : "Movement";
  drawHeader(
    ctx,
    W,
    "Nine Men's Morris",
    `${phase} phase · Form mills to capture`,
    finished ? "over" : s.turn === PLAYER ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.removing && s.turn === PLAYER ? "Remove a piece" : s.turn === PLAYER ? "Your turn" : "Computer's turn"
  );

  drawWoodPanel(ctx, 70, 96, 620, 620, 24, "maple");

  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(58, 32, 14, 0.82)";
  ctx.lineWidth = 5;
  ctx.shadowColor = "rgba(255, 235, 200, 0.25)";
  ctx.shadowOffsetY = 1;
  const segments = new Set<string>();
  for (let i = 0; i < 24; i++) {
    for (const j of ADJ[i]) {
      const k = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (segments.has(k)) continue;
      segments.add(k);
      const a = point(i);
      const b = point(j);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.shadowOffsetY = 0;

  for (const m of MILLS) {
    if (m.every((p) => s.board[p] !== 0 && s.board[p] === s.board[m[0]])) {
      const a = point(m[0]);
      const b = point(m[2]);
      ctx.strokeStyle = s.board[m[0]] === PLAYER ? "rgba(255, 214, 120, 0.75)" : "rgba(120, 180, 230, 0.75)";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  const playerTurn = s.status === "playing" && s.turn === PLAYER;
  const targets = new Set<number>();
  if (playerTurn && !s.removing) {
    if (s.toPlace[0] > 0) {
      for (let i = 0; i < 24; i++) if (s.board[i] === 0) targets.add(i);
    } else if (s.selected >= 0) {
      for (const m of legalMoves(s.board, s.toPlace, PLAYER)) if (m.from === s.selected) targets.add(m.to);
    }
  }
  const removableSet = new Set(playerTurn && s.removing ? removable(s.board, COMPUTER) : []);

  for (let i = 0; i < 24; i++) {
    const p = point(i);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#4a2b16";
    ctx.fill();

    if (targets.has(i)) {
      const hovered = s.hover === i;
      ctx.beginPath();
      ctx.arc(p.x, p.y, hovered ? 17 : 13, 0, Math.PI * 2);
      ctx.fillStyle = hovered ? "rgba(255, 220, 140, 0.55)" : "rgba(255, 220, 140, 0.28)";
      ctx.fill();
      ctx.strokeStyle = "rgba(90, 52, 16, 0.6)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (i === s.lastTo || i === s.lastFrom) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 27, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 214, 120, 0.9)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (i === s.lastRemoved && s.board[i] === 0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(217, 107, 95, 0.7)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (s.board[i] !== 0) {
      const selected = s.selected === i;
      drawStone(ctx, p.x, p.y, 21, s.board[i] === PLAYER, s.board[i] === PLAYER ? undefined : "#365f88");
      if (selected) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
        ctx.strokeStyle = "#fff0bf";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      if (removableSet.has(i)) {
        const pulse = 24 + Math.sin(time * 6) * 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(230, 100, 88, 0.95)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  // Reserves
  const reserveY = 748;
  text(ctx, "To place", 92, reserveY - 22, 13, THEME.dim, "left", 600);
  for (let i = 0; i < s.toPlace[0]; i++) drawStone(ctx, 104 + i * 27, reserveY + 4, 11, true);
  for (let i = 0; i < s.toPlace[1]; i++) drawStone(ctx, W - 104 - i * 27, reserveY + 4, 11, false, "#365f88");
  text(ctx, "To place", W - 92, reserveY - 22, 13, THEME.dim, "right", 600);
  text(ctx, `You: ${onBoard(s.board, PLAYER)} on board`, 92, 790, 15, THEME.goldSoft, "left", 700);
  text(ctx, `Computer: ${onBoard(s.board, COMPUTER)} on board`, W - 92, 790, 15, "#8fc0ea", "right", 700);
  text(ctx, s.message, W / 2, 826, 14, THEME.muted, "center", 600);

  if (finished) {
    const label = s.winner === 3 ? "Draw" : s.winner === PLAYER ? "You won Nine Men's Morris" : "Computer won Nine Men's Morris";
    drawEndBanner(ctx, W, 690, label, s.winner === PLAYER);
  }
}

export const nineMensMorris: VideoDefinition<State> = {
  slug: "nine-mens-morris",
  width: W,
  height: H,
  hint: "Place pieces, then move along the lines. Make a mill of three to remove an opposing piece. Reduce the computer to two pieces or block all its moves.",
  startLabel: "Click to start",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    const mine = onBoard(s.board, PLAYER);
    const theirs = onBoard(s.board, COMPUTER);
    return {
      score: s.capturedByPlayer * 100 + mine * 10 + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Nine Men's Morris",
      message: finished ? s.message : s.removing && s.turn === PLAYER ? "Remove a piece" : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "You", value: `${mine} + ${s.toPlace[0]}` },
        { label: "Computer", value: `${theirs} + ${s.toPlace[1]}` },
        { label: "Captured", value: `${s.capturedByPlayer}–${s.capturedByComputer}` },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? `You won Nine Men's Morris. ${s.message}`
          : s.winner === COMPUTER
            ? `Computer won Nine Men's Morris. ${s.message}`
            : `Nine Men's Morris ended in a draw. ${s.message}`
        : `Nine Men's Morris in progress. You have ${mine} pieces on the board; the computer has ${theirs}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
