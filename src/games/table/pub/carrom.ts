import {
  burst,
  circle,
  clamp,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";

const W = 960;
const H = 700;

type Side = "player" | "computer";
type Kind = "white" | "black" | "queen" | "striker";
type Phase = "place" | "moving" | "resolve" | "computer" | "done";

const BOARD_X = 150;
const BOARD_Y = 40;
const BOARD = 620;
const FRAME = 34;
const PLAY_L = BOARD_X + FRAME;
const PLAY_T = BOARD_Y + FRAME;
const PLAY_R = BOARD_X + BOARD - FRAME;
const PLAY_B = BOARD_Y + BOARD - FRAME;
const CX = (PLAY_L + PLAY_R) / 2;
const CY = (PLAY_T + PLAY_B) / 2;

const COIN_R = 13;
const STRIKER_R = 18;
const POCKET_R = 25;
const BASE_INSET = 62;

interface Piece {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  active: boolean;
  pocketed: boolean;
  pocketAnim: number;
  pocketX: number;
  pocketY: number;
  spin: number;
}

interface State {
  status: VideoStatus;
  phase: Phase;
  pieces: Piece[];
  turn: Side;
  strikerX: number;
  dragging: boolean;
  dragX: number;
  dragY: number;
  shotVX: number;
  shotVY: number;
  keyAngle: number;
  keyPower: number;
  timer: number;
  time: number;
  pocketed: Record<"white" | "black", number>;
  queenOwner: Side | null;
  queenPending: Side | null;
  due: Record<Side, number>;
  shotPocketed: Kind[];
  strikerPocketed: boolean;
  message: string;
  banner: string;
  bannerTimer: number;
  particles: Particle[];
  popups: Popup[];
  result: string;
  pointerX: number;
  pointerY: number;
  shots: Record<Side, number>;
  fouls: number;
  computerPlan: { x: number; vx: number; vy: number } | null;
  aiSearch: AiSearch | null;
  nextId: number;
  turnLog: string;
  movingTime: number;
  lastEvent: string;
  inputLock: number;
}

const POCKETS = [
  { x: PLAY_L + 8, y: PLAY_T + 8 },
  { x: PLAY_R - 8, y: PLAY_T + 8 },
  { x: PLAY_L + 8, y: PLAY_B - 8 },
  { x: PLAY_R - 8, y: PLAY_B - 8 },
];

function colorOf(side: Side): "white" | "black" {
  return side === "player" ? "white" : "black";
}

function baselineY(side: Side): number {
  return side === "player" ? PLAY_B - BASE_INSET : PLAY_T + BASE_INSET;
}

function makePiece(id: number, kind: Kind, x: number, y: number): Piece {
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    r: kind === "striker" ? STRIKER_R : COIN_R,
    active: true,
    pocketed: false,
    pocketAnim: 0,
    pocketX: x,
    pocketY: y,
    spin: 0,
  };
}

function initialPieces(): Piece[] {
  const pieces: Piece[] = [];
  let id = 1;
  pieces.push(makePiece(id++, "queen", CX, CY));
  const inner = 6;
  for (let i = 0; i < inner; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / inner;
    const kind: Kind = i % 2 === 0 ? "white" : "black";
    pieces.push(makePiece(id++, kind, CX + Math.cos(a) * COIN_R * 2.05, CY + Math.sin(a) * COIN_R * 2.05));
  }
  const outer = 12;
  for (let i = 0; i < outer; i++) {
    const a = -Math.PI / 2 + Math.PI / outer + (i * Math.PI * 2) / outer;
    const kind: Kind = i % 2 === 0 ? "black" : "white";
    pieces.push(makePiece(id++, kind, CX + Math.cos(a) * COIN_R * 4.1, CY + Math.sin(a) * COIN_R * 4.1));
  }
  pieces.push(makePiece(id++, "striker", CX, baselineY("player")));
  const striker = pieces[pieces.length - 1];
  striker.active = false;
  return pieces;
}

function freshState(): State {
  const pieces = initialPieces();
  return {
    status: "ready",
    phase: "place",
    pieces,
    turn: "player",
    strikerX: CX,
    dragging: false,
    dragX: 0,
    dragY: 0,
    shotVX: 0,
    shotVY: 0,
    keyAngle: -Math.PI / 2,
    keyPower: 0.6,
    timer: 0,
    time: 0,
    pocketed: { white: 0, black: 0 },
    queenOwner: null,
    queenPending: null,
    due: { player: 0, computer: 0 },
    shotPocketed: [],
    strikerPocketed: false,
    message: "Place the striker on your baseline, then drag back and release to flick.",
    banner: "",
    bannerTimer: 0,
    particles: [],
    popups: [],
    result: "",
    pointerX: CX,
    pointerY: CY,
    shots: { player: 0, computer: 0 },
    fouls: 0,
    computerPlan: null,
    aiSearch: null,
    nextId: 100,
    turnLog: "",
    movingTime: 0,
    lastEvent: "",
    inputLock: 0,
  };
}

function create(): State {
  return freshState();
}

function announce(s: State, text: string, duration = 1.5): void {
  s.banner = text;
  s.bannerTimer = duration;
}

function striker(s: State): Piece {
  return s.pieces.find((p) => p.kind === "striker") as Piece;
}

function baselineLimits(): { min: number; max: number } {
  return { min: PLAY_L + BASE_INSET + 38, max: PLAY_R - BASE_INSET - 38 };
}

function overlapsPiece(s: State, x: number, y: number, r: number, ignore?: Piece): boolean {
  return s.pieces.some(
    (p) => p !== ignore && p.active && p.kind !== "striker" && Math.hypot(p.x - x, p.y - y) < p.r + r + 1
  );
}

function freeStrikerX(s: State, side: Side, desired: number): number {
  const { min, max } = baselineLimits();
  const y = baselineY(side);
  const x0 = clamp(desired, min, max);
  if (!overlapsPiece(s, x0, y, STRIKER_R)) return x0;
  for (let d = 4; d < max - min; d += 4) {
    if (x0 + d <= max && !overlapsPiece(s, x0 + d, y, STRIKER_R)) return x0 + d;
    if (x0 - d >= min && !overlapsPiece(s, x0 - d, y, STRIKER_R)) return x0 - d;
  }
  return x0;
}

function placeStriker(s: State): void {
  const st = striker(s);
  s.strikerX = freeStrikerX(s, s.turn, s.strikerX);
  st.x = s.strikerX;
  st.y = baselineY(s.turn);
  st.vx = 0;
  st.vy = 0;
  st.active = true;
  st.pocketed = false;
  st.pocketAnim = 0;
}

function begin(s: State): void {
  if (s.status === "ready") {
    s.status = "playing";
    s.inputLock = 0.3;
    placeStriker(s);
  }
}

function spotFree(pieces: Piece[], x: number, y: number, r: number): boolean {
  if (x - r < PLAY_L || x + r > PLAY_R || y - r < PLAY_T || y + r > PLAY_B) return false;
  for (const pocket of POCKETS) {
    if (Math.hypot(pocket.x - x, pocket.y - y) < POCKET_R + r + 8) return false;
  }
  return !pieces.some((p) => p.active && Math.hypot(p.x - x, p.y - y) < p.r + r + 2);
}

function returnPiece(s: State, kind: Kind): void {
  const candidates: { x: number; y: number }[] = [{ x: CX, y: CY }];
  for (let ring = 1; ring <= 6; ring++) {
    const count = ring * 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring;
      candidates.push({ x: CX + Math.cos(a) * ring * COIN_R * 2.2, y: CY + Math.sin(a) * ring * COIN_R * 2.2 });
    }
  }
  const spot = candidates.find((c) => spotFree(s.pieces, c.x, c.y, kind === "striker" ? STRIKER_R : COIN_R)) ?? {
    x: CX,
    y: CY + 120,
  };
  const piece = makePiece(s.nextId++, kind, spot.x, spot.y);
  s.pieces.push(piece);
  burst(s.particles, spot.x, spot.y, kind === "queen" ? "#f87171" : "#fef3c7", 10, 80);
}

function clonePieces(pieces: Piece[]): Piece[] {
  return pieces.map((p) => ({ ...p }));
}

function physicsStep(pieces: Piece[], dt: number, events?: { pocket: (p: Piece) => void; hit: (x: number, y: number, force: number) => void }): void {
  for (const p of pieces) {
    if (!p.active) continue;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 0) {
      const friction = p.kind === "striker" ? 210 : 190;
      const next = Math.max(0, speed - friction * dt - speed * 0.35 * dt);
      if (next < 4) {
        p.vx = 0;
        p.vy = 0;
      } else {
        p.vx *= next / speed;
        p.vy *= next / speed;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += (p.vx - p.vy) * dt * 0.02;
    }

    for (const pocket of POCKETS) {
      if (Math.hypot(p.x - pocket.x, p.y - pocket.y) < POCKET_R - p.r * 0.15) {
        p.active = false;
        p.pocketed = true;
        p.pocketAnim = 0.001;
        p.pocketX = pocket.x;
        p.pocketY = pocket.y;
        p.vx = 0;
        p.vy = 0;
        events?.pocket(p);
        break;
      }
    }
    if (!p.active) continue;

    const bounce = 0.72;
    if (p.x - p.r < PLAY_L) {
      p.x = PLAY_L + p.r;
      p.vx = Math.abs(p.vx) * bounce;
    } else if (p.x + p.r > PLAY_R) {
      p.x = PLAY_R - p.r;
      p.vx = -Math.abs(p.vx) * bounce;
    }
    if (p.y - p.r < PLAY_T) {
      p.y = PLAY_T + p.r;
      p.vy = Math.abs(p.vy) * bounce;
    } else if (p.y + p.r > PLAY_B) {
      p.y = PLAY_B - p.r;
      p.vy = -Math.abs(p.vy) * bounce;
    }
  }

  const active = pieces.filter((p) => p.active);
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        if (!a.active || !b.active) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const min = a.r + b.r;
        if (distSq >= min * min) continue;
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const ny = dy / dist;
        const ma = a.kind === "striker" ? 2.2 : 1;
        const mb = b.kind === "striker" ? 2.2 : 1;
        const overlap = min - dist;
        const invA = 1 / ma;
        const invB = 1 / mb;
        const correction = overlap / (invA + invB);
        a.x -= nx * correction * invA;
        a.y -= ny * correction * invA;
        b.x += nx * correction * invB;
        b.y += ny * correction * invB;

        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel >= 0) continue;
        const restitution = 0.9;
        const impulse = (-(1 + restitution) * rel) / (invA + invB);
        a.vx -= impulse * nx * invA;
        a.vy -= impulse * ny * invA;
        b.vx += impulse * nx * invB;
        b.vy += impulse * ny * invB;
        if (iter === 0 && Math.abs(rel) > 60) events?.hit((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(rel));
      }
    }
  }
}

function anyMoving(pieces: Piece[]): boolean {
  return pieces.some((p) => p.active && (Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.5));
}

function countOnBoard(s: State, kind: Kind): number {
  return s.pieces.filter((p) => p.active && p.kind === kind).length;
}

function launch(s: State, side: Side, x: number, vx: number, vy: number): void {
  const st = striker(s);
  st.x = freeStrikerX(s, side, x);
  st.y = baselineY(side);
  st.vx = vx;
  st.vy = vy;
  st.active = true;
  st.pocketed = false;
  s.shotPocketed = [];
  s.strikerPocketed = false;
  s.phase = "moving";
  s.movingTime = 0;
  s.dragging = false;
  s.shots[side] += 1;
  s.message = side === "player" ? "Striker is moving…" : "Computer’s striker is moving…";
}

function checkWinner(s: State): boolean {
  for (const side of ["player", "computer"] as Side[]) {
    const color = colorOf(side);
    if (s.pocketed[color] >= 9 && s.queenOwner === side) {
      s.status = side === "player" ? "won" : "over";
      s.phase = "done";
      s.result =
        side === "player"
          ? `You won by pocketing all 9 white coins and covering the queen.`
          : `Computer won by pocketing all 9 black coins and covering the queen.`;
      announce(s, side === "player" ? "You win!" : "Computer wins", 3);
      if (side === "player") burst(s.particles, CX, CY, "#facc15", 50, 280);
      striker(s).active = false;
      return true;
    }
  }
  return false;
}

function resolveShot(s: State): void {
  const side = s.turn;
  const own = colorOf(side);
  const opp: "white" | "black" = own === "white" ? "black" : "white";
  const pocketed = s.shotPocketed;
  const ownCount = pocketed.filter((k) => k === own).length;
  const oppCount = pocketed.filter((k) => k === opp).length;
  const queenHit = pocketed.includes("queen");
  const foul = s.strikerPocketed;
  let continues = false;
  const notes: string[] = [];

  // Coins that entered pockets count for their owners.
  s.pocketed[own] += ownCount;
  s.pocketed[opp] += oppCount;

  if (foul) {
    if (side === "player") s.fouls += 1;
    notes.push("Striker pocketed: foul");
    if (s.pocketed[own] > 0) {
      s.pocketed[own] -= 1;
      returnPiece(s, own);
      notes.push("one coin returned");
    } else {
      s.due[side] += 1;
      notes.push("a coin is due");
    }
    if (queenHit || s.queenPending === side) {
      if (queenHit || !s.pieces.some((p) => p.active && p.kind === "queen")) {
        if (!s.pieces.some((p) => p.active && p.kind === "queen")) returnPiece(s, "queen");
      }
      s.queenPending = null;
      notes.push("queen returned");
    }
    continues = false;
  } else {
    if (s.due[side] > 0 && ownCount > 0) {
      const pay = Math.min(s.due[side], ownCount);
      s.due[side] -= pay;
      s.pocketed[own] -= pay;
      for (let i = 0; i < pay; i++) returnPiece(s, own);
      notes.push(`${pay} due coin${pay === 1 ? "" : "s"} returned`);
    }

    if (queenHit) {
      if (ownCount > 0 && s.pocketed[own] > 0) {
        s.queenOwner = side;
        s.queenPending = null;
        notes.push("Queen pocketed and covered");
        continues = true;
      } else if (countOnBoard(s, own) === 0) {
        returnPiece(s, "queen");
        s.queenPending = null;
        notes.push("Queen returned because no coin remains to cover it");
      } else {
        s.queenPending = side;
        notes.push("Queen pocketed — cover it with your coin");
        continues = true;
      }
    } else if (s.queenPending === side) {
      if (ownCount > 0 && s.pocketed[own] > 0) {
        s.queenOwner = side;
        s.queenPending = null;
        notes.push("Queen covered");
        continues = true;
      } else {
        returnPiece(s, "queen");
        s.queenPending = null;
        notes.push("Queen not covered and returns to the center");
      }
    }

    if (ownCount > 0 && !(s.queenPending === null && false)) {
      continues = true;
    }
    if (ownCount > 0) notes.unshift(`Pocketed ${ownCount} ${own} coin${ownCount === 1 ? "" : "s"}`);
    if (oppCount > 0) notes.push(`Pocketed ${oppCount} opponent coin${oppCount === 1 ? "" : "s"}`);
  }

  // A player cannot finish all coins unless they own the covered queen.
  if (s.pocketed[own] >= 9 && s.queenOwner !== side) {
    s.pocketed[own] -= 1;
    returnPiece(s, own);
    continues = false;
    notes.push("Last coin returned until you cover the queen");
  }
  const otherSide: Side = side === "player" ? "computer" : "player";
  if (s.pocketed[opp] >= 9 && s.queenOwner !== otherSide && !checkWinner(s)) {
    if (s.pocketed[opp] >= 9) {
      s.pocketed[opp] -= 1;
      returnPiece(s, opp);
      notes.push("Opponent’s last coin returned until the queen is covered");
    }
  }

  // Remove pocketed pieces from the list except the striker, which is reused.
  s.pieces = s.pieces.filter((p) => p.kind === "striker" || p.active);
  const st = striker(s);
  st.active = false;
  st.vx = 0;
  st.vy = 0;
  st.pocketed = false;

  if (checkWinner(s)) return;

  // Safety limit so a match always reaches a result.
  if (s.shots.player + s.shots.computer >= 100) {
    const playerProgress = s.pocketed.white + (s.queenOwner === "player" ? 3 : 0);
    const computerProgress = s.pocketed.black + (s.queenOwner === "computer" ? 3 : 0);
    if (playerProgress > computerProgress) {
      s.status = "won";
      s.result = `Shot limit reached. You won on progress, with ${s.pocketed.white} white coins against ${s.pocketed.black} black coins.`;
    } else if (computerProgress > playerProgress) {
      s.status = "over";
      s.result = `Shot limit reached. Computer won on progress, with ${s.pocketed.black} black coins against ${s.pocketed.white} white coins.`;
    } else {
      s.status = "over";
      s.result = `Shot limit reached. The game ended in a draw with ${s.pocketed.white} coins each.`;
    }
    s.phase = "done";
    striker(s).active = false;
    return;
  }

  // If no coins remain and queen cannot be resolved, avoid endless play by awarding based on coins.
  const coinsLeft = countOnBoard(s, "white") + countOnBoard(s, "black");
  if (coinsLeft === 0 && !s.pieces.some((p) => p.active && p.kind === "queen") && !s.queenOwner) {
    s.status = "over";
    s.phase = "done";
    s.result = "The board ended without a covered queen. The game is a draw.";
    return;
  }

  s.lastEvent = notes.join(" • ") || "No coin pocketed";
  if (notes.length) announce(s, notes[0] === "Striker pocketed: foul" ? "Foul! Striker pocketed" : notes[0], 1.5);

  if (continues && !foul) {
    s.message = `${side === "player" ? "You shoot" : "Computer shoots"} again. ${s.lastEvent}`;
  } else {
    s.turn = side === "player" ? "computer" : "player";
    if (s.queenPending) {
      returnPiece(s, "queen");
      s.queenPending = null;
    }
    s.message = s.turn === "player" ? "Your turn. Place the striker and flick." : "Computer’s turn.";
  }

  s.phase = "resolve";
  s.timer = 0.9;
  s.keyAngle = s.turn === "player" ? -Math.PI / 2 : Math.PI / 2;
}

function startTurn(s: State): void {
  if (s.status !== "playing") return;
  s.dragging = false;
  s.shotVX = 0;
  s.shotVY = 0;
  if (s.turn === "player") {
    s.strikerX = freeStrikerX(s, "player", s.strikerX);
    placeStriker(s);
    s.phase = "place";
    const pending = s.queenPending === "player" ? " Cover the queen by pocketing a white coin." : "";
    s.message = `Your turn. Drag the striker along the baseline to place it, then pull back and release.${pending}`;
  } else {
    s.phase = "computer";
    s.timer = 0.85;
    s.computerPlan = null;
    s.aiSearch = null;
    s.strikerX = freeStrikerX(s, "computer", CX);
    placeStriker(s);
    s.message = "Computer is aiming…";
  }
}

interface Plan {
  x: number;
  vx: number;
  vy: number;
}

function simulate(base: Piece[], side: Side, x: number, vx: number, vy: number): { pieces: Piece[]; pocketed: Kind[]; strikerPocketed: boolean } {
  const pieces = clonePieces(base.filter((p) => p.active || p.kind === "striker"));
  const st = pieces.find((p) => p.kind === "striker");
  if (!st) return { pieces, pocketed: [], strikerPocketed: false };
  st.x = x;
  st.y = baselineY(side);
  st.vx = vx;
  st.vy = vy;
  st.active = true;
  st.pocketed = false;
  const pocketed: Kind[] = [];
  let strikerPocketed = false;
  const dt = 1 / 120;
  for (let i = 0; i < 120 * 3.5; i++) {
    physicsStep(pieces, dt, {
      pocket: (p) => {
        if (p.kind === "striker") strikerPocketed = true;
        else pocketed.push(p.kind);
      },
      hit: () => undefined,
    });
    if (!anyMoving(pieces)) break;
  }
  return { pieces, pocketed, strikerPocketed };
}

interface AiShot {
  x: number;
  vx: number;
  vy: number;
  kind: Kind;
}

interface AiSearch {
  shots: AiShot[];
  index: number;
  results: (Plan & { score: number })[];
}

function buildComputerShots(s: State): AiShot[] {
  const side: Side = "computer";
  const own = colorOf(side);
  const { min, max } = baselineLimits();
  const y0 = baselineY(side);
  const ownLeft = countOnBoard(s, own);
  const wantQueen = s.queenPending !== side && !s.queenOwner && ownLeft <= 6 && s.pocketed[own] >= 1;
  const targets = s.pieces.filter(
    (p) => p.active && (p.kind === own || (p.kind === "queen" && (wantQueen || s.queenOwner === null) && s.queenPending !== side))
  );
  const positions: number[] = [];
  for (let i = 0; i <= 4; i++) positions.push(min + ((max - min) * i) / 4);

  const aimPoints: { x: number; y: number; kind: Kind }[] = [];
  for (const t of targets) {
    aimPoints.push({ x: t.x, y: t.y, kind: t.kind });
    // Ghost-ball aims that send the coin toward each pocket.
    for (const pocket of POCKETS) {
      const dx = t.x - pocket.x;
      const dy = t.y - pocket.y;
      const d = Math.hypot(dx, dy) || 1;
      aimPoints.push({
        x: t.x + (dx / d) * (t.r + STRIKER_R) * 0.92,
        y: t.y + (dy / d) * (t.r + STRIKER_R) * 0.92,
        kind: t.kind,
      });
    }
  }
  if (aimPoints.length === 0) {
    for (const pocket of POCKETS) aimPoints.push({ x: pocket.x, y: pocket.y, kind: "queen" });
  }

  // Bank aims: mirror each target across a cushion so rebounds can reach coins near the baseline.
  const bankPoints: { x: number; y: number; kind: Kind }[] = [];
  if (ownLeft <= 3 || s.queenPending === side) {
    for (const t of targets) {
      const r = STRIKER_R;
      bankPoints.push({ x: t.x, y: 2 * (PLAY_T + r) - t.y, kind: t.kind });
      bankPoints.push({ x: t.x, y: 2 * (PLAY_B - r) - t.y, kind: t.kind });
      bankPoints.push({ x: 2 * (PLAY_L + r) - t.x, y: t.y, kind: t.kind });
      bankPoints.push({ x: 2 * (PLAY_R - r) - t.x, y: t.y, kind: t.kind });
    }
  }

  // Pair each aim with striker positions that line up with it, plus a few general positions.
  const pairs: { x: number; aim: { x: number; y: number; kind: Kind } }[] = [];
  for (const aim of aimPoints) {
    const aligned = clamp(aim.x + (aim.x - CX) * 0.15, min, max);
    pairs.push({ x: freeStrikerX(s, side, aligned), aim });
  }
  for (const sx of positions.filter((_, i) => i % 2 === 0)) {
    for (const aim of aimPoints.filter((_, i) => i % 5 === 1)) pairs.push({ x: freeStrikerX(s, side, sx), aim });
  }
  for (const aim of bankPoints) {
    for (const sx of [aim.x, CX, min + (max - min) * 0.25, min + (max - min) * 0.75]) {
      pairs.push({ x: freeStrikerX(s, side, clamp(sx, min, max)), aim });
    }
  }

  const shots: AiShot[] = [];
  const speeds = s.queenPending === side || ownLeft <= 2 ? [560, 820, 1050] : [700, 950];
  for (const pair of pairs) {
    const dx = pair.aim.x - pair.x;
    const dy = pair.aim.y - y0;
    const d = Math.hypot(dx, dy) || 1;
    for (const speed of speeds) {
      shots.push({ x: pair.x, vx: (dx / d) * speed, vy: (dy / d) * speed, kind: pair.aim.kind });
    }
  }
  return shots;
}

function scoreComputerShot(s: State, shot: AiShot): number {
  const side: Side = "computer";
  const own = colorOf(side);
  const ownLeft = countOnBoard(s, own);
  const wantQueen = s.queenPending !== side && !s.queenOwner && ownLeft <= 6 && s.pocketed[own] >= 1;
  const sim = simulate(s.pieces, side, shot.x, shot.vx, shot.vy);
  let score = 0;
  {
        const simOwn = sim.pocketed.filter((k) => k === own).length;
        const simQueen = sim.pocketed.includes("queen");
        for (const k of sim.pocketed) {
          if (k === own) score += 12;
          else if (k === "queen") {
            if (simOwn > 0) score += 30;
            else if (wantQueen && s.pocketed[own] + simOwn < 9) score += 6;
            else score -= 4;
          } else score -= 5;
        }
        if (sim.strikerPocketed) score -= 25;
        if (s.queenPending === side && simOwn > 0 && !sim.strikerPocketed) score += 25;
        if (s.pocketed[own] + simOwn >= 9 && s.queenOwner !== side && !(simQueen && simOwn > 0)) score -= 10;
        // Reward moving own coins toward pockets when nothing is pocketed.
        if (simOwn === 0 && !simQueen) {
          for (const piece of sim.pieces) {
            if (!piece.active || piece.kind !== own) continue;
            const nearest = Math.min(...POCKETS.map((pk) => Math.hypot(pk.x - piece.x, pk.y - piece.y)));
            score += Math.max(0, 180 - nearest) * 0.004;
          }
        }
  }
  if (shot.kind === own) score += 0.5;
  score += (Math.random() - 0.5) * 1.8;
  return score;
}

function chooseComputerPlan(results: (Plan & { score: number })[]): Plan {
  const candidates = [...results].sort((a, b) => b.score - a.score);
  if (!candidates.length) return { x: CX, vx: 0, vy: 700 };
  const pool = candidates.slice(0, Math.min(3, candidates.length));
  const pick = Math.random() < 0.7 ? pool[0] : pool[Math.floor(Math.random() * pool.length)];
  const jitter = 0.04;
  const angle = Math.atan2(pick.vy, pick.vx) + (Math.random() - 0.5) * jitter;
  const speed = Math.hypot(pick.vx, pick.vy) * (0.97 + Math.random() * 0.06);
  return { x: pick.x, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

function advanceComputerSearch(s: State): void {
  if (!s.aiSearch) {
    s.aiSearch = { shots: buildComputerShots(s), index: 0, results: [] };
  }
  const search = s.aiSearch;
  const started = performance.now();
  while (search.index < search.shots.length && performance.now() - started < 5) {
    const shot = search.shots[search.index++];
    search.results.push({ x: shot.x, vx: shot.vx, vy: shot.vy, score: scoreComputerShot(s, shot) });
  }
  if (search.index >= search.shots.length) {
    s.computerPlan = chooseComputerPlan(search.results);
    s.aiSearch = null;
    s.strikerX = s.computerPlan.x;
    placeStriker(s);
  }
}

function playerLaunch(s: State, vx: number, vy: number): void {
  const speed = Math.hypot(vx, vy);
  if (speed < 90) {
    s.message = "Pull back farther to flick the striker.";
    return;
  }
  const max = 1250;
  if (speed > max) {
    vx *= max / speed;
    vy *= max / speed;
  }
  if (vy > -15 && Math.abs(vx) < Math.abs(vy)) {
    // Backward shots are allowed but usually wasteful; keep them legal.
  }
  launch(s, "player", s.strikerX, vx, vy);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.time += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;

  for (const piece of s.pieces) {
    if (piece.pocketed && piece.pocketAnim > 0 && piece.pocketAnim < 1) {
      piece.pocketAnim = Math.min(1, piece.pocketAnim + dt * 4);
    }
  }

  if (s.status !== "playing") return;

  if (s.phase === "moving") {
    s.movingTime += dt;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      physicsStep(s.pieces, dt / steps, {
        pocket: (piece) => {
          if (piece.kind === "striker") s.strikerPocketed = true;
          else s.shotPocketed.push(piece.kind);
          const color = piece.kind === "queen" ? "#ef4444" : piece.kind === "white" ? "#fef9c3" : piece.kind === "black" ? "#52525b" : "#fbbf24";
          burst(s.particles, piece.pocketX, piece.pocketY, color, 14, 110);
          const label = piece.kind === "striker" ? "Foul" : piece.kind === "queen" ? "Queen!" : piece.kind === "white" ? "White" : "Black";
          s.popups.push({ x: piece.pocketX, y: piece.pocketY - 24, text: label, color: "#fde68a", life: 1, maxLife: 1 });
        },
        hit: (x, y, force) => {
          if (force > 250) burst(s.particles, x, y, "#f5deb3", 3, 40);
        },
      });
    }
    if (s.movingTime > 6) {
      for (const piece of s.pieces) {
        piece.vx *= 0.8;
        piece.vy *= 0.8;
      }
    }
    if ((!anyMoving(s.pieces) && s.movingTime > 0.2) || s.movingTime > 9) {
      for (const piece of s.pieces) {
        piece.vx = 0;
        piece.vy = 0;
      }
      resolveShot(s);
    }
    return;
  }

  if (s.phase === "resolve") {
    s.timer -= dt;
    if (s.timer <= 0) startTurn(s);
    return;
  }

  if (s.phase === "computer") {
    s.timer -= dt;
    if (!s.computerPlan) advanceComputerSearch(s);
    if (s.timer <= 0 && s.computerPlan) {
      const plan = s.computerPlan;
      s.computerPlan = null;
      launch(s, "computer", plan.x, plan.vx, plan.vy);
    }
    return;
  }

  if (s.phase !== "place" || s.turn !== "player") return;

  if (s.inputLock > 0) {
    s.inputLock -= dt;
    s.dragging = false;
    return;
  }

  const { min, max } = baselineLimits();
  if (input.down("left") || input.down("a")) s.strikerX -= 180 * dt;
  if (input.down("right") || input.down("d")) s.strikerX += 180 * dt;
  if (input.down("q")) s.keyAngle -= 1.4 * dt;
  if (input.down("e")) s.keyAngle += 1.4 * dt;
  if (input.down("up") || input.down("w")) s.keyPower += 0.45 * dt;
  if (input.down("down") || input.down("s")) s.keyPower -= 0.45 * dt;
  s.strikerX = clamp(s.strikerX, min, max);
  s.keyPower = clamp(s.keyPower, 0.15, 1);
  s.keyAngle = clamp(s.keyAngle, -Math.PI + 0.25, -0.25);

  if (!s.dragging) {
    const placed = freeStrikerX(s, "player", s.strikerX);
    const st = striker(s);
    st.x = placed;
    st.y = baselineY("player");
    st.active = true;
  }

  if (p.pressed && !p.startedGame) {
    s.dragging = true;
    s.dragX = p.x;
    s.dragY = p.y;
    const st = striker(s);
    if (Math.hypot(p.x - st.x, p.y - st.y) < 46 || Math.abs(p.y - st.y) < 30) {
      s.strikerX = freeStrikerX(s, "player", clamp(p.x, min, max));
      st.x = s.strikerX;
      s.dragX = p.x;
    }
  }

  if (s.dragging && p.down) {
    const dx = s.dragX - p.x;
    const dy = s.dragY - p.y;
    const st = striker(s);
    if (Math.hypot(dx, dy) < 14 && Math.abs(p.y - baselineY("player")) < 36) {
      s.strikerX = freeStrikerX(s, "player", clamp(p.x, min, max));
      st.x = s.strikerX;
    }
    s.shotVX = dx * 3.4;
    s.shotVY = dy * 3.4;
  }

  if (s.dragging && (p.released || !p.down)) {
    s.dragging = false;
    const vx = s.shotVX;
    const vy = s.shotVY;
    s.shotVX = 0;
    s.shotVY = 0;
    if (Math.hypot(vx, vy) >= 90) {
      s.strikerX = freeStrikerX(s, "player", s.strikerX);
      playerLaunch(s, vx, vy);
    }
  }

  if (input.pressed("space") || input.pressed("enter")) {
    const speed = 250 + s.keyPower * 950;
    s.strikerX = freeStrikerX(s, "player", s.strikerX);
    playerLaunch(s, Math.cos(s.keyAngle) * speed, Math.sin(s.keyAngle) * speed);
  }
}

function drawPiece(ctx: CanvasRenderingContext2D, piece: Piece, alpha = 1, scale = 1): void {
  const x = piece.pocketed ? piece.x + (piece.pocketX - piece.x) * piece.pocketAnim : piece.x;
  const y = piece.pocketed ? piece.y + (piece.pocketY - piece.y) * piece.pocketAnim : piece.y;
  const r = piece.r * scale * (piece.pocketed ? 1 - piece.pocketAnim * 0.55 : 1);
  ctx.save();
  ctx.globalAlpha = alpha * (piece.pocketed ? 1 - piece.pocketAnim : 1);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(x + 2.5, y + 3.5, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  let colors: [string, string, string];
  if (piece.kind === "white") colors = ["#ffffff", "#f3ead2", "#cdbb91"];
  else if (piece.kind === "black") colors = ["#71717a", "#27272a", "#09090b"];
  else if (piece.kind === "queen") colors = ["#fca5a5", "#dc2626", "#7f1d1d"];
  else colors = ["#fff7d6", "#e7c56b", "#9a6b1f"];

  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
  g.addColorStop(0, colors[0]);
  g.addColorStop(0.6, colors[1]);
  g.addColorStop(1, colors[2]);
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = piece.kind === "black" ? "rgba(255,255,255,0.25)" : "rgba(80, 50, 20, 0.45)";
  ctx.lineWidth = 1.2;
  circle(ctx, x, y, r - 0.5);
  ctx.stroke();

  ctx.strokeStyle = piece.kind === "black" ? "rgba(255,255,255,0.22)" : piece.kind === "queen" ? "rgba(255,255,255,0.55)" : "rgba(120, 80, 30, 0.4)";
  ctx.lineWidth = 1.3;
  circle(ctx, x, y, r * 0.62);
  ctx.stroke();
  circle(ctx, x, y, r * 0.28);
  ctx.stroke();

  if (piece.kind === "striker") {
    ctx.fillStyle = "rgba(146, 64, 14, 0.75)";
    for (let i = 0; i < 8; i++) {
      const a = piece.spin + (i * Math.PI) / 4;
      circle(ctx, x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, 1.6);
      ctx.fill();
    }
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 2;
    circle(ctx, x, y, r - 2);
    ctx.stroke();
  }
  if (piece.kind === "queen") {
    ctx.fillStyle = "#fef2f2";
    ctx.font = `800 ${Math.max(8, r * 0.8)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♛", x, y + 1);
  }
  ctx.restore();
}

function drawBoard(ctx: CanvasRenderingContext2D, time: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#21160f");
  bg.addColorStop(1, "#0e0906");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, BOARD_X + 8, BOARD_Y + 12, BOARD, BOARD, 14);
  ctx.fill();

  const frame = ctx.createLinearGradient(BOARD_X, BOARD_Y, BOARD_X + BOARD, BOARD_Y + BOARD);
  frame.addColorStop(0, "#7a4a24");
  frame.addColorStop(0.5, "#4a2a14");
  frame.addColorStop(1, "#2c180c");
  ctx.fillStyle = frame;
  roundRect(ctx, BOARD_X, BOARD_Y, BOARD, BOARD, 12);
  ctx.fill();
  ctx.strokeStyle = "#c89b55";
  ctx.lineWidth = 2;
  roundRect(ctx, BOARD_X + 5, BOARD_Y + 5, BOARD - 10, BOARD - 10, 9);
  ctx.stroke();

  const surface = ctx.createRadialGradient(CX - 80, CY - 100, 30, CX, CY, BOARD * 0.6);
  surface.addColorStop(0, "#f6dfb0");
  surface.addColorStop(0.7, "#e8c48b");
  surface.addColorStop(1, "#d3a76b");
  ctx.fillStyle = surface;
  ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);
  ctx.clip();
  for (let i = 0; i < 60; i++) {
    const y = PLAY_T + i * 9.5;
    ctx.strokeStyle = `rgba(130, 82, 35, ${0.035 + (i % 4) * 0.012})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PLAY_L, y);
    for (let x = PLAY_L; x <= PLAY_R; x += 30) ctx.lineTo(x, y + Math.sin(x * 0.03 + i * 0.7) * 1.4);
    ctx.stroke();
  }
  ctx.restore();

  // Pockets
  for (const pocket of POCKETS) {
    const g = ctx.createRadialGradient(pocket.x, pocket.y, 2, pocket.x, pocket.y, POCKET_R + 4);
    g.addColorStop(0, "#000000");
    g.addColorStop(0.75, "#120c08");
    g.addColorStop(1, "#5b371b");
    ctx.fillStyle = g;
    circle(ctx, pocket.x, pocket.y, POCKET_R + 3);
    ctx.fill();
    ctx.strokeStyle = "#2a170b";
    ctx.lineWidth = 3;
    circle(ctx, pocket.x, pocket.y, POCKET_R + 2);
    ctx.stroke();
    // pocket net
    ctx.strokeStyle = "rgba(180, 140, 90, 0.25)";
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(pocket.x - POCKET_R + 5, pocket.y + i * 7);
      ctx.lineTo(pocket.x + POCKET_R - 5, pocket.y + i * 7);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = "rgba(70, 35, 15, 0.8)";
  ctx.lineWidth = 1.6;

  // Center circles
  circle(ctx, CX, CY, 18);
  ctx.stroke();
  ctx.fillStyle = "rgba(190, 40, 40, 0.75)";
  circle(ctx, CX, CY, 7);
  ctx.fill();
  circle(ctx, CX, CY, 74);
  ctx.stroke();
  circle(ctx, CX, CY, 80);
  ctx.stroke();

  // Diagonals toward pockets with arrow decorations
  const inset = 48;
  const corners = [
    [PLAY_L + inset, PLAY_T + inset, 1, 1],
    [PLAY_R - inset, PLAY_T + inset, -1, 1],
    [PLAY_L + inset, PLAY_B - inset, 1, -1],
    [PLAY_R - inset, PLAY_B - inset, -1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + sx * 105, y + sy * 105);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(160, 30, 30, 0.7)";
    circle(ctx, x, y, 5);
    ctx.fill();

    // arrow head
    const ax = x + sx * 112;
    const ay = y + sy * 112;
    ctx.fillStyle = "rgba(70, 35, 15, 0.75)";
    ctx.beginPath();
    ctx.moveTo(ax + sx * 8, ay + sy * 8);
    ctx.lineTo(ax - sy * 6, ay + sx * 6);
    ctx.lineTo(ax + sy * 6, ay - sx * 6);
    ctx.closePath();
    ctx.fill();
  }

  // Baselines
  const { min, max } = baselineLimits();
  for (const side of ["player", "computer"] as Side[]) {
    const y = baselineY(side);
    const dir = side === "player" ? -1 : 1;
    ctx.strokeStyle = "rgba(70, 35, 15, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(min, y);
    ctx.lineTo(max, y);
    ctx.moveTo(min, y + dir * 30);
    ctx.lineTo(max, y + dir * 30);
    ctx.stroke();
    for (const x of [min, max]) {
      circle(ctx, x, y + dir * 15, 15);
      ctx.stroke();
      ctx.fillStyle = "rgba(170, 35, 35, 0.8)";
      circle(ctx, x, y + dir * 15, 8);
      ctx.fill();
    }
  }

  // Side baselines, decorative
  for (const x of [PLAY_L + BASE_INSET, PLAY_R - BASE_INSET]) {
    ctx.beginPath();
    ctx.moveTo(x, PLAY_T + BASE_INSET + 38);
    ctx.lineTo(x, PLAY_B - BASE_INSET - 38);
    ctx.stroke();
  }

  // Powder shimmer
  ctx.fillStyle = `rgba(255,255,255,${0.025 + Math.sin(time) * 0.005})`;
  ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);
}

function drawSidePanel(ctx: CanvasRenderingContext2D, s: State, x: number, side: Side): void {
  const color = colorOf(side);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, x, 40, 128, 620, 14);
  ctx.fill();
  ctx.strokeStyle = s.turn === side && s.status === "playing" ? "#d9ab4e" : "rgba(255,255,255,0.12)";
  ctx.lineWidth = 2;
  roundRect(ctx, x, 40, 128, 620, 14);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = side === "player" ? "#f5e6c8" : "#d6d3d1";
  ctx.font = "800 17px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(side === "player" ? "YOU" : "COMPUTER", x + 64, 68);
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = "#bda98a";
  ctx.fillText(color === "white" ? "White coins" : "Black coins", x + 64, 90);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 34px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`${s.pocketed[color]}/9`, x + 64, 128);

  for (let i = 0; i < 9; i++) {
    const px = x + 34 + (i % 3) * 30;
    const py = 174 + Math.floor(i / 3) * 32;
    const piece = makePiece(0, color, px, py);
    if (i < s.pocketed[color]) drawPiece(ctx, piece);
    else {
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1.5;
      circle(ctx, px, py, COIN_R);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "#e7d7b8";
  ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
  const queenText = s.queenOwner === side ? "Queen: covered" : s.queenPending === side ? "Queen: cover it!" : "Queen: —";
  ctx.fillText(queenText, x + 64, 292);
  const q = makePiece(0, "queen", x + 64, 330);
  drawPiece(ctx, q, s.queenOwner === side ? 1 : 0.3);

  ctx.fillStyle = "#bda98a";
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Shots: ${s.shots[side]}`, x + 64, 374);
  if (s.due[side] > 0) {
    ctx.fillStyle = "#fca5a5";
    ctx.fillText(`Due: ${s.due[side]}`, x + 64, 396);
  }

  if (s.turn === side && s.status === "playing") {
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("TO SHOOT", x + 64, 430);
  }

  ctx.fillStyle = "rgba(231, 215, 184, 0.7)";
  ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
  const lines =
    side === "player"
      ? ["Pocket white coins", "to shoot again.", "Cover the red queen", "with a white coin.", "Pocketing the striker", "is a foul."]
      : ["Win by pocketing", "all your coins", "and covering", "the queen."];
  lines.forEach((line, i) => ctx.fillText(line, x + 64, 480 + i * 18));
}

function drawAim(ctx: CanvasRenderingContext2D, s: State): void {
  const st = striker(s);
  if (s.status !== "playing") return;
  if (s.turn === "player" && s.phase === "place") {
    let vx = s.shotVX;
    let vy = s.shotVY;
    const active = s.dragging && Math.hypot(vx, vy) > 30;
    if (!active) {
      const speed = 250 + s.keyPower * 950;
      vx = Math.cos(s.keyAngle) * speed;
      vy = Math.sin(s.keyAngle) * speed;
    }
    if (s.dragging && active) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(s.pointerX, s.pointerY);
      ctx.stroke();
    }
    const d = Math.hypot(vx, vy) || 1;
    const len = active ? clamp(d * 0.28, 30, 260) : 70;
    ctx.strokeStyle = active ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    // simple reflection preview
    let x = st.x;
    let y = st.y;
    let dx = vx / d;
    let dy = vy / d;
    ctx.moveTo(x, y);
    let remaining = len * (active ? 1.6 : 1);
    for (let bounce = 0; bounce < 3 && remaining > 0; bounce++) {
      let t = remaining;
      if (dx > 0) t = Math.min(t, (PLAY_R - STRIKER_R - x) / dx);
      if (dx < 0) t = Math.min(t, (PLAY_L + STRIKER_R - x) / dx);
      if (dy > 0) t = Math.min(t, (PLAY_B - STRIKER_R - y) / dy);
      if (dy < 0) t = Math.min(t, (PLAY_T + STRIKER_R - y) / dy);
      t = Math.max(0, t);
      x += dx * t;
      y += dy * t;
      ctx.lineTo(x, y);
      remaining -= t;
      const hitX = x <= PLAY_L + STRIKER_R + 0.5 || x >= PLAY_R - STRIKER_R - 0.5;
      const hitY = y <= PLAY_T + STRIKER_R + 0.5 || y >= PLAY_B - STRIKER_R - 0.5;
      if (hitX) dx = -dx;
      if (hitY) dy = -dy;
      if (!active) break;
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (active) {
      ctx.fillStyle = "rgba(0,0,0,0.65)";
      roundRect(ctx, st.x - 42, st.y + 26, 84, 22, 6);
      ctx.fill();
      ctx.fillStyle = "#fde68a";
      ctx.font = "800 12px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`Power ${Math.round(clamp(d / 1250, 0, 1) * 100)}%`, st.x, st.y + 37);
    }
  }

  if (s.turn === "computer" && s.phase === "computer" && s.computerPlan) {
    const plan = s.computerPlan;
    const d = Math.hypot(plan.vx, plan.vy) || 1;
    ctx.strokeStyle = "rgba(251, 146, 60, 0.45)";
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    ctx.lineTo(st.x + (plan.vx / d) * 120, st.y + (plan.vy / d) * 120);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBoard(ctx, time);
  drawSidePanel(ctx, s, 10, "player");
  drawSidePanel(ctx, s, W - 138, "computer");

  const pieces = [...s.pieces].filter((p) => p.active || (p.pocketed && p.pocketAnim < 1));
  pieces.sort((a, b) => (a.kind === "striker" ? 1 : 0) - (b.kind === "striker" ? 1 : 0));
  for (const piece of pieces) {
    if (piece.kind === "striker" && !piece.active && !piece.pocketed) continue;
    drawPiece(ctx, piece);
  }
  drawAim(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.bannerTimer > 0 && s.banner) {
    ctx.save();
    ctx.globalAlpha = clamp(s.bannerTimer * 2.5, 0, 1);
    const width = Math.min(480, 40 + s.banner.length * 11);
    ctx.fillStyle = "rgba(20, 12, 8, 0.86)";
    roundRect(ctx, CX - width / 2, CY - 150, width, 44, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(217, 171, 78, 0.7)";
    ctx.lineWidth = 2;
    roundRect(ctx, CX - width / 2, CY - 150, width, 44, 12);
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 18px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.banner, CX, CY - 128);
    ctx.restore();
  }

  ctx.fillStyle = "rgba(0,0,0,0.55)";
  roundRect(ctx, BOARD_X, H - 32, BOARD, 26, 8);
  ctx.fill();
  ctx.fillStyle = "#f5f0e6";
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const msg = s.message.length > 105 ? `${s.message.slice(0, 102)}…` : s.message;
  ctx.fillText(msg, CX, H - 19);

  if (s.status === "won" || s.status === "over") {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);
    ctx.fillStyle = "rgba(35, 22, 13, 0.95)";
    roundRect(ctx, CX - 230, CY - 90, 460, 180, 18);
    ctx.fill();
    ctx.strokeStyle = s.status === "won" ? "#facc15" : "#fb923c";
    ctx.lineWidth = 2;
    roundRect(ctx, CX - 230, CY - 90, 460, 180, 18);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = s.status === "won" ? "#fde68a" : "#fdba74";
    ctx.font = "800 34px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(s.status === "won" ? "You win!" : s.result.includes("draw") ? "Draw" : "Computer wins", CX, CY - 35);
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "700 18px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`White ${s.pocketed.white}/9   •   Black ${s.pocketed.black}/9`, CX, CY + 10);
    ctx.fillStyle = "#cbb892";
    ctx.font = "500 14px ui-sans-serif, system-ui, sans-serif";
    const owner = s.queenOwner === "player" ? "You covered the queen" : s.queenOwner === "computer" ? "Computer covered the queen" : "Queen not covered";
    ctx.fillText(owner, CX, CY + 46);
  }
}

function hud(s: State) {
  const ended = s.status === "won" || s.status === "over";
  return {
    score: s.pocketed.white * 10 + (s.queenOwner === "player" ? 30 : 0),
    status: s.status,
    title: ended ? (s.status === "won" ? "You won" : s.result.includes("draw") ? "Draw" : "Computer won") : "Carrom",
    stats: [
      { label: "White", value: `${s.pocketed.white}/9` },
      { label: "Black", value: `${s.pocketed.black}/9` },
      {
        label: "Queen",
        value: s.queenOwner === "player" ? "You" : s.queenOwner === "computer" ? "CPU" : s.queenPending ? "Pending" : "Board",
      },
      { label: "Turn", value: s.turn === "player" ? "You" : "CPU" },
    ],
    message: ended ? s.result : s.lastEvent || s.message,
    summary: ended
      ? `Carrom • ${s.result} White coins pocketed: ${s.pocketed.white}/9. Black coins pocketed: ${s.pocketed.black}/9.`
      : `Carrom • white ${s.pocketed.white}/9, black ${s.pocketed.black}/9`,
  };
}

export const carrom: VideoDefinition<State> = {
  slug: "carrom",
  width: W,
  height: H,
  hint: "You play white. Slide the striker along the bottom baseline, then drag back and release to flick. Pocket your coins to continue, and cover the queen with one of your coins.",
  startLabel: "Click, tap, or press Space to start",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "▶", key: "right", hold: true },
    { label: "Aim ◀", key: "q", hold: true },
    { label: "Aim ▶", key: "e", hold: true },
    { label: "Power +", key: "up", hold: true },
    { label: "Power −", key: "down", hold: true },
    { label: "Flick", key: "space" },
  ],
  create,
  begin,
  update,
  draw,
  hud,
  restart(s) {
    Object.assign(s, freshState());
  },
};
