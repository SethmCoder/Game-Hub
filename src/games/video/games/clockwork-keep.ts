import {
  addPopup,
  burst,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
  overlaps,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 960;
const H = 600;
const KEEPS = 3;
const GRAVITY = 1800;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Keep {
  name: string;
  platforms: Rect[];
  gear: { x: number; y: number };
  gate: Rect;
  key: { x: number; y: number };
  door: Rect;
  spawn: { x: number; y: number };
  spikes: Rect[];
}

interface State {
  status: VideoStatus;
  keep: number;
  score: number;
  lives: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  facing: number;
  wound: number;
  gateOpen: boolean;
  hasKey: boolean;
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
}

const MAPS: Keep[] = [
  {
    name: "Outer Keep",
    spawn: { x: 70, y: 470 },
    platforms: [
      { x: 0, y: 540, w: 960, h: 60 },
      { x: 180, y: 430, w: 160, h: 18 },
      { x: 400, y: 340, w: 150, h: 18 },
      { x: 620, y: 430, w: 180, h: 18 },
    ],
    gear: { x: 250, y: 392 },
    gate: { x: 560, y: 360, w: 22, h: 180 },
    key: { x: 470, y: 308 },
    door: { x: 860, y: 460, w: 36, h: 80 },
    spikes: [{ x: 340, y: 524, w: 70, h: 16 }],
  },
  {
    name: "Gear Hall",
    spawn: { x: 60, y: 470 },
    platforms: [
      { x: 0, y: 540, w: 420, h: 60 },
      { x: 520, y: 540, w: 440, h: 60 },
      { x: 140, y: 420, w: 140, h: 18 },
      { x: 330, y: 320, w: 130, h: 18 },
      { x: 520, y: 250, w: 150, h: 18 },
      { x: 740, y: 360, w: 150, h: 18 },
    ],
    gear: { x: 200, y: 382 },
    gate: { x: 700, y: 300, w: 22, h: 240 },
    key: { x: 580, y: 214 },
    door: { x: 880, y: 460, w: 36, h: 80 },
    spikes: [{ x: 430, y: 560, w: 80, h: 16 }],
  },
  {
    name: "Clock Tower",
    spawn: { x: 50, y: 470 },
    platforms: [
      { x: 0, y: 540, w: 300, h: 60 },
      { x: 380, y: 540, w: 580, h: 60 },
      { x: 80, y: 430, w: 120, h: 18 },
      { x: 240, y: 330, w: 120, h: 18 },
      { x: 420, y: 240, w: 140, h: 18 },
      { x: 620, y: 330, w: 120, h: 18 },
      { x: 780, y: 420, w: 140, h: 18 },
    ],
    gear: { x: 290, y: 292 },
    gate: { x: 760, y: 250, w: 22, h: 290 },
    key: { x: 470, y: 204 },
    door: { x: 890, y: 460, w: 36, h: 80 },
    spikes: [
      { x: 310, y: 560, w: 60, h: 16 },
      { x: 640, y: 524, w: 50, h: 16 },
    ],
  },
];

function loadKeep(s: State, keep: number): void {
  const map = MAPS[keep - 1];
  s.keep = keep;
  s.x = map.spawn.x;
  s.y = map.spawn.y;
  s.vx = 0;
  s.vy = 0;
  s.onGround = false;
  s.facing = 1;
  s.wound = 0;
  s.gateOpen = false;
  s.hasKey = false;
  s.banner = map.name;
  s.bannerT = 1.2;
}

function create(): State {
  const s: State = {
    status: "ready",
    keep: 1,
    score: 0,
    lives: 3,
    x: 70,
    y: 470,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1,
    wound: 0,
    gateOpen: false,
    hasKey: false,
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
  };
  loadKeep(s, 1);
  return s;
}

function hurt(s: State): void {
  s.lives -= 1;
  addPopup(s.popups, s.x, s.y - 20, "Hit", "#fca5a5");
  if (s.lives <= 0) {
    s.status = "over";
    s.banner = "Keep lost";
    s.bannerT = 99;
    return;
  }
  const map = MAPS[s.keep - 1];
  s.x = map.spawn.x;
  s.y = map.spawn.y;
  s.vx = 0;
  s.vy = 0;
}

function solids(s: State): Rect[] {
  const map = MAPS[s.keep - 1];
  const list = map.platforms.slice();
  if (!s.gateOpen) list.push(map.gate);
  return list;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean }, dt: number): void {
  if (s.status !== "playing") return;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  const map = MAPS[s.keep - 1];

  const left = input.down("left") || input.down("a");
  const right = input.down("right") || input.down("d");
  s.vx = (right ? 240 : 0) - (left ? 240 : 0);
  if (s.vx) s.facing = Math.sign(s.vx);
  if ((input.pressed("up") || input.pressed("w") || input.pressed("space")) && s.onGround) {
    s.vy = -620;
    s.onGround = false;
  }

  s.vy += GRAVITY * dt;
  s.x = clamp(s.x + s.vx * dt, 16, W - 28);
  const prevY = s.y;
  s.y += s.vy * dt;
  s.onGround = false;
  const body = { x: s.x - 12, y: s.y - 28, w: 24, h: 28 };
  for (const plat of solids(s)) {
    if (!overlaps(body.x, body.y, body.w, body.h, plat.x, plat.y, plat.w, plat.h)) continue;
    if (s.vy >= 0 && prevY <= plat.y + 4) {
      s.y = plat.y;
      s.vy = 0;
      s.onGround = true;
    } else if (s.vy < 0) {
      s.y = plat.y + plat.h + 28;
      s.vy = 0;
    } else if (s.x < plat.x) s.x = plat.x - 12;
    else s.x = plat.x + plat.w + 12;
    body.x = s.x - 12;
    body.y = s.y - 28;
  }

  const nearGear = Math.hypot(s.x - map.gear.x, s.y - map.gear.y) < 36;
  if (nearGear && input.down("e")) {
    s.wound = clamp(s.wound + dt * 0.55, 0, 1);
    if (s.wound >= 1 && !s.gateOpen) {
      s.gateOpen = true;
      s.score += 150;
      addPopup(s.popups, map.gate.x, map.gate.y, "Gate open", "#fde68a");
    }
  }

  if (!s.hasKey && Math.hypot(s.x - map.key.x, s.y - 16 - map.key.y) < 24) {
    s.hasKey = true;
    s.score += 200;
    burst(s.particles, map.key.x, map.key.y, "#fde68a", 12, 140);
    addPopup(s.popups, map.key.x, map.key.y - 16, "Key", "#fde68a");
  }

  for (const spike of map.spikes) {
    if (overlaps(s.x - 10, s.y - 24, 20, 24, spike.x, spike.y, spike.w, spike.h)) hurt(s);
  }
  if (s.y > H + 20) hurt(s);

  if (s.hasKey && overlaps(s.x - 12, s.y - 28, 24, 28, map.door.x, map.door.y, map.door.w, map.door.h)) {
    s.score += 300;
    if (s.keep >= KEEPS) {
      s.status = "won";
      s.banner = "Keep restored";
      s.bannerT = 99;
    } else loadKeep(s, s.keep + 1);
  } else if (!s.hasKey && overlaps(s.x - 12, s.y - 28, 24, 28, map.door.x, map.door.y, map.door.w, map.door.h)) {
    addPopup(s.popups, map.door.x, map.door.y - 8, "Locked", "#fca5a5");
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  const map = MAPS[s.keep - 1];
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1e293b"],
    [1, "#0f172a"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#334155";
  for (let i = 0; i < 8; i++) ctx.fillRect(40 + i * 120, 40, 18, 90);

  for (const plat of map.platforms) {
    ctx.fillStyle = "#78716c";
    roundRect(ctx, plat.x, plat.y, plat.w, plat.h, 4);
    ctx.fill();
    ctx.fillStyle = "#a8a29e";
    ctx.fillRect(plat.x, plat.y, plat.w, 4);
  }
  if (!s.gateOpen) {
    ctx.fillStyle = "#b45309";
    ctx.fillRect(map.gate.x, map.gate.y, map.gate.w, map.gate.h);
  }
  for (const spike of map.spikes) {
    ctx.fillStyle = "#e7e5e4";
    for (let x = spike.x; x < spike.x + spike.w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, spike.y + spike.h);
      ctx.lineTo(x + 6, spike.y);
      ctx.lineTo(x + 12, spike.y + spike.h);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(map.gear.x, map.gear.y);
  ctx.rotate(time * (0.4 + s.wound * 2));
  ctx.strokeStyle = "#f0c14b";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillStyle = "#d6a84a";
    ctx.fillRect(12, -4, 10, 8);
  }
  ctx.restore();
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, map.gear.x - 22, map.gear.y + 24, 44, 6, 3);
  ctx.fill();
  ctx.fillStyle = "#f0c14b";
  roundRect(ctx, map.gear.x - 22, map.gear.y + 24, 44 * s.wound, 6, 3);
  ctx.fill();

  if (!s.hasKey) {
    ctx.fillStyle = "#fde68a";
    roundRect(ctx, map.key.x - 8, map.key.y - 6, 16, 10, 3);
    ctx.fill();
  }
  ctx.fillStyle = s.hasKey ? "#166534" : "#7f1d1d";
  roundRect(ctx, map.door.x, map.door.y, map.door.w, map.door.h, 6);
  ctx.fill();

  ctx.fillStyle = "#f8fafc";
  roundRect(ctx, s.x - 12, s.y - 28, 24, 28, 6);
  ctx.fill();
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(s.x + s.facing * 3, s.y - 20, 4, 4);

  drawLabel(ctx, map.name, 28, 28, 22, "#f8fafc", "left");
  drawLabel(ctx, s.gateOpen ? "Gate open" : "Wind the gear with E", W / 2, 28, 14, "#fde68a");
  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(8,12,20,0.78)";
    roundRect(ctx, W / 2 - 140, 52, 280, 32, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 68, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const clockworkKeep: VideoDefinition<State> = {
  slug: "clockwork-keep",
  width: W,
  height: H,
  hint: "Move with arrow keys or A and D. Jump with Up, W, or Space. Stand by the gear and hold E to wind it and open the gate. Take the key, then enter the door.",
  startLabel: "Click or press Space to enter the keep",
  touchButtons: [
    { label: "←", key: "left", hold: true },
    { label: "→", key: "right", hold: true },
    { label: "Jump", key: "up" },
    { label: "Wind", key: "e", hold: true },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Keep restored" : s.status === "over" ? "Keep lost" : "Clockwork Keep",
      message: s.hasKey ? "Reach the door" : s.gateOpen ? "Find the key" : "Wind the gear",
      stats: [
        { label: "Keep", value: `${s.keep}/${KEEPS}` },
        { label: "Key", value: s.hasKey ? "Yes" : "No" },
        { label: "Lives", value: String(s.lives) },
      ],
    };
  },
};
