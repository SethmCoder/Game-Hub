import { type FrameInput, type VideoDefinition, type VideoStatus } from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawButton,
  drawEndBanner,
  drawFooter,
  drawHeader,
  drawStone,
  drawWoodPanel,
  inside,
  text,
  type ButtonSpec,
} from "./shared";

const W = 900;
const H = 680;
const PLAYER = 1;
const COMPUTER = 2;

/** Shared path index 0..13. Players also have off-board -1 and borne-off 14. */
const ROSETTES = new Set([3, 7, 13]);

interface Piece {
  pos: number;
}

interface State {
  status: VideoStatus;
  player: Piece[];
  computer: Piece[];
  turn: number;
  roll: number;
  rolled: boolean;
  dice: number[];
  extra: boolean;
  think: number;
  message: string;
  hover: number;
}

function create(): State {
  return {
    status: "ready",
    player: Array.from({ length: 7 }, () => ({ pos: -1 })),
    computer: Array.from({ length: 7 }, () => ({ pos: -1 })),
    turn: PLAYER,
    roll: 0,
    rolled: false,
    dice: [0, 0, 0, 0],
    extra: false,
    think: 0,
    message: "Roll the four dice.",
    hover: -1,
  };
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function rollDice(): { dice: number[]; total: number } {
  const dice = Array.from({ length: 4 }, () => (Math.random() < 0.5 ? 1 : 0));
  return { dice, total: dice.reduce<number>((a, b) => a + b, 0) };
}

function occupied(pieces: Piece[], pos: number, skip = -1): boolean {
  return pieces.some((p, i) => i !== skip && p.pos === pos);
}

function canLand(mine: Piece[], theirs: Piece[], index: number, roll: number): boolean {
  const piece = mine[index];
  if (piece.pos >= 14) return false;
  const dest = piece.pos < 0 ? roll - 1 : piece.pos + roll;
  if (dest > 14) return false;
  if (dest === 14) return piece.pos >= 0;
  if (occupied(mine, dest, index)) return false;
  if (dest >= 4 && dest <= 11 && ROSETTES.has(dest) && occupied(theirs, dest)) return false;
  return true;
}

function legalPieces(mine: Piece[], theirs: Piece[], roll: number): number[] {
  if (roll <= 0) return [];
  const ids: number[] = [];
  for (let i = 0; i < mine.length; i++) if (canLand(mine, theirs, i, roll)) ids.push(i);
  return ids;
}

function applyMove(s: State, who: number, index: number): void {
  const mine = who === PLAYER ? s.player : s.computer;
  const theirs = who === PLAYER ? s.computer : s.player;
  const piece = mine[index];
  const dest = piece.pos < 0 ? s.roll - 1 : piece.pos + s.roll;
  piece.pos = dest;
  if (dest >= 4 && dest <= 11) {
    for (const other of theirs) {
      if (other.pos === dest) other.pos = -1;
    }
  }
  const borne = mine.filter((p) => p.pos >= 14).length;
  if (borne >= 7) {
    s.status = who === PLAYER ? "won" : "over";
    s.message = who === PLAYER ? "All seven of your pieces reached home." : "The computer brought all seven pieces home.";
    return;
  }
  if (dest < 14 && ROSETTES.has(dest)) {
    s.rolled = false;
    s.extra = true;
    s.message = who === PLAYER ? "Rosette. Roll again." : "Computer landed on a rosette.";
    if (who === COMPUTER) s.think = 0.5;
    return;
  }
  s.turn = who === PLAYER ? COMPUTER : PLAYER;
  s.rolled = false;
  s.extra = false;
  s.message = s.turn === PLAYER ? "Your turn. Roll the dice." : "Computer is rolling…";
  if (s.turn === COMPUTER) s.think = 0.55;
}

function chooseComputer(s: State): number {
  const options = legalPieces(s.computer, s.player, s.roll);
  let best = options[0];
  let bestScore = -Infinity;
  for (const i of options) {
    const piece = s.computer[i];
    const dest = piece.pos < 0 ? s.roll - 1 : piece.pos + s.roll;
    let score = dest;
    if (dest === 14) score += 40;
    if (ROSETTES.has(dest)) score += 18;
    if (dest >= 4 && dest <= 11 && s.player.some((p) => p.pos === dest)) score += 24;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function passIfStuck(s: State): void {
  const mine = s.turn === PLAYER ? s.player : s.computer;
  const theirs = s.turn === PLAYER ? s.computer : s.player;
  if (legalPieces(mine, theirs, s.roll).length > 0) return;
  s.message = s.roll === 0 ? "Rolled zero. Turn passes." : "No legal move. Turn passes.";
  s.turn = s.turn === PLAYER ? COMPUTER : PLAYER;
  s.rolled = false;
  if (s.turn === COMPUTER) s.think = 0.5;
}

const ROLL_BTN: ButtonSpec = { id: "roll", label: "Roll", x: 370, y: 600, w: 160, h: 44 };

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.hover = -1;

  if (s.turn === COMPUTER) {
    s.think -= dt;
    if (s.think > 0) return;
    if (!s.rolled) {
      const rolled = rollDice();
      s.dice = rolled.dice;
      s.roll = rolled.total;
      s.rolled = true;
      s.message = `Computer rolled ${s.roll}.`;
      passIfStuck(s);
      s.think = 0.45;
      return;
    }
    const choice = chooseComputer(s);
    if (choice === undefined) passIfStuck(s);
    else applyMove(s, COMPUTER, choice);
    return;
  }

  if (input.pointer.released && inside(ROLL_BTN, input.pointer.x, input.pointer.y) && !s.rolled) {
    const rolled = rollDice();
    s.dice = rolled.dice;
    s.roll = rolled.total;
    s.rolled = true;
    s.message = `You rolled ${s.roll}.`;
    passIfStuck(s);
    return;
  }
  if (input.pressed("space") && !s.rolled) {
    const rolled = rollDice();
    s.dice = rolled.dice;
    s.roll = rolled.total;
    s.rolled = true;
    s.message = `You rolled ${s.roll}.`;
    passIfStuck(s);
    return;
  }
  if (!s.rolled || !input.pointer.released) return;
  const hit = pieceAt(s, input.pointer.x, input.pointer.y, PLAYER);
  if (hit >= 0 && canLand(s.player, s.computer, hit, s.roll)) applyMove(s, PLAYER, hit);
}

function squarePos(path: number, side: "player" | "computer" | "shared"): { x: number; y: number } {
  if (path <= 3) {
    const row = side === "player" ? 430 : 150;
    return { x: 180 + path * 70, y: row };
  }
  if (path <= 11) return { x: 180 + (path - 4) * 70, y: 290 };
  return { x: 180 + (path - 12) * 70 + 420, y: side === "player" ? 430 : 150 };
}

function pieceAt(s: State, x: number, y: number, who: number): number {
  const pieces = who === PLAYER ? s.player : s.computer;
  const side = who === PLAYER ? "player" : "computer";
  for (let i = 0; i < pieces.length; i++) {
    const pos = pieces[i].pos;
    if (pos < 0 || pos >= 14) continue;
    const p = squarePos(pos, pos >= 4 && pos <= 11 ? "shared" : side);
    if (Math.hypot(x - p.x, y - p.y) < 24) return i;
  }
  if (pieces.some((p) => p.pos < 0) && Math.hypot(x - 120, y - (who === PLAYER ? 430 : 150)) < 28) {
    return pieces.findIndex((p) => p.pos < 0);
  }
  return -1;
}

function drawSquare(ctx: CanvasRenderingContext2D, x: number, y: number, rosette: boolean): void {
  ctx.fillStyle = rosette ? "#7f1d1d" : "#e7d3a1";
  ctx.fillRect(x - 26, y - 26, 52, 52);
  ctx.strokeStyle = "#6b4428";
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 26, y - 26, 52, 52);
  if (rosette) {
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, W, H);
  drawWoodPanel(ctx, 70, 100, 760, 470, 22, "walnut");
  drawHeader(ctx, W, "Royal Game of Ur", "Race seven pieces home. Rosettes grant another roll.", s.turn === PLAYER ? "player" : "computer", s.turn === PLAYER ? "Your turn" : "Computer");

  for (let path = 0; path <= 13; path++) {
    const shared = path >= 4 && path <= 11;
    if (!shared) {
      const a = squarePos(path, "computer");
      const b = squarePos(path, "player");
      drawSquare(ctx, a.x, a.y, ROSETTES.has(path));
      drawSquare(ctx, b.x, b.y, ROSETTES.has(path));
    } else {
      const p = squarePos(path, "shared");
      drawSquare(ctx, p.x, p.y, ROSETTES.has(path));
    }
  }

  const drawSide = (pieces: Piece[], who: number) => {
    const side = who === PLAYER ? "player" : "computer";
    const waiting = pieces.filter((p) => p.pos < 0).length;
    const home = pieces.filter((p) => p.pos >= 14).length;
    text(ctx, `${waiting} ready`, 120, who === PLAYER ? 470 : 190, 12, THEME.muted);
    text(ctx, `${home} home`, 760, who === PLAYER ? 470 : 190, 12, THEME.muted);
    pieces.forEach((piece, i) => {
      if (piece.pos < 0 || piece.pos >= 14) return;
      const p = squarePos(piece.pos, piece.pos >= 4 && piece.pos <= 11 ? "shared" : side);
      const legal = s.turn === who && s.rolled && canLand(who === PLAYER ? s.player : s.computer, who === PLAYER ? s.computer : s.player, i, s.roll);
      drawStone(ctx, p.x, p.y - (who === PLAYER ? 0 : 0), 16, who === PLAYER, who === PLAYER ? undefined : "#2f4f6f");
      if (legal) {
        ctx.strokeStyle = THEME.goldSoft;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    if (waiting > 0) drawStone(ctx, 120, who === PLAYER ? 430 : 150, 16, who === PLAYER, who === PLAYER ? undefined : "#2f4f6f");
  };
  drawSide(s.computer, COMPUTER);
  drawSide(s.player, PLAYER);

  s.dice.forEach((face, i) => {
    const x = 300 + i * 42;
    ctx.fillStyle = face ? "#f8f4ea" : "#3f2a1c";
    ctx.fillRect(x, 548, 32, 32);
    ctx.strokeStyle = "#d9ab4e";
    ctx.strokeRect(x, 548, 32, 32);
  });
  if (s.turn === PLAYER && !s.rolled && s.status === "playing") drawButton(ctx, ROLL_BTN, inside(ROLL_BTN, 0, 0));
  drawFooter(ctx, W, H, s.message);
  if (s.status === "won" || s.status === "over") drawEndBanner(ctx, W, 560, s.message, s.status === "won");
}

export const royalGameOfUr: VideoDefinition<State> = {
  slug: "royal-game-of-ur",
  width: W,
  height: H,
  hint: "Roll four dice and move a piece by the total. Land on a rosette to roll again. The middle row is shared, and landing on the computer sends its piece back unless it sits on a rosette. Bear off exactly.",
  startLabel: "Click to start",
  touchButtons: [{ label: "Roll", key: "space" }],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const home = s.player.filter((p) => p.pos >= 14).length;
    return {
      score: home * 80 + (s.status === "won" ? 400 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Royal Game of Ur",
      message: s.message,
      stats: [
        { label: "Home", value: `${home}/7` },
        { label: "Roll", value: s.rolled ? String(s.roll) : "—" },
      ],
      summary: s.message,
    };
  },
};
