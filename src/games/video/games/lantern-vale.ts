import {
  addPopup,
  burst,
  circle,
  clamp,
  dist,
  drawLabel,
  drawParticles,
  drawPopups,
  lerp,
  roundRect,
  updateParticles,
  updatePopups,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 960;
const H = 600;
const HORIZON = 148;
const FOCAL = 390;
const EYE = 176;
const CAM_BACK = 250;
const PLAYER_R = 18;
const LIVES = 3;

interface Solid {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: "hedge" | "wall" | "gate" | "planter";
  gate?: number;
}

interface Lantern {
  x: number;
  z: number;
  lit: boolean;
  district: number;
}

interface Hazard {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  minX: number;
  maxX: number;
  kind: "ball" | "thorn";
}

interface Firefly {
  x: number;
  z: number;
  taken: boolean;
  bob: number;
}

interface Keeper {
  x: number;
  z: number;
  tx: number;
  tz: number;
  facing: number;
  alert: number;
  path: { x: number; z: number }[];
  step: number;
}

interface State {
  status: VideoStatus;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  camX: number;
  camZ: number;
  lives: number;
  invuln: number;
  score: number;
  lanterns: Lantern[];
  solids: Solid[];
  hazards: Hazard[];
  flies: Firefly[];
  keeper: Keeper | null;
  district: number;
  banner: string;
  bannerTimer: number;
  particles: Particle[];
  popups: Popup[];
  t: number;
  step: number;
  walkTarget: { x: number; z: number } | null;
}

const DISTRICTS = [
  { name: "The Lawn", z0: 40, z1: 640 },
  { name: "Rose Walk", z0: 640, z1: 1260 },
  { name: "Glass Gallery", z0: 1260, z1: 1880 },
  { name: "The Terrace", z0: 1880, z1: 2520 },
];

function project(camX: number, camZ: number, x: number, z: number, y = 0) {
  const dz = Math.max(36, z - camZ);
  const scale = FOCAL / dz;
  return {
    sx: W / 2 + (x - camX) * scale,
    sy: HORIZON + EYE * scale - y * scale,
    scale,
    dz,
  };
}

function unproject(camX: number, camZ: number, sx: number, sy: number) {
  const scale = clamp((sy - HORIZON) / EYE, 0.18, 2.4);
  const dz = FOCAL / scale;
  return {
    x: camX + (sx - W / 2) / scale,
    z: camZ + dz,
  };
}

function districtAt(z: number): number {
  for (let i = DISTRICTS.length - 1; i >= 0; i--) {
    if (z >= DISTRICTS[i].z0) return i;
  }
  return 0;
}

function buildWorld(): Pick<State, "solids" | "lanterns" | "hazards" | "flies" | "keeper"> {
  const solids: Solid[] = [
    { x: -430, z: 20, w: 40, d: 2520, h: 70, kind: "wall" },
    { x: 390, z: 20, w: 40, d: 2520, h: 70, kind: "wall" },
    { x: -430, z: 0, w: 860, d: 28, h: 54, kind: "wall" },

    { x: -378, z: 150, w: 36, d: 430, h: 52, kind: "hedge" },
    { x: 342, z: 150, w: 36, d: 430, h: 52, kind: "hedge" },
    { x: -320, z: 220, w: 90, d: 70, h: 28, kind: "planter" },
    { x: 280, z: 250, w: 90, d: 54, h: 28, kind: "planter" },
    { x: -250, z: 430, w: 70, d: 54, h: 26, kind: "planter" },

    { x: -390, z: 760, w: 270, d: 28, h: 78, kind: "hedge" },
    { x: 120, z: 760, w: 270, d: 28, h: 78, kind: "hedge" },
    { x: -160, z: 790, w: 28, d: 180, h: 78, kind: "hedge" },
    { x: 80, z: 920, w: 28, d: 170, h: 78, kind: "hedge" },
    { x: -390, z: 1080, w: 300, d: 28, h: 78, kind: "hedge" },
    { x: 40, z: 1080, w: 350, d: 28, h: 78, kind: "hedge" },

    { x: -390, z: 1288, w: 250, d: 36, h: 96, kind: "wall" },
    { x: 140, z: 1288, w: 250, d: 36, h: 96, kind: "wall" },
    { x: -250, z: 1460, w: 70, d: 70, h: 88, kind: "wall" },
    { x: 180, z: 1580, w: 70, d: 70, h: 88, kind: "wall" },
    { x: -160, z: 1700, w: 64, d: 64, h: 88, kind: "wall" },

    { x: -280, z: 2040, w: 120, d: 48, h: 34, kind: "planter" },
    { x: 160, z: 2140, w: 130, d: 48, h: 34, kind: "planter" },
    { x: 90, z: 2280, w: 90, d: 42, h: 34, kind: "planter" },
    { x: -150, z: 2504, w: 300, d: 28, h: 110, kind: "wall" },

    { x: -90, z: 620, w: 180, d: 22, h: 84, kind: "gate", gate: 0 },
    { x: -90, z: 1240, w: 180, d: 22, h: 84, kind: "gate", gate: 1 },
    { x: -90, z: 1860, w: 180, d: 22, h: 84, kind: "gate", gate: 2 },
    { x: -70, z: 2420, w: 140, d: 20, h: 96, kind: "gate", gate: 3 },
  ];

  const lanterns: Lantern[] = [
    { x: 210, z: 545, lit: false, district: 0 },
    { x: -250, z: 1160, lit: false, district: 1 },
    { x: 250, z: 1760, lit: false, district: 2 },
    { x: 0, z: 2320, lit: false, district: 3 },
  ];

  const hazards: Hazard[] = [
    { x: -180, z: 280, vx: 110, vz: 0, r: 16, minX: -280, maxX: -70, kind: "ball" },
    { x: 170, z: 400, vx: -100, vz: 0, r: 16, minX: 80, maxX: 280, kind: "ball" },
    { x: 40, z: 470, vx: 80, vz: 0, r: 15, minX: -40, maxX: 120, kind: "ball" },
    { x: -200, z: 860, vx: 0, vz: 0, r: 22, minX: -200, maxX: -200, kind: "thorn" },
    { x: 210, z: 980, vx: 0, vz: 0, r: 22, minX: 210, maxX: 210, kind: "thorn" },
    { x: -250, z: 1000, vx: 0, vz: 0, r: 20, minX: -250, maxX: -250, kind: "thorn" },
    { x: -180, z: 2100, vx: 100, vz: 0, r: 15, minX: -280, maxX: -80, kind: "ball" },
    { x: 190, z: 2220, vx: -90, vz: 0, r: 15, minX: 90, maxX: 300, kind: "ball" },
  ];

  const flies: Firefly[] = [
    { x: -40, z: 180, taken: false, bob: 0 },
    { x: 80, z: 340, taken: false, bob: 1.2 },
    { x: -200, z: 480, taken: false, bob: 2.1 },
    { x: 40, z: 700, taken: false, bob: 0.4 },
    { x: -280, z: 900, taken: false, bob: 1.7 },
    { x: 160, z: 1120, taken: false, bob: 2.4 },
    { x: -120, z: 1400, taken: false, bob: 0.8 },
    { x: 90, z: 1540, taken: false, bob: 1.5 },
    { x: -180, z: 1680, taken: false, bob: 2.8 },
    { x: 40, z: 2000, taken: false, bob: 0.3 },
    { x: -200, z: 2180, taken: false, bob: 1.1 },
    { x: 220, z: 2300, taken: false, bob: 2.2 },
  ];

  const keeper: Keeper = {
    x: 0,
    z: 1500,
    tx: 180,
    tz: 1500,
    facing: 0,
    alert: 0,
    path: [
      { x: 180, z: 1420 },
      { x: 180, z: 1680 },
      { x: -180, z: 1680 },
      { x: -180, z: 1420 },
    ],
    step: 0,
  };

  return { solids, lanterns, hazards, flies, keeper };
}

function create(): State {
  const world = buildWorld();
  return {
    status: "ready",
    x: 0,
    z: 120,
    vx: 0,
    vz: 0,
    face: 0,
    camX: 0,
    camZ: 120 - CAM_BACK,
    lives: LIVES,
    invuln: 0,
    score: 0,
    ...world,
    district: 0,
    banner: "The Lawn",
    bannerTimer: 0,
    particles: [],
    popups: [],
    t: 0,
    step: 0,
    walkTarget: null,
  };
}

function litCount(s: State): number {
  return s.lanterns.filter((l) => l.lit).length;
}

function gateOpen(s: State, gate: number): boolean {
  if (gate === 3) return litCount(s) === 4;
  return s.lanterns[gate]?.lit ?? false;
}

function blocked(s: State, x: number, z: number): boolean {
  if (x < -380 + PLAYER_R || x > 380 - PLAYER_R || z < 48 || z > 2490) return true;
  for (const solid of s.solids) {
    if (solid.kind === "gate" && solid.gate !== undefined && gateOpen(s, solid.gate)) continue;
    const nx = clamp(x, solid.x, solid.x + solid.w);
    const nz = clamp(z, solid.z, solid.z + solid.d);
    if (dist(x, z, nx, nz) < PLAYER_R) return true;
  }
  return false;
}

function movePlayer(s: State, dx: number, dz: number) {
  const nx = s.x + dx;
  const nz = s.z + dz;
  if (!blocked(s, nx, s.z)) s.x = nx;
  if (!blocked(s, s.x, nz)) s.z = nz;
}

function hurt(s: State, reason: string) {
  if (s.invuln > 0 || s.status !== "playing") return;
  s.lives -= 1;
  s.invuln = 1.6;
  s.walkTarget = null;
  addPopup(s.popups, W / 2, 210, reason, "#fecaca");
  burst(s.particles, W / 2, 360, "#fca5a5", 14, 160);
  if (s.lives <= 0) {
    s.status = "over";
    s.banner = "The vale went dark";
    return;
  }
  const start = DISTRICTS[s.district];
  s.x = 0;
  s.z = start.z0 + 70;
  s.vx = 0;
  s.vz = 0;
}

function nearLantern(s: State): Lantern | null {
  let best: Lantern | null = null;
  let bestD = 74;
  for (const lantern of s.lanterns) {
    if (lantern.lit) continue;
    const d = dist(s.x, s.z, lantern.x, lantern.z);
    if (d < bestD) {
      best = lantern;
      bestD = d;
    }
  }
  return best;
}

function tryLight(s: State) {
  const lantern = nearLantern(s);
  if (!lantern) return;
  lantern.lit = true;
  s.score += 400;
  addPopup(s.popups, W / 2, 200, "Lantern lit", "#fde68a");
  burst(s.particles, W / 2, 340, "#fde68a", 18, 170);
  const next = lantern.district < 3 ? DISTRICTS[lantern.district + 1].name : "Observatory open";
  s.banner = lantern.district < 3 ? `Gate open · ${next}` : "The observatory is open";
  s.bannerTimer = 1.8;
}

function updateKeeper(s: State, dt: number) {
  const keeper = s.keeper;
  if (!keeper || s.district < 2) {
    if (keeper) keeper.alert = 0;
    return;
  }
  const goal = keeper.path[keeper.step];
  const dx = goal.x - keeper.x;
  const dz = goal.z - keeper.z;
  const d = Math.hypot(dx, dz);
  if (d < 8) keeper.step = (keeper.step + 1) % keeper.path.length;
  else {
    const speed = s.district === 3 ? 92 : 74;
    keeper.x += (dx / d) * speed * dt;
    keeper.z += (dz / d) * speed * dt;
    keeper.facing = Math.atan2(dx, dz);
  }

  const toPlayer = Math.atan2(s.x - keeper.x, s.z - keeper.z);
  let diff = toPlayer - keeper.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const range = dist(s.x, s.z, keeper.x, keeper.z);
  const seen = range < 210 && Math.abs(diff) < 0.55 && s.invuln <= 0;
  if (seen) keeper.alert += dt;
  else keeper.alert = Math.max(0, keeper.alert - dt * 1.4);
  if (range < 28) hurt(s, "Caught!");
  else if (keeper.alert > 0.55) hurt(s, "Spotted!");
}

function update(s: State, input: { down: (key: string) => boolean; pressed: (key: string) => boolean; pointer: { x: number; y: number; down: boolean; startedGame?: boolean } }, dt: number) {
  s.t += dt;
  s.invuln = Math.max(0, s.invuln - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  for (const fly of s.flies) fly.bob += dt * 3;

  for (const hazard of s.hazards) {
    if (hazard.kind !== "ball") continue;
    hazard.x += hazard.vx * dt;
    if (hazard.x < hazard.minX || hazard.x > hazard.maxX) {
      hazard.vx *= -1;
      hazard.x = clamp(hazard.x, hazard.minX, hazard.maxX);
    }
  }

  if (s.status === "ready") {
    s.camX = Math.sin(s.t * 0.35) * 24;
    s.camZ = 40 + Math.sin(s.t * 0.2) * 8;
    return;
  }
  if (s.status !== "playing") return;

  let ax = 0;
  let az = 0;
  if (input.down("left") || input.down("a")) ax -= 1;
  if (input.down("right") || input.down("d")) ax += 1;
  if (input.down("up") || input.down("w")) az += 1;
  if (input.down("down") || input.down("s")) az -= 1;

  if (input.pointer.down && !input.pointer.startedGame) {
    const target = unproject(s.camX, s.camZ, input.pointer.x, input.pointer.y);
    s.walkTarget = { x: clamp(target.x, -360, 360), z: clamp(target.z, 60, 2480) };
  } else if (!input.pointer.down) {
    s.walkTarget = null;
  }

  if (ax === 0 && az === 0 && s.walkTarget) {
    const dx = s.walkTarget.x - s.x;
    const dz = s.walkTarget.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > 10) {
      ax = dx / d;
      az = dz / d;
    }
  } else if (ax !== 0 || az !== 0) {
    const len = Math.hypot(ax, az) || 1;
    ax /= len;
    az /= len;
  }

  const speed = 198;
  s.vx = lerp(s.vx, ax * speed, 1 - Math.pow(0.0008, dt));
  s.vz = lerp(s.vz, az * speed, 1 - Math.pow(0.0008, dt));
  if (Math.hypot(s.vx, s.vz) > 12) {
    s.face = Math.atan2(s.vx, s.vz);
    s.step += dt * 10;
  }
  movePlayer(s, s.vx * dt, s.vz * dt);

  if (input.pressed("space") || input.pressed("enter")) tryLight(s);

  for (const fly of s.flies) {
    if (fly.taken) continue;
    if (dist(s.x, s.z, fly.x, fly.z) < 28) {
      fly.taken = true;
      s.score += 50;
      addPopup(s.popups, W / 2, 230, "+50", "#fde68a");
    }
  }

  for (const hazard of s.hazards) {
    if (dist(s.x, s.z, hazard.x, hazard.z) < hazard.r + PLAYER_R - 2) {
      hurt(s, hazard.kind === "thorn" ? "Thorns!" : "Croquet!");
    }
  }

  updateKeeper(s, dt);

  const district = districtAt(s.z);
  if (district !== s.district) {
    s.district = district;
    s.banner = DISTRICTS[district].name;
    s.bannerTimer = 1.6;
  }

  if (litCount(s) === 4 && s.z > 2440 && Math.abs(s.x) < 64) {
    s.status = "won";
    s.score += s.lives * 250;
    s.banner = "The vale is lit";
  }

  s.camX = lerp(s.camX, s.x, 1 - Math.pow(0.002, dt));
  s.camZ = lerp(s.camZ, s.z - CAM_BACK, 1 - Math.pow(0.004, dt));
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amount, 0, 255);
  const g = clamp(((n >> 8) & 255) + amount, 0, 255);
  const b = clamp((n & 255) + amount, 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function drawSolid(ctx: CanvasRenderingContext2D, s: State, solid: Solid) {
  if (solid.kind === "gate" && solid.gate !== undefined && gateOpen(s, solid.gate)) return;
  const farZ = solid.z + solid.d;
  if (farZ < s.camZ + 40) return;
  const nearZ = Math.max(solid.z, s.camZ + 48);
  if (farZ <= nearZ) return;
  const near = project(s.camX, s.camZ, solid.x, nearZ, 0);
  const far = project(s.camX, s.camZ, solid.x, farZ, 0);
  if (near.sy < HORIZON - 20 && far.sy < HORIZON - 20) return;
  const x0 = project(s.camX, s.camZ, solid.x, nearZ, solid.h);
  const x1 = project(s.camX, s.camZ, solid.x + solid.w, nearZ, solid.h);
  const x2 = project(s.camX, s.camZ, solid.x + solid.w, nearZ, 0);
  const x3 = project(s.camX, s.camZ, solid.x, nearZ, 0);
  const topNearL = x0;
  const topNearR = x1;
  const topFarL = project(s.camX, s.camZ, solid.x, farZ, solid.h);
  const topFarR = project(s.camX, s.camZ, solid.x + solid.w, farZ, solid.h);

  const base = solid.kind === "hedge" ? "#1f6b3a" : solid.kind === "gate" ? "#6b4a28" : solid.kind === "planter" ? "#3f6212" : "#3f3a46";
  ctx.beginPath();
  ctx.moveTo(topFarL.sx, topFarL.sy);
  ctx.lineTo(topFarR.sx, topFarR.sy);
  ctx.lineTo(topNearR.sx, topNearR.sy);
  ctx.lineTo(topNearL.sx, topNearL.sy);
  ctx.closePath();
  ctx.fillStyle = shade(base, 28);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x0.sx, x0.sy);
  ctx.lineTo(x1.sx, x1.sy);
  ctx.lineTo(x2.sx, x2.sy);
  ctx.lineTo(x3.sx, x3.sy);
  ctx.closePath();
  ctx.fillStyle = base;
  ctx.fill();
  if (solid.kind === "gate") {
    drawLabel(ctx, solid.gate === 3 ? "OBSERVATORY" : "GATE", (x0.sx + x1.sx) / 2, (x0.sy + x3.sy) / 2, Math.max(9, 12 * x0.scale), "#fde68a");
  }
}

function drawBillboard(
  ctx: CanvasRenderingContext2D,
  s: State,
  x: number,
  z: number,
  drawBody: (scale: number) => void
) {
  const p = project(s.camX, s.camZ, x, z, 0);
  if (p.sy < HORIZON - 10 || p.sy > H + 40) return;
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 16 * p.scale, 6 * p.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  drawBody(p.scale);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 40);
  sky.addColorStop(0, "#0b1224");
  sky.addColorStop(1, "#243044");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#f4e7c3";
  circle(ctx, 760, 64, 22);
  ctx.fill();
  ctx.fillStyle = "rgba(244, 231, 195, 0.18)";
  circle(ctx, 760, 64, 40);
  ctx.fill();
  for (let i = 0; i < 28; i++) {
    const sx = (i * 97) % W;
    const sy = 18 + ((i * 53) % 110);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }

  ctx.fillStyle = "#172033";
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 8);
  ctx.lineTo(180, HORIZON - 36);
  ctx.lineTo(340, HORIZON + 4);
  ctx.lineTo(520, HORIZON - 52);
  ctx.lineTo(700, HORIZON - 8);
  ctx.lineTo(860, HORIZON - 40);
  ctx.lineTo(W, HORIZON + 6);
  ctx.lineTo(W, HORIZON + 30);
  ctx.lineTo(0, HORIZON + 30);
  ctx.fill();

  const ground = ctx.createLinearGradient(0, HORIZON, 0, H);
  ground.addColorStop(0, "#1c3324");
  ground.addColorStop(1, "#0e1a12");
  ctx.fillStyle = ground;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  for (let z = Math.floor((s.camZ + 40) / 80) * 80; z < s.camZ + 900; z += 80) {
    const a = project(s.camX, s.camZ, -380, z, 0);
    const b = project(s.camX, s.camZ, 380, z, 0);
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
  }
  const pathL = project(s.camX, s.camZ, -46, s.camZ + 40, 0);
  const pathR = project(s.camX, s.camZ, 46, s.camZ + 40, 0);
  const pathLF = project(s.camX, s.camZ, -28, s.camZ + 860, 0);
  const pathRF = project(s.camX, s.camZ, 28, s.camZ + 860, 0);
  ctx.fillStyle = "rgba(196, 164, 106, 0.28)";
  ctx.beginPath();
  ctx.moveTo(pathL.sx, pathL.sy);
  ctx.lineTo(pathR.sx, pathR.sy);
  ctx.lineTo(pathRF.sx, pathRF.sy);
  ctx.lineTo(pathLF.sx, pathLF.sy);
  ctx.closePath();
  ctx.fill();

  type Item = { z: number; draw: () => void };
  const items: Item[] = [];

  for (const solid of s.solids) {
    items.push({
      z: solid.z + solid.d,
      draw: () => drawSolid(ctx, s, solid),
    });
  }

  for (const lantern of s.lanterns) {
    items.push({
      z: lantern.z,
      draw: () => {
        const p = project(s.camX, s.camZ, lantern.x, lantern.z, 0);
        const top = project(s.camX, s.camZ, lantern.x, lantern.z, 54);
        ctx.strokeStyle = "#8a6a3a";
        ctx.lineWidth = Math.max(2, 4 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.sx, p.sy);
        ctx.lineTo(top.sx, top.sy);
        ctx.stroke();
        ctx.fillStyle = lantern.lit ? "#fde68a" : "#6b5a3a";
        ctx.shadowColor = lantern.lit ? "#fde68a" : "transparent";
        ctx.shadowBlur = lantern.lit ? 22 : 0;
        roundRect(ctx, top.sx - 8 * p.scale, top.sy - 10 * p.scale, 16 * p.scale, 18 * p.scale, 3);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (!lantern.lit && dist(s.x, s.z, lantern.x, lantern.z) < 88) {
          drawLabel(ctx, "Space", top.sx, top.sy - 18 * p.scale, 12, "#fde68a");
        }
      },
    });
  }

  for (const fly of s.flies) {
    if (fly.taken) continue;
    items.push({
      z: fly.z,
      draw: () => {
        const y = 18 + Math.sin(fly.bob) * 6;
        const p = project(s.camX, s.camZ, fly.x, fly.z, y);
        ctx.fillStyle = "#fde68a";
        ctx.shadowColor = "#fde68a";
        ctx.shadowBlur = 12;
        circle(ctx, p.sx, p.sy, Math.max(2, 4 * p.scale));
        ctx.fill();
        ctx.shadowBlur = 0;
      },
    });
  }

  for (const hazard of s.hazards) {
    items.push({
      z: hazard.z,
      draw: () => {
        const p = project(s.camX, s.camZ, hazard.x, hazard.z, hazard.kind === "thorn" ? 8 : 12);
        if (hazard.kind === "thorn") {
          ctx.fillStyle = "#3f6212";
          circle(ctx, p.sx, p.sy, hazard.r * p.scale);
          ctx.fill();
          ctx.fillStyle = "#a3e635";
          circle(ctx, p.sx, p.sy - 4 * p.scale, 4 * p.scale);
          ctx.fill();
        } else {
          ctx.fillStyle = "#f8fafc";
          circle(ctx, p.sx, p.sy, hazard.r * p.scale);
          ctx.fill();
          ctx.strokeStyle = "#be123c";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, hazard.r * p.scale * 0.55, 0.2, 2.4);
          ctx.stroke();
        }
      },
    });
  }

  if (s.keeper && s.district >= 2) {
    const keeper = s.keeper;
    items.push({
      z: keeper.z,
      draw: () => {
        const p = project(s.camX, s.camZ, keeper.x, keeper.z, 0);
        const reach = 190 * p.scale;
        ctx.fillStyle = keeper.alert > 0.2 ? "rgba(248, 113, 113, 0.22)" : "rgba(253, 230, 138, 0.14)";
        ctx.beginPath();
        ctx.moveTo(p.sx, p.sy);
        const left = keeper.facing - 0.55;
        const right = keeper.facing + 0.55;
        ctx.lineTo(p.sx + Math.sin(left) * reach, p.sy - Math.cos(left) * reach * 0.35);
        ctx.lineTo(p.sx + Math.sin(right) * reach, p.sy - Math.cos(right) * reach * 0.35);
        ctx.closePath();
        ctx.fill();
        drawBillboard(ctx, s, keeper.x, keeper.z, (scale) => {
          ctx.fillStyle = "#1e293b";
          roundRect(ctx, -10 * scale, -52 * scale, 20 * scale, 40 * scale, 6 * scale);
          ctx.fill();
          ctx.fillStyle = "#e7c7a1";
          circle(ctx, 0, -58 * scale, 8 * scale);
          ctx.fill();
          ctx.fillStyle = "#fde68a";
          circle(ctx, Math.sin(keeper.facing) * 12 * scale, -36 * scale, 4 * scale);
          ctx.fill();
        });
      },
    });
  }

  items.push({
    z: s.z,
    draw: () => {
      drawBillboard(ctx, s, s.x, s.z, (scale) => {
        if (s.invuln > 0 && Math.floor(s.t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
        const bob = Math.sin(s.step) * 2 * scale;
          ctx.fillStyle = "#7f1d1d";
          roundRect(ctx, -14 * scale, -62 * scale + bob, 28 * scale, 48 * scale, 8 * scale);
          ctx.fill();
          ctx.fillStyle = "#f1d2b0";
          circle(ctx, 0, -72 * scale + bob, 10 * scale);
          ctx.fill();
          ctx.fillStyle = "#1f2937";
          ctx.beginPath();
          ctx.ellipse(0, -78 * scale + bob, 11 * scale, 6 * scale, 0, Math.PI, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fde68a";
          circle(ctx, Math.sin(s.face) * 12 * scale, -42 * scale + bob, 4.2 * scale);
          ctx.fill();
        ctx.globalAlpha = 1;
      });
    },
  });

  items.sort((a, b) => b.z - a.z);
  for (const item of items) item.draw();

  const fog = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 90);
  fog.addColorStop(0, "rgba(18, 28, 40, 0.55)");
  fog.addColorStop(1, "rgba(18, 28, 40, 0)");
  ctx.fillStyle = fog;
  ctx.fillRect(0, HORIZON, W, 90);

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  ctx.fillStyle = "rgba(8, 12, 18, 0.72)";
  roundRect(ctx, 16, 14, 430, 40, 12);
  ctx.fill();
  drawLabel(ctx, DISTRICTS[s.district].name, 32, 34, 15, "#f6d58a", "left");
  drawLabel(ctx, `Lanterns ${litCount(s)}/4`, 168, 34, 14, "#f5f0e6", "left");
  drawLabel(ctx, `Lives ${Math.max(0, s.lives)}`, 300, 34, 14, "#f5f0e6", "left");

  const hint = nearLantern(s);
  if (hint && s.status === "playing") {
    drawLabel(ctx, "Press Space to light the lantern", W / 2, H - 28, 15, "#fde68a");
  } else if (litCount(s) < 4 && s.status === "playing") {
    const next = s.lanterns.find((l) => !l.lit);
    if (next) drawLabel(ctx, `Find the lantern in ${DISTRICTS[next.district].name}`, W / 2, H - 28, 14, "rgba(245,240,230,0.8)", "center", 600);
  }

  if (s.bannerTimer > 0 && s.status === "playing") {
    ctx.fillStyle = "rgba(8, 12, 18, 0.5)";
    roundRect(ctx, W / 2 - 170, 78, 340, 42, 12);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 99, 18, "#fde68a");
  }

  drawMinimap(ctx, s);
}

function drawMinimap(ctx: CanvasRenderingContext2D, s: State) {
  const x = W - 118;
  const y = 16;
  const w = 98;
  const h = 132;
  ctx.fillStyle = "rgba(8, 12, 18, 0.72)";
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  const mapZ = (z: number) => y + h - 8 - ((z - 20) / 2500) * (h - 16);
  const mapX = (wx: number) => x + w / 2 + (wx / 420) * (w / 2 - 8);
  for (const lantern of s.lanterns) {
    ctx.fillStyle = lantern.lit ? "#fde68a" : "#78716c";
    circle(ctx, mapX(lantern.x), mapZ(lantern.z), 3);
    ctx.fill();
  }
  ctx.fillStyle = "#f8fafc";
  circle(ctx, mapX(s.x), mapZ(s.z), 3.5);
  ctx.fill();
}

export const lanternVale: VideoDefinition<State> = {
  slug: "lantern-vale",
  width: W,
  height: H,
  hint: "Walk the estate with WASD, the arrow keys, or by holding the pointer. Press Space beside a lantern to light it and open the next gate. Avoid croquet balls, thorns, and the caretaker's lamp. Light all four lanterns and enter the observatory.",
  startLabel: "Click or press Space to enter the vale",
  touchButtons: [
    { label: "Light", key: "space" },
    { label: "←", key: "left", hold: true },
    { label: "→", key: "right", hold: true },
    { label: "↑", key: "up", hold: true },
    { label: "↓", key: "down", hold: true },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
    s.banner = "The Lawn";
    s.bannerTimer = 1.6;
  },
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "The vale is lit" : s.status === "over" ? "The vale went dark" : "Lantern Vale",
      message: finished
        ? s.status === "won"
          ? "All four lanterns lit"
          : `${DISTRICTS[s.district].name} · ${litCount(s)}/4 lanterns`
        : `${DISTRICTS[s.district].name} · ${litCount(s)}/4 lanterns`,
      stats: [
        { label: "Place", value: DISTRICTS[s.district].name },
        { label: "Lanterns", value: `${litCount(s)}/4` },
        { label: "Lives", value: String(Math.max(0, s.lives)) },
      ],
      summary:
        s.status === "won"
          ? `Lantern Vale • vale lit • ${s.score.toLocaleString()} pts`
          : s.status === "over"
            ? `Lantern Vale • dark in ${DISTRICTS[s.district].name} • ${s.score.toLocaleString()} pts`
            : `Lantern Vale • ${DISTRICTS[s.district].name} • ${litCount(s)}/4`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
