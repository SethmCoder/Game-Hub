import {
  burst,
  circle,
  clamp,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";

const W = 960;
const H = 640;

type Side = "player" | "computer";
type Phase = "aim" | "rolling" | "settle" | "reset" | "handoff" | "celebrate";

// Lane coordinates: x is lateral in inches from the center, y is distance down the lane in feet.
const LANE_HALF = 20.75;
const GUTTER_OUTER = 29.5;
const PIN_DECK_END = 62.5;
const BALL_R = 4.25;
const PIN_R = 2.35;
const PIN_SPACING = 12;

interface Pin {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  homeY: number;
  standing: boolean;
  fall: number;
  fallDir: number;
  active: boolean;
  spin: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hook: number;
  spin: number;
  gutter: boolean;
  active: boolean;
  trail: { x: number; y: number }[];
}

interface Bowler {
  rolls: number[];
  frames: number[][];
}

interface State {
  status: VideoStatus;
  phase: Phase;
  turn: Side;
  frame: Record<Side, number>;
  ballInFrame: Record<Side, number>;
  bowlers: Record<Side, Bowler>;
  pins: Pin[];
  ball: Ball | null;
  aimX: number;
  aimAngle: number;
  power: number;
  curve: number;
  dragging: boolean;
  dragStartX: number;
  dragStartY: number;
  powerPhase: number;
  timer: number;
  time: number;
  pinsAtStart: number;
  knockedThisBall: number;
  message: string;
  banner: string;
  bannerTimer: number;
  flash: number;
  particles: Particle[];
  popups: Popup[];
  pointerX: number;
  pointerY: number;
  result: string;
  playerStrikes: number;
  playerSpares: number;
  computerTurnDelay: number;
  shake: number;
  lastRollLabel: string;
  keyPowerHeld: boolean;
  inputLock: number;
  blockSpace: boolean;
  finishedFrames: number;
}

function pinLayout(): Pin[] {
  const pins: Pin[] = [];
  const rows = [
    [1],
    [2, 3],
    [4, 5, 6],
    [7, 8, 9, 10],
  ];
  const rowDepth = PIN_SPACING * Math.sqrt(3) / 2 / 12;
  let idIndex = 0;
  rows.forEach((row, r) => {
    row.forEach((id, c) => {
      const x = (c - (row.length - 1) / 2) * PIN_SPACING;
      const y = 60 + r * rowDepth;
      pins.push({
        id,
        x,
        y,
        vx: 0,
        vy: 0,
        homeX: x,
        homeY: y,
        standing: true,
        fall: 0,
        fallDir: 0,
        active: true,
        spin: 0,
      });
      idIndex += 1;
    });
  });
  void idIndex;
  return pins;
}

function freshState(): State {
  return {
    status: "ready",
    phase: "aim",
    turn: "player",
    frame: { player: 0, computer: 0 },
    ballInFrame: { player: 0, computer: 0 },
    bowlers: {
      player: { rolls: [], frames: Array.from({ length: 10 }, () => []) },
      computer: { rolls: [], frames: Array.from({ length: 10 }, () => []) },
    },
    pins: pinLayout(),
    ball: null,
    aimX: 0,
    aimAngle: 0,
    power: 0.72,
    curve: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    powerPhase: 0,
    timer: 0,
    time: 0,
    pinsAtStart: 10,
    knockedThisBall: 0,
    message: "Position the ball, pull back, and release to roll.",
    banner: "",
    bannerTimer: 0,
    flash: 0,
    particles: [],
    popups: [],
    pointerX: W / 2,
    pointerY: H / 2,
    result: "",
    playerStrikes: 0,
    playerSpares: 0,
    computerTurnDelay: 0,
    shake: 0,
    lastRollLabel: "",
    keyPowerHeld: false,
    inputLock: 0,
    blockSpace: false,
    finishedFrames: 0,
  };
}

function create(): State {
  return freshState();
}

function begin(s: State): void {
  if (s.status === "ready") {
    s.status = "playing";
    s.inputLock = 0.3;
  }
}

// Perspective projection of lane coordinates onto the screen.
const HORIZON_Y = 150;
const NEAR_Y = 610;
const VIEW_CX = 480;

function depthScale(y: number): number {
  const t = clamp(y / PIN_DECK_END, -0.1, 1.15);
  return 1 / (1 + t * 3.1);
}

function project(x: number, y: number): { x: number; y: number; s: number } {
  const s = depthScale(y);
  const t = clamp((y + 2) / (PIN_DECK_END + 2), 0, 1.08);
  const eased = Math.pow(t, 0.82);
  const screenY = NEAR_Y + (HORIZON_Y + 42 - NEAR_Y) * eased;
  const pxPerInch = 10.6 * s;
  return { x: VIEW_CX + x * pxPerInch, y: screenY, s };
}

function standingCount(pins: Pin[]): number {
  return pins.filter((p) => p.active && p.standing).length;
}

function frameComplete(frameIndex: number, rolls: number[]): boolean {
  if (frameIndex < 9) {
    if (rolls.length === 0) return false;
    if (rolls[0] === 10) return true;
    return rolls.length >= 2;
  }
  if (rolls.length < 2) return false;
  if (rolls.length >= 3) return true;
  return rolls[0] + rolls[1] < 10;
}

function scoreFrames(rollsByFrame: number[][]): { totals: (number | null)[]; total: number } {
  const all: number[] = [];
  const starts: number[] = [];
  rollsByFrame.forEach((frame) => {
    starts.push(all.length);
    all.push(...frame);
  });
  const totals: (number | null)[] = [];
  let running = 0;
  let known = true;
  for (let f = 0; f < 10; f++) {
    const rolls = rollsByFrame[f];
    if (!known || rolls.length === 0) {
      totals.push(null);
      known = false;
      continue;
    }
    const start = starts[f];
    if (f === 9) {
      if (!frameComplete(9, rolls)) {
        totals.push(null);
        known = false;
        continue;
      }
      running += rolls.reduce((a, b) => a + b, 0);
      totals.push(running);
      continue;
    }
    if (rolls[0] === 10) {
      if (all.length < start + 3) {
        totals.push(null);
        known = false;
        continue;
      }
      running += 10 + all[start + 1] + all[start + 2];
    } else if (rolls.length >= 2 && rolls[0] + rolls[1] === 10) {
      if (all.length < start + 3) {
        totals.push(null);
        known = false;
        continue;
      }
      running += 10 + all[start + 2];
    } else if (rolls.length >= 2) {
      running += rolls[0] + rolls[1];
    } else {
      totals.push(null);
      known = false;
      continue;
    }
    totals.push(running);
  }
  let total = 0;
  for (const t of totals) if (t !== null) total = t;
  return { totals, total };
}

function bowlerDone(s: State, side: Side): boolean {
  return s.frame[side] >= 10;
}

function announce(s: State, text: string, duration = 1.5): void {
  s.banner = text;
  s.bannerTimer = duration;
}

function resetPins(s: State, keepStanding: boolean): void {
  if (!keepStanding) {
    s.pins = pinLayout();
    return;
  }
  s.pins = s.pins
    .filter((p) => p.active && p.standing)
    .map((p) => ({
      ...p,
      x: p.homeX,
      y: p.homeY,
      vx: 0,
      vy: 0,
      fall: 0,
      spin: 0,
    }));
}

function launch(s: State, x: number, angle: number, power: number, curve: number): void {
  const speed = 18 + clamp(power, 0.15, 1) * 18;
  s.ball = {
    x: clamp(x, -LANE_HALF + BALL_R, LANE_HALF - BALL_R),
    y: 0,
    vx: Math.sin(angle) * speed,
    vy: Math.cos(angle) * speed,
    hook: curve,
    spin: 0,
    gutter: false,
    active: true,
    trail: [],
  };
  s.pinsAtStart = standingCount(s.pins);
  s.knockedThisBall = 0;
  s.phase = "rolling";
  s.dragging = false;
  s.keyPowerHeld = false;
  s.message = s.turn === "player" ? "Ball is rolling…" : "Computer rolls…";
}

function computerShot(s: State): void {
  const standing = s.pins.filter((p) => p.active && p.standing);
  let targetX = 5.2;
  let startX = -3.5;
  let curve = 2.4;
  const firstBall = s.ballInFrame.computer === 0 || (s.frame.computer === 9 && standing.length === 10);

  if (firstBall || standing.length >= 8) {
    // Right-handed pocket between the head pin and the 3 pin, with a hook.
    targetX = 4.6 + (Math.random() - 0.5) * 2.4;
    startX = -4 + (Math.random() - 0.5) * 4;
    curve = 2.1 + Math.random() * 1.1;
  } else if (standing.length > 0) {
    const avg = standing.reduce((sum, p) => sum + p.x, 0) / standing.length;
    // Prefer a pin that leaves a chance to collect neighbors.
    const sorted = [...standing].sort((a, b) => Math.abs(a.x - avg) - Math.abs(b.x - avg));
    const target = sorted[0];
    targetX = target.x + (Math.random() - 0.5) * 1.8;
    startX = clamp(target.x * 0.55 + (Math.random() - 0.5) * 3, -15, 15);
    curve = (targetX - startX) * 0.035 + (Math.random() - 0.5) * 0.5;

    // Split: aim through the gap only sometimes; otherwise hit one side.
    if (standing.length === 2 && Math.abs(standing[0].x - standing[1].x) > 18 && Math.random() < 0.65) {
      targetX = standing[Math.random() < 0.5 ? 0 : 1].x;
      startX = targetX * 0.6;
      curve = (targetX - startX) * 0.03;
    }
  }

  if (Math.random() < 0.12) {
    targetX += (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 8);
  } else {
    targetX += (Math.random() - 0.5) * 2.5;
  }

  const distance = 60;
  // Approximate lateral drift from hook so the aim compensates.
  const drift = curve * 3.2;
  const desired = targetX - drift;
  const angle = Math.atan2((desired - startX) / 12, distance) + (Math.random() - 0.5) * 0.012;
  const power = 0.72 + Math.random() * 0.2;
  launch(s, startX, angle, power, curve);
}

function knockPin(s: State, pin: Pin, vx: number, vy: number): void {
  if (!pin.standing) {
    pin.vx += vx * 0.35;
    pin.vy += vy * 0.35;
    return;
  }
  pin.standing = false;
  pin.fall = 0.001;
  pin.fallDir = Math.atan2(vx, vy || 0.01);
  pin.vx = vx;
  pin.vy = vy;
  pin.spin = (Math.random() - 0.5) * 8;
  const p = project(pin.x, pin.y);
  burst(s.particles, p.x, p.y, "#f8fafc", 5, 70);
}

function collidePins(a: Pin, b: Pin): void {
  const dx = b.x - a.x;
  const dy = (b.y - a.y) * 12;
  const dist = Math.hypot(dx, dy);
  // A toppling pin sweeps a wider area than its base, which lets it carry neighbors.
  const reach = (a.standing ? PIN_R : PIN_R * 1.9) + (b.standing ? PIN_R : PIN_R * 1.9);
  const minDist = a.standing && b.standing ? PIN_R * 2 : reach * 0.82;
  if (dist >= minDist || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;
  const aMove = a.standing ? 0.25 : 0.5;
  const bMove = b.standing ? 0.25 : 0.5;
  a.x -= nx * overlap * aMove;
  a.y -= (ny * overlap * aMove) / 12;
  b.x += nx * overlap * bMove;
  b.y += (ny * overlap * bMove) / 12;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velAlong = rvx * nx + rvy * ny;
  if (velAlong > 0) return;
  const restitution = 0.72;
  const impulse = (-(1 + restitution) * velAlong) / 2;
  const ix = impulse * nx;
  const iy = impulse * ny;
  const impact = Math.hypot(ix, iy);

  const apply = (pin: Pin, sx: number, sy: number, sign: number) => {
    const nvx = pin.vx + sx * sign;
    const nvy = pin.vy + sy * sign;
    if (pin.standing && impact > 9) {
      pin.standing = false;
      pin.fall = 0.001;
      pin.fallDir = Math.atan2(sx * sign, sy * sign || 0.01);
    }
    pin.vx = nvx;
    pin.vy = nvy;
  };
  apply(a, ix, iy, -1);
  apply(b, ix, iy, 1);
}

function stepPhysics(s: State, dt: number): void {
  const ball = s.ball;
  if (ball && ball.active) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 18) ball.trail.shift();

    if (!ball.gutter) {
      // Hook builds gradually down the lane. hook is a curve setting from about -3 to 3.
      ball.vx += ball.hook * 0.09 * dt * (0.4 + (ball.y / 60) * 1.6);
    }
    // Ball velocities are in feet per second; x is measured in inches.
    ball.x += ball.vx * 12 * dt;
    ball.y += ball.vy * dt;
    ball.vy *= 1 - 0.035 * dt;
    ball.spin += ball.vy * dt * 2;

    if (!ball.gutter && Math.abs(ball.x) > LANE_HALF - BALL_R * 0.35) {
      ball.gutter = true;
      ball.x = Math.sign(ball.x) * (LANE_HALF + (GUTTER_OUTER - LANE_HALF) / 2);
      ball.vx = 0;
      ball.hook = 0;
      s.message = "Gutter ball";
      const p = project(ball.x, ball.y);
      s.popups.push({ x: p.x, y: p.y - 30, text: "Gutter", color: "#fca5a5", life: 1, maxLife: 1 });
    }
    if (ball.gutter) {
      ball.x = Math.sign(ball.x || 1) * (LANE_HALF + (GUTTER_OUTER - LANE_HALF) / 2);
    }

    if (!ball.gutter) {
      for (const pin of s.pins) {
        if (!pin.active) continue;
        const dx = pin.x - ball.x;
        const dy = (pin.y - ball.y) * 12;
        const dist = Math.hypot(dx, dy);
        const minDist = BALL_R + (pin.standing ? PIN_R : PIN_R * 0.8);
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          pin.x += nx * overlap;
          pin.y += (ny * overlap) / 12;
          const bvx = ball.vx * 12;
          const bvy = ball.vy * 12;
          const rel = (pin.vx - bvx) * nx + (pin.vy - bvy) * ny;
          const speed = Math.hypot(bvx, bvy);
          if (pin.standing) {
            const push = Math.min(speed, 330);
            knockPin(s, pin, nx * push * 0.62 + bvx * 0.18, Math.max(20, ny * push * 0.5 + bvy * 0.28));
            s.shake = Math.min(1, s.shake + 0.25);
          } else if (rel < 0) {
            pin.vx += nx * -rel * 0.8;
            pin.vy += ny * -rel * 0.8;
          }
          // Heavy ball loses little speed and deflects slightly.
          ball.vx -= (nx * 0.35) / 1;
          ball.vy *= 0.985;
        }
      }
    }

    if (ball.y > PIN_DECK_END + 3.5) {
      ball.active = false;
    }
  }

  const pins = s.pins.filter((p) => p.active);
  for (const pin of pins) {
    if (pin.standing && Math.hypot(pin.vx, pin.vy) < 0.01) continue;
    pin.x += pin.vx * dt;
    pin.y += (pin.vy * dt) / 12;
    const friction = pin.standing ? 3.2 : 1.15;
    const damp = Math.max(0, 1 - friction * dt);
    pin.vx *= damp;
    pin.vy *= damp;
    if (!pin.standing) {
      pin.fall = Math.min(1, pin.fall + dt * 3.4);
    }
    if (pin.standing && Math.hypot(pin.vx, pin.vy) > 14) {
      pin.standing = false;
      pin.fall = 0.001;
      pin.fallDir = Math.atan2(pin.vx, pin.vy);
    }
    if (Math.abs(pin.x) > GUTTER_OUTER + 2 || pin.y > PIN_DECK_END + 2.5 || pin.y < 54) {
      if (!pin.standing || Math.abs(pin.x) > LANE_HALF + 4) {
        pin.active = false;
        pin.standing = false;
      }
    }
  }

  for (let i = 0; i < pins.length; i++) {
    for (let j = i + 1; j < pins.length; j++) {
      const a = pins[i];
      const b = pins[j];
      if (!a.active || !b.active) continue;
      if (a.standing && b.standing && Math.hypot(a.vx, a.vy, b.vx, b.vy) < 0.01) continue;
      collidePins(a, b);
    }
  }
}

function pinsSettled(s: State): boolean {
  if (s.ball?.active) return false;
  return s.pins.every((p) => !p.active || (Math.hypot(p.vx, p.vy) < 3 && (p.standing || p.fall >= 1)));
}

function recordRoll(s: State): void {
  const side = s.turn;
  const knocked = clamp(s.pinsAtStart - standingCount(s.pins), 0, s.pinsAtStart);
  s.knockedThisBall = knocked;
  const frameIndex = s.frame[side];
  const bowler = s.bowlers[side];
  bowler.frames[frameIndex].push(knocked);
  bowler.rolls.push(knocked);
  const rolls = bowler.frames[frameIndex];
  const ballNumber = s.ballInFrame[side];
  const name = side === "player" ? "You" : "Computer";

  let strike = false;
  let spare = false;
  if (frameIndex < 9) {
    strike = ballNumber === 0 && knocked === 10;
    spare = ballNumber === 1 && rolls[0] + rolls[1] === 10;
  } else {
    if (knocked === 10 && s.pinsAtStart === 10) strike = true;
    else if (s.pinsAtStart < 10 && knocked === s.pinsAtStart && s.pinsAtStart > 0) spare = true;
    if (ballNumber === 1 && rolls[0] !== 10 && rolls[0] + rolls[1] === 10) spare = true;
  }

  if (strike) {
    if (side === "player") s.playerStrikes += 1;
    announce(s, `${side === "player" ? "STRIKE!" : "Computer strike"}`, 1.8);
    s.flash = 1;
    burst(s.particles, VIEW_CX, 230, "#facc15", 36, 260);
    burst(s.particles, VIEW_CX, 210, "#ffffff", 20, 200);
    s.lastRollLabel = "Strike";
  } else if (spare) {
    if (side === "player") s.playerSpares += 1;
    announce(s, `${side === "player" ? "SPARE!" : "Computer spare"}`, 1.6);
    s.flash = 0.7;
    burst(s.particles, VIEW_CX, 230, "#7dd3fc", 26, 220);
    s.lastRollLabel = "Spare";
  } else if (knocked === 0) {
    announce(s, s.ball?.gutter ? `${name}: gutter ball` : `${name}: miss`, 1.2);
    s.lastRollLabel = "0";
  } else {
    announce(s, `${name} knocked down ${knocked}`, 1.1);
    s.lastRollLabel = String(knocked);
  }

  const complete = frameComplete(frameIndex, rolls);
  s.phase = "celebrate";
  s.timer = strike || spare ? 1.7 : 1.15;

  if (complete) {
    s.frame[side] = frameIndex + 1;
    s.ballInFrame[side] = 0;
    s.finishedFrames += 1;
  } else {
    s.ballInFrame[side] = ballNumber + 1;
  }
}

function nextDelivery(s: State): void {
  const playerDone = bowlerDone(s, "player");
  const computerDone = bowlerDone(s, "computer");
  if (playerDone && computerDone) {
    finishGame(s);
    return;
  }

  const side = s.turn;
  const frameIndex = s.frame[side];
  const continuingFrame = s.ballInFrame[side] > 0 && frameIndex < 10;

  if (!continuingFrame) {
    // Switch bowlers after a completed frame, unless the other bowler is finished.
    const other: Side = side === "player" ? "computer" : "player";
    if (!bowlerDone(s, other)) s.turn = other;
    else if (bowlerDone(s, side)) s.turn = other;
  }

  const current = s.turn;
  const f = s.frame[current];
  const b = s.ballInFrame[current];
  const rolls = f < 10 ? s.bowlers[current].frames[f] : [];

  let keep = false;
  if (b > 0) {
    if (f < 9) keep = true;
    else {
      // Tenth frame rack rules.
      const prev = rolls[rolls.length - 1];
      if (b === 1) keep = rolls[0] !== 10;
      if (b === 2) {
        if (rolls[0] === 10) keep = prev !== 10;
        else keep = false;
      }
    }
  }
  if (keep && standingCount(s.pins) === 0) keep = false;
  resetPins(s, keep);

  s.ball = null;
  s.aimX = 0;
  s.aimAngle = 0;
  s.curve = 0;
  s.power = 0.72;
  s.dragging = false;
  s.phase = current === "player" ? "aim" : "handoff";
  s.timer = current === "computer" ? 0.9 : 0;
  const frameLabel = Math.min(10, f + 1);
  if (current === "player") {
    s.message = `Frame ${frameLabel}, ball ${b + 1}. Drag the ball sideways to position it, then pull back and release.`;
  } else {
    s.message = `Computer bowls frame ${frameLabel}, ball ${b + 1}.`;
  }
}

function finishGame(s: State): void {
  const player = scoreFrames(s.bowlers.player.frames).total;
  const computer = scoreFrames(s.bowlers.computer.frames).total;
  if (player > computer) {
    s.status = "won";
    s.result = `You won ${player}–${computer}.`;
  } else if (player < computer) {
    s.status = "over";
    s.result = `Computer won ${computer}–${player}.`;
  } else {
    s.status = "over";
    s.result = `The game ended in a ${player}–${computer} tie.`;
  }
  s.phase = "settle";
  s.ball = null;
  announce(s, s.status === "won" ? "You win!" : player === computer ? "Tie game" : "Computer wins", 3);
  if (s.status === "won") burst(s.particles, VIEW_CX, 260, "#facc15", 50, 300);
}

function releaseFromDrag(s: State): void {
  const dx = s.pointerX - s.dragStartX;
  const dy = s.pointerY - s.dragStartY;
  const pull = Math.hypot(dx, dy);
  if (pull < 18) {
    s.dragging = false;
    return;
  }
  // Pulling backward launches forward. Sideways pull sets direction and hook.
  const power = clamp((pull - 18) / 190, 0.2, 1);
  const angle = clamp(-dx / 2600, -0.045, 0.045);
  const curve = clamp(-dx / 55, -3.2, 3.2) * (0.55 + power * 0.45);
  launch(s, s.aimX, angle, power, curve);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.time += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  s.flash = Math.max(0, s.flash - dt * 1.8);
  s.shake = Math.max(0, s.shake - dt * 2.5);
  s.powerPhase += dt;

  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;

  if (s.status !== "playing") return;

  if (s.phase === "rolling") {
    const steps = 6;
    for (let i = 0; i < steps; i++) stepPhysics(s, dt / steps);
    s.timer += dt;
    if ((pinsSettled(s) && s.timer > 0.4) || s.timer > 7) {
      // Let fallen pins finish their animation.
      for (const pin of s.pins) {
        if (!pin.standing) pin.fall = 1;
        pin.vx = 0;
        pin.vy = 0;
      }
      if (s.ball) s.ball.active = false;
      recordRoll(s);
    }
    return;
  }

  if (s.phase === "celebrate") {
    const steps = 3;
    for (let i = 0; i < steps; i++) stepPhysics(s, dt / steps);
    s.timer -= dt;
    if (s.timer <= 0) nextDelivery(s);
    return;
  }

  if (s.phase === "handoff") {
    s.timer -= dt;
    if (s.timer <= 0 && s.turn === "computer") computerShot(s);
    return;
  }

  if (s.phase !== "aim" || s.turn !== "player") return;

  if (s.inputLock > 0) {
    s.inputLock -= dt;
    s.keyPowerHeld = false;
    s.dragging = false;
    s.blockSpace = input.down("space") || input.down("enter");
    return;
  }
  if (s.blockSpace) {
    if (!input.down("space") && !input.down("enter")) s.blockSpace = false;
  }

  // Keyboard positioning and aim.
  if (input.down("left") || input.down("a")) s.aimX -= 16 * dt;
  if (input.down("right") || input.down("d")) s.aimX += 16 * dt;
  if (input.down("up") || input.down("w")) s.aimAngle -= 0.025 * dt;
  if (input.down("down") || input.down("s")) s.aimAngle += 0.025 * dt;
  if (input.down("q")) s.curve -= 2.5 * dt;
  if (input.down("e")) s.curve += 2.5 * dt;
  s.aimX = clamp(s.aimX, -LANE_HALF + BALL_R + 0.5, LANE_HALF - BALL_R - 0.5);
  s.aimAngle = clamp(s.aimAngle, -0.045, 0.045);
  s.curve = clamp(s.curve, -3.2, 3.2);

  if (p.pressed && !p.startedGame) {
    s.dragging = true;
    s.dragStartX = p.x;
    s.dragStartY = p.y;
  }

  if (s.dragging && p.down) {
    const dx = p.x - s.dragStartX;
    const dy = p.y - s.dragStartY;
    if (dy < 24) {
      const scale = 10.6 * depthScale(0);
      // Position follows the pointer across the lane while the pointer has not been pulled back.
      if (p.startY > H - 260 || Math.abs(p.startX - VIEW_CX) < 300) {
        s.aimX = clamp((p.x - VIEW_CX) / scale, -LANE_HALF + BALL_R + 0.5, LANE_HALF - BALL_R - 0.5);
        s.dragStartX = p.x;
      }
    }
    if (dy > 12) {
      s.power = clamp((Math.hypot(dx, dy) - 12) / 190, 0.15, 1);
      s.aimAngle = clamp(-dx / 2600, -0.045, 0.045);
      s.curve = clamp(-dx / 55, -3.2, 3.2) * (0.55 + s.power * 0.45);
    }
  }

  if (s.dragging && (p.released || !p.down)) {
    const dy = p.y - s.dragStartY;
    if (dy > 18) releaseFromDrag(s);
    else s.dragging = false;
  }

  const space = input.down("space") && !s.blockSpace;
  if (space) {
    s.keyPowerHeld = true;
    s.power = 0.25 + (Math.sin(s.powerPhase * 3.2) * 0.5 + 0.5) * 0.75;
  } else if (s.keyPowerHeld || (input.pressed("enter") && !s.blockSpace)) {
    s.keyPowerHeld = false;
    launch(s, s.aimX, s.aimAngle, input.pressed("enter") && !space ? Math.max(s.power, 0.7) : s.power, s.curve);
  }
}

function rollSymbol(rolls: number[], index: number, frame: number): string {
  const value = rolls[index];
  if (value === undefined) return "";
  if (frame < 9) {
    if (index === 0 && value === 10) return "X";
    if (index === 1 && rolls[0] + value === 10) return "/";
    if (value === 0) return "–";
    return String(value);
  }
  if (value === 10 && (index === 0 || rolls[index - 1] === 10 || (index === 2 && rolls[0] !== 10 && rolls[0] + rolls[1] === 10) || (index === 2 && rolls[1] === 10))) {
    return "X";
  }
  if (index > 0 && value !== 10) {
    const previous = rolls[index - 1];
    const sparePair = previous !== 10 && previous + value === 10 && !(index === 2 && rolls[0] === 10 && rolls[1] !== 10 && previous === rolls[1] && false);
    if (index === 1 && rolls[0] !== 10 && rolls[0] + value === 10) return "/";
    if (index === 2 && rolls[0] === 10 && rolls[1] !== 10 && rolls[1] + value === 10) return "/";
    void sparePair;
  }
  if (value === 0) return "–";
  return String(value);
}

function drawScorecard(ctx: CanvasRenderingContext2D, s: State, side: Side, y: number): void {
  const x0 = 112;
  const frameW = 76;
  const h = 58;
  const scored = scoreFrames(s.bowlers[side].frames);
  const color = side === "player" ? "#38bdf8" : "#fb923c";
  const active = s.turn === side && s.status === "playing";

  ctx.fillStyle = active ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.28)";
  roundRect(ctx, 14, y, W - 28, h + 8, 10);
  ctx.fill();
  ctx.strokeStyle = active ? color : "rgba(255,255,255,0.12)";
  ctx.lineWidth = active ? 2 : 1;
  roundRect(ctx, 14, y, W - 28, h + 8, 10);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(side === "player" ? "YOU" : "CPU", 26, y + 24);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 20px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(String(scored.total), 26, y + 46);

  for (let f = 0; f < 10; f++) {
    const x = x0 + f * frameW + (f === 9 ? 0 : 0);
    const width = f === 9 ? frameW + 8 : frameW - 4;
    const current = s.frame[side] === f && active;
    ctx.fillStyle = current ? "rgba(250, 204, 21, 0.16)" : "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(x, y + 5, width, h - 2);
    ctx.strokeStyle = "rgba(226, 232, 240, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y + 5, width, h - 2);

    ctx.fillStyle = "rgba(226,232,240,0.55)";
    ctx.font = "700 9px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(f + 1), x + 9, y + 13);

    const rolls = s.bowlers[side].frames[f];
    const boxes = f === 9 ? 3 : 2;
    const boxW = f === 9 ? 20 : 22;
    for (let i = 0; i < boxes; i++) {
      const bx = x + width - (boxes - i) * boxW - 2;
      const by = y + 7;
      ctx.strokeStyle = "rgba(226,232,240,0.35)";
      ctx.strokeRect(bx, by, boxW, 20);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 14px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(rollSymbol(rolls, i, f), bx + boxW / 2, by + 11);
    }
    const total = scored.totals[f];
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 17px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(total === null ? "" : String(total), x + width / 2, y + 45);
  }
}

function drawLane(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#17110d"],
    [0.3, "#241a14"],
    [1, "#120d0a"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // Back wall and masking unit
  const wall = ctx.createLinearGradient(0, 130, 0, 250);
  wall.addColorStop(0, "#1e293b");
  wall.addColorStop(1, "#0f172a");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 132, W, 120);

  for (let i = 0; i < 9; i++) {
    const x = 90 + i * 98;
    ctx.fillStyle = i % 2 ? "rgba(56,189,248,0.08)" : "rgba(251,146,60,0.07)";
    ctx.fillRect(x, 142, 70, 34);
  }

  const quad = (x1: number, y1: number, x2: number, y2: number, fill: string | CanvasGradient) => {
    const a = project(x1, y1);
    const b = project(x2, y1);
    const c = project(x2, y2);
    const d = project(x1, y2);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  };

  // Approach and surrounding floor
  ctx.fillStyle = "#3b2a1d";
  ctx.fillRect(0, 470, W, H - 470);

  // Gutters
  quad(-GUTTER_OUTER - 5, -2, -LANE_HALF, PIN_DECK_END + 4, "#111827");
  quad(LANE_HALF, -2, GUTTER_OUTER + 5, PIN_DECK_END + 4, "#111827");
  quad(-GUTTER_OUTER - 1.5, -2, -GUTTER_OUTER + 1.5, PIN_DECK_END + 4, "#475569");
  quad(GUTTER_OUTER - 1.5, -2, GUTTER_OUTER + 1.5, PIN_DECK_END + 4, "#475569");

  const wood = ctx.createLinearGradient(0, 190, 0, NEAR_Y);
  wood.addColorStop(0, "#b9824a");
  wood.addColorStop(0.45, "#d9a86a");
  wood.addColorStop(1, "#e8bd82");
  quad(-LANE_HALF, -2, LANE_HALF, PIN_DECK_END + 4, wood);

  // Boards
  ctx.strokeStyle = "rgba(92, 52, 20, 0.28)";
  ctx.lineWidth = 1;
  const boards = 39;
  for (let i = 1; i < boards; i++) {
    const x = -LANE_HALF + (i / boards) * LANE_HALF * 2;
    const a = project(x, -2);
    const b = project(x, PIN_DECK_END + 4);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Pin deck slightly different tone
  quad(-LANE_HALF, 57, LANE_HALF, PIN_DECK_END + 4, "rgba(120, 72, 32, 0.18)");

  // Lane arrows
  const arrows = [-15, -10, -5, 0, 5, 10, 15];
  ctx.fillStyle = "rgba(74, 38, 16, 0.75)";
  arrows.forEach((x, i) => {
    const y = 15 + Math.abs(i - 3) * 0.0 + (3 - Math.abs(i - 3)) * -1.2;
    const tip = project(x, y + 1.3);
    const left = project(x - 0.9, y);
    const right = project(x + 0.9, y);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fill();
  });

  // Aiming dots
  ctx.fillStyle = "rgba(74, 38, 16, 0.7)";
  for (const x of [-15, -10, -5, 0, 5, 10, 15]) {
    const p = project(x, 7);
    circle(ctx, p.x, p.y, Math.max(1.5, 3.2 * p.s));
    ctx.fill();
  }

  // Foul line
  const fl = project(-LANE_HALF, 0.4);
  const fr = project(LANE_HALF, 0.4);
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(fl.x, fl.y);
  ctx.lineTo(fr.x, fr.y);
  ctx.stroke();

  // Pit behind pins
  quad(-GUTTER_OUTER - 5, PIN_DECK_END + 1, GUTTER_OUTER + 5, PIN_DECK_END + 5, "#09090b");

  // Shine
  const shine = ctx.createLinearGradient(VIEW_CX - 200, 0, VIEW_CX + 200, 0);
  shine.addColorStop(0, "rgba(255,255,255,0)");
  shine.addColorStop(0.5, "rgba(255,255,255,0.10)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  quad(-8, 2, 8, 56, shine);
}

function drawPin(ctx: CanvasRenderingContext2D, pin: Pin): void {
  if (!pin.active && pin.fall >= 1 && (Math.abs(pin.x) > GUTTER_OUTER || pin.y > PIN_DECK_END + 1)) return;
  const p = project(pin.x, pin.y);
  const scale = p.s * 1.75;
  const height = 46 * scale;
  const width = 15 * scale;

  ctx.save();
  ctx.translate(p.x, p.y);
  if (!pin.standing) {
    const t = clamp(pin.fall, 0, 1);
    const dir = Math.cos(pin.fallDir) >= 0 ? 1 : -1;
    ctx.rotate(dir * t * 1.35 + pin.spin * t * 0.08);
    ctx.translate(0, -height * 0.15 * t);
    ctx.globalAlpha = pin.active ? 1 : 0.65;
  }

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(2 * scale, 2 * scale, width * 0.62, width * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
  body.addColorStop(0, "#cbd5e1");
  body.addColorStop(0.35, "#ffffff");
  body.addColorStop(1, "#94a3b8");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-width * 0.42, 0);
  ctx.bezierCurveTo(-width * 0.62, -height * 0.28, -width * 0.5, -height * 0.42, -width * 0.2, -height * 0.58);
  ctx.bezierCurveTo(-width * 0.12, -height * 0.7, -width * 0.28, -height * 0.78, -width * 0.25, -height * 0.9);
  ctx.quadraticCurveTo(0, -height * 1.04, width * 0.25, -height * 0.9);
  ctx.bezierCurveTo(width * 0.28, -height * 0.78, width * 0.12, -height * 0.7, width * 0.2, -height * 0.58);
  ctx.bezierCurveTo(width * 0.5, -height * 0.42, width * 0.62, -height * 0.28, width * 0.42, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#dc2626";
  ctx.fillRect(-width * 0.2, -height * 0.73, width * 0.4, height * 0.045);
  ctx.fillRect(-width * 0.18, -height * 0.65, width * 0.36, height * 0.04);
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, spin: number, side: Side): void {
  const p = project(x, y);
  const r = Math.max(3, BALL_R * 10.6 * p.s * 0.92);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.15, p.y + r * 0.15, r, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  const base = side === "player" ? ["#60a5fa", "#1d4ed8", "#172554"] : ["#fb923c", "#c2410c", "#431407"];
  const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r - r * 0.35, r * 0.1, p.x, p.y - r, r);
  g.addColorStop(0, base[0]);
  g.addColorStop(0.45, base[1]);
  g.addColorStop(1, base[2]);
  ctx.fillStyle = g;
  circle(ctx, p.x, p.y - r, r);
  ctx.fill();

  ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
  for (let i = 0; i < 3; i++) {
    const a = spin + i * 2.1;
    const hx = p.x + Math.cos(a) * r * 0.35 + (i - 1) * r * 0.12;
    const hy = p.y - r + Math.sin(a) * r * 0.28 - r * 0.1;
    circle(ctx, hx, hy, Math.max(1, r * 0.11));
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(p.x - r * 0.35, p.y - r * 1.4, r * 0.22, r * 0.12, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawAimGuide(ctx: CanvasRenderingContext2D, s: State): void {
  if (s.status !== "playing" || s.turn !== "player" || s.phase !== "aim") return;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  let x = s.aimX;
  let y = 0;
  let vx = Math.sin(s.aimAngle) * 30;
  const vy = Math.cos(s.aimAngle) * 30;
  const start = project(x, y);
  ctx.moveTo(start.x, start.y);
  for (let i = 0; i < 40; i++) {
    const step = 1 / 40;
    vx += s.curve * step * (0.6 + y / 30) * 2;
    x += vx * step * 2;
    y += vy * step * 2;
    if (Math.abs(x) > LANE_HALF) break;
    const p = project(x, y);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  if (s.dragging) {
    const dy = s.pointerY - s.dragStartY;
    if (dy > 10) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.dragStartX, s.dragStartY);
      ctx.lineTo(s.pointerX, s.pointerY);
      ctx.stroke();
    }
  }

  // Power and curve meters
  const mx = 28;
  const my = 330;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  roundRect(ctx, mx, my, 54, 190, 12);
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("POWER", mx + 27, my + 16);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, mx + 17, my + 28, 20, 140, 8);
  ctx.fill();
  const ph = 140 * clamp(s.power, 0, 1);
  const pg = ctx.createLinearGradient(0, my + 168, 0, my + 28);
  pg.addColorStop(0, "#22c55e");
  pg.addColorStop(0.6, "#facc15");
  pg.addColorStop(1, "#ef4444");
  ctx.fillStyle = pg;
  roundRect(ctx, mx + 17, my + 168 - ph, 20, Math.max(2, ph), 8);
  ctx.fill();

  const cx = W - 92;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  roundRect(ctx, cx, my + 50, 70, 90, 12);
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("CURVE", cx + 35, my + 68);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.beginPath();
  ctx.moveTo(cx + 10, my + 105);
  ctx.lineTo(cx + 60, my + 105);
  ctx.stroke();
  ctx.fillStyle = "#38bdf8";
  circle(ctx, cx + 35 + (s.curve / 3.2) * 23, my + 105, 7);
  ctx.fill();
  ctx.fillStyle = "rgba(226,232,240,0.7)";
  ctx.font = "600 10px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(s.curve < -0.3 ? "Hook left" : s.curve > 0.3 ? "Hook right" : "Straight", cx + 35, my + 128);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 6, (Math.random() - 0.5) * s.shake * 4);
  drawLane(ctx);

  const pins = [...s.pins].sort((a, b) => b.y - a.y || a.x - b.x);
  const ball = s.ball;
  let ballDrawn = false;
  const drawCurrentBall = () => {
    if (!ball || ballDrawn) return;
    if (ball.trail.length > 1) {
      ctx.strokeStyle = s.turn === "player" ? "rgba(96,165,250,0.22)" : "rgba(251,146,60,0.22)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ball.trail.forEach((pt, i) => {
        const p = project(pt.x, pt.y);
        if (i === 0) ctx.moveTo(p.x, p.y - 4);
        else ctx.lineTo(p.x, p.y - 4);
      });
      ctx.stroke();
    }
    if (ball.y < PIN_DECK_END + 0.6) drawBall(ctx, ball.x, ball.y, ball.spin, s.turn);
    ballDrawn = true;
  };

  for (const pin of pins) {
    if (ball && !ballDrawn && ball.y > pin.y) drawCurrentBall();
    drawPin(ctx, pin);
  }
  drawCurrentBall();

  if (!ball && s.phase === "aim" && s.turn === "player" && (s.status === "playing" || s.status === "ready")) {
    drawBall(ctx, s.aimX, 0, time * 0.4, "player");
  }
  if (!ball && s.turn === "computer" && s.phase === "handoff" && s.status === "playing") {
    drawBall(ctx, -3, 0, 0, "computer");
  }

  drawAimGuide(ctx, s);
  ctx.restore();

  if (s.flash > 0) {
    ctx.fillStyle = `rgba(255, 236, 170, ${s.flash * 0.16})`;
    ctx.fillRect(0, 130, W, H - 130);
  }

  drawScorecard(ctx, s, "player", 6);
  drawScorecard(ctx, s, "computer", 76);

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.status === "playing" || s.status === "ready") {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(ctx, 250, H - 38, 460, 28, 10);
    ctx.fill();
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.message.length > 78 ? `${s.message.slice(0, 75)}…` : s.message, 480, H - 24);
  }

  if (s.bannerTimer > 0 && s.banner) {
    ctx.save();
    const pop = 1 + Math.max(0, s.bannerTimer - 1.2) * 0.25;
    ctx.globalAlpha = clamp(s.bannerTimer * 2.5, 0, 1);
    ctx.translate(VIEW_CX, 285);
    ctx.scale(pop, pop);
    ctx.font = "900 46px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.strokeText(s.banner, 0, 0);
    ctx.fillStyle = s.banner.includes("STRIKE") ? "#fde047" : s.banner.includes("SPARE") ? "#7dd3fc" : "#f8fafc";
    ctx.fillText(s.banner, 0, 0);
    ctx.restore();
  }

  if (s.status === "won" || s.status === "over") {
    const player = scoreFrames(s.bowlers.player.frames).total;
    const computer = scoreFrames(s.bowlers.computer.frames).total;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 145, W, H - 145);
    ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
    roundRect(ctx, W / 2 - 230, 220, 460, 170, 18);
    ctx.fill();
    ctx.strokeStyle = s.status === "won" ? "#facc15" : "#fb923c";
    ctx.lineWidth = 2;
    roundRect(ctx, W / 2 - 230, 220, 460, 170, 18);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = s.status === "won" ? "#fde68a" : "#fdba74";
    ctx.font = "800 34px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(s.status === "won" ? "You win!" : player === computer ? "Tie game" : "Computer wins", W / 2, 270);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`You ${player}   •   Computer ${computer}`, W / 2, 318);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`${s.playerStrikes} strikes  •  ${s.playerSpares} spares`, W / 2, 354);
  }
}

function hud(s: State) {
  const player = scoreFrames(s.bowlers.player.frames).total;
  const computer = scoreFrames(s.bowlers.computer.frames).total;
  const ended = s.status === "won" || s.status === "over";
  return {
    score: player,
    status: s.status,
    title: ended ? (s.status === "won" ? "You won" : player === computer ? "Tie game" : "Computer won") : "Ten-Pin Bowling",
    stats: [
      { label: "You", value: String(player) },
      { label: "Computer", value: String(computer) },
      { label: "Frame", value: `${Math.min(10, s.frame.player + 1)}/10` },
      { label: "Strikes", value: String(s.playerStrikes) },
    ],
    message: ended ? s.result : s.message,
    summary: ended
      ? `Ten-Pin Bowling • ${s.result} You had ${s.playerStrikes} strikes and ${s.playerSpares} spares.`
      : `Ten-Pin Bowling • you ${player}, computer ${computer}`,
  };
}

export const tenPinBowling: VideoDefinition<State> = {
  slug: "ten-pin-bowling",
  width: W,
  height: H,
  hint: "Drag the ball sideways to position it. Pull back and release to roll; sideways pull adds direction and curve. Arrow keys move and aim, Q/E set curve, hold and release Space to roll.",
  startLabel: "Click, tap, or press Space to start",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "▶", key: "right", hold: true },
    { label: "Aim ◀", key: "up", hold: true },
    { label: "Aim ▶", key: "down", hold: true },
    { label: "Curve ◀", key: "q", hold: true },
    { label: "Curve ▶", key: "e", hold: true },
    { label: "Hold & release", key: "space", hold: true },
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
