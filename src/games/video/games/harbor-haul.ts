import {
  addPopup,
  burst,
  circle,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
  rand,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 940;
const H = 620;
const WATERS = 3;

interface Fish {
  x: number;
  y: number;
  vx: number;
  size: number;
  value: number;
  hooked: boolean;
}

interface Spec {
  name: string;
  quota: number;
  casts: number;
  speed: number;
}

interface State {
  status: VideoStatus;
  water: number;
  score: number;
  caught: number;
  quota: number;
  casts: number;
  phase: "aim" | "cast" | "wait" | "bite" | "reel";
  power: number;
  charging: boolean;
  bobX: number;
  bobY: number;
  line: number;
  tension: number;
  reel: number;
  fish: Fish[];
  hooked: Fish | null;
  biteT: number;
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
  t: number;
}

const SPECS: Spec[] = [
  { name: "Inner Harbor", quota: 4, casts: 8, speed: 42 },
  { name: "Kelp Channel", quota: 5, casts: 8, speed: 58 },
  { name: "Open Water", quota: 6, casts: 9, speed: 74 },
];

function spawnFish(s: State): void {
  const spec = SPECS[s.water - 1];
  s.fish = Array.from({ length: 5 }, () => ({
    x: rand(180, W - 40),
    y: rand(300, 540),
    vx: (Math.random() < 0.5 ? -1 : 1) * rand(spec.speed * 0.6, spec.speed),
    size: rand(10, 18),
    value: 80 + Math.round(rand(0, 40)),
    hooked: false,
  }));
}

function loadWater(s: State, water: number): void {
  const spec = SPECS[water - 1];
  s.water = water;
  s.caught = 0;
  s.quota = spec.quota;
  s.casts = spec.casts;
  s.phase = "aim";
  s.power = 0.4;
  s.charging = false;
  s.bobX = 150;
  s.bobY = 250;
  s.line = 0;
  s.tension = 0.4;
  s.reel = 0;
  s.hooked = null;
  s.biteT = 0;
  spawnFish(s);
  s.banner = spec.name;
  s.bannerT = 1.3;
}

function create(): State {
  const s: State = {
    status: "ready",
    water: 1,
    score: 0,
    caught: 0,
    quota: 0,
    casts: 0,
    phase: "aim",
    power: 0.4,
    charging: false,
    bobX: 150,
    bobY: 250,
    line: 0,
    tension: 0.4,
    reel: 0,
    fish: [],
    hooked: null,
    biteT: 0,
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
    t: 0,
  };
  loadWater(s, 1);
  return s;
}

function miss(s: State, text: string): void {
  addPopup(s.popups, s.bobX, s.bobY - 20, text, "#fca5a5");
  s.hooked = null;
  s.phase = "aim";
  s.bobX = 150;
  s.bobY = 250;
  if (s.caught >= s.quota) advance(s);
  else if (s.casts <= 0) {
    s.status = "over";
    s.banner = "Quota missed";
    s.bannerT = 99;
  }
}

function advance(s: State): void {
  s.score += s.casts * 20;
  if (s.water >= WATERS) {
    s.status = "won";
    s.banner = "Hold full";
    s.bannerT = 99;
    return;
  }
  loadWater(s, s.water + 1);
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean; pointer: { x: number; down: boolean; released: boolean } }, dt: number): void {
  if (s.status !== "playing") return;
  s.t += dt;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  for (const fish of s.fish) {
    if (fish.hooked) continue;
    fish.x += fish.vx * dt;
    fish.y += Math.sin(s.t * 2 + fish.size) * 8 * dt;
    if (fish.x < 160 || fish.x > W - 30) fish.vx *= -1;
  }

  if (s.phase === "aim") {
    if (input.down("space") || input.pointer.down) {
      s.charging = true;
      s.power = 0.25 + (Math.sin(s.t * 2.8) * 0.5 + 0.5) * 0.75;
    }
    if (s.charging && !input.down("space") && !input.pointer.down) {
      s.phase = "cast";
      s.casts -= 1;
      s.charging = false;
      s.line = 180 + s.power * 520;
    }
  } else if (s.phase === "cast") {
    s.bobX += 420 * dt;
    s.bobY = 250 + Math.sin((s.bobX - 150) / s.line * Math.PI) * -70 + (s.bobX - 150) * 0.28;
    if (s.bobX >= 150 + s.line || s.bobY > 280) {
      s.phase = "wait";
      s.bobY = Math.max(300, s.bobY);
      s.biteT = rand(0.7, 1.8);
    }
  } else if (s.phase === "wait") {
    s.bobY = 312 + Math.sin(s.t * 3) * 4;
    s.biteT -= dt;
    const near = s.fish.find((fish) => !fish.hooked && Math.abs(fish.x - s.bobX) < 28 && Math.abs(fish.y - s.bobY) < 50);
    if (s.biteT <= 0 && near) {
      s.phase = "bite";
      s.hooked = near;
      s.biteT = 0.85;
    } else if (s.biteT <= -1.2) {
      miss(s, "No bite");
    }
  } else if (s.phase === "bite") {
    s.bobY = 328 + Math.sin(s.t * 18) * 6;
    s.biteT -= dt;
    if (input.pressed("space") || input.pointer.released) {
      if (s.hooked) {
        s.hooked.hooked = true;
        s.phase = "reel";
        s.reel = 0;
        s.tension = 0.45;
      }
    } else if (s.biteT <= 0) {
      miss(s, "Missed the bite");
    }
  } else if (s.phase === "reel" && s.hooked) {
    const fish = s.hooked;
    fish.x += Math.sin(s.t * 5) * 40 * dt;
    s.bobX += (fish.x - s.bobX) * dt * 2;
    const pulling = input.down("space") || input.pointer.down;
    if (pulling) {
      s.reel += dt * 0.42;
      s.tension += dt * (0.55 + SPECS[s.water - 1].speed / 180);
    } else {
      s.tension -= dt * 0.5;
      s.reel -= dt * 0.08;
    }
    s.tension = clamp(s.tension, 0, 1.15);
    s.reel = clamp(s.reel, 0, 1);
    s.bobY = 320 + (1 - s.reel) * 80;
    if (s.tension > 1) {
      fish.hooked = false;
      miss(s, "Line snapped");
      return;
    }
    if (s.tension < 0.08 && s.reel < 0.9) {
      fish.hooked = false;
      miss(s, "Fish slipped");
      return;
    }
    if (s.reel >= 1) {
      s.caught += 1;
      s.score += fish.value;
      burst(s.particles, 170, 250, "#7dd3fc", 14, 150);
      addPopup(s.popups, 180, 220, `+${fish.value}`, "#fde68a");
      s.fish = s.fish.filter((item) => item !== fish);
      s.hooked = null;
      s.phase = "aim";
      s.bobX = 150;
      s.bobY = 250;
      if (s.caught >= s.quota) advance(s);
      else if (s.casts <= 0) {
        s.status = "over";
        s.banner = "Quota missed";
        s.bannerT = 99;
      } else if (s.fish.length < 3) spawnFish(s);
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#7dd3fc"],
    [0.32, "#38bdf8"],
    [0.34, "#0e7490"],
    [1, "#083344"],
  ]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fde68a";
  circle(ctx, 820, 70, 28);
  ctx.fill();

  ctx.fillStyle = "#7c4a22";
  ctx.beginPath();
  ctx.moveTo(40, 250);
  ctx.lineTo(210, 230);
  ctx.lineTo(230, 286);
  ctx.lineTo(30, 300);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(118, 188, 8, 52);

  for (const fish of s.fish) {
    ctx.fillStyle = fish.hooked ? "#fde68a" : "#bae6fd";
    ctx.beginPath();
    ctx.ellipse(fish.x, fish.y, fish.size + 6, fish.size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fish.x - fish.size - 4, fish.y);
    ctx.lineTo(fish.x - fish.size - 14, fish.y - 6);
    ctx.lineTo(fish.x - fish.size - 14, fish.y + 6);
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(248,250,252,0.85)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(122, 190);
  ctx.lineTo(s.bobX, s.bobY);
  ctx.stroke();
  ctx.fillStyle = s.phase === "bite" ? "#ef4444" : "#f8fafc";
  circle(ctx, s.bobX, s.bobY, 7);
  ctx.fill();
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(s.bobX - 7, s.bobY - 7, 14, 6);

  if (s.phase === "aim" || s.phase === "reel") {
    ctx.fillStyle = "rgba(8, 28, 36, 0.55)";
    roundRect(ctx, 28, 540, 220, 16, 8);
    ctx.fill();
    ctx.fillStyle = s.phase === "reel" ? (s.tension > 0.82 ? "#f87171" : "#4ade80") : "#f0c975";
    const fill = s.phase === "reel" ? s.tension : s.power;
    roundRect(ctx, 28, 540, 220 * clamp(fill, 0, 1), 16, 8);
    ctx.fill();
    drawLabel(ctx, s.phase === "reel" ? "Tension" : "Cast power", 138, 572, 13, "#ecfeff");
  }

  drawLabel(ctx, SPECS[s.water - 1].name, 28, 32, 22, "#083344", "left");
  drawLabel(ctx, `${s.caught}/${s.quota}`, W - 28, 32, 20, "#083344", "right");

  if (s.phase === "bite") drawLabel(ctx, "Bite! Press Space", W / 2, 80, 20, "#7f1d1d");
  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(8, 28, 36, 0.75)";
    roundRect(ctx, W / 2 - 140, 100, 280, 36, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 118, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const harborHaul: VideoDefinition<State> = {
  slug: "harbor-haul",
  width: W,
  height: H,
  hint: "Hold Space or the pointer to set cast power, then release. When the bobber dips, press Space to hook. Hold to reel and keep tension in the green band. Fill each water's quota before the casts run out.",
  startLabel: "Click or press Space to take the rod",
  touchButtons: [{ label: "Cast / Reel", key: "space", hold: true }],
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
      title: s.status === "won" ? "Hold full" : s.status === "over" ? "Quota missed" : "Harbor Haul",
      message: s.bannerT > 0 ? s.banner : `${SPECS[s.water - 1].name} · ${s.caught}/${s.quota}`,
      stats: [
        { label: "Water", value: `${s.water}/${WATERS}` },
        { label: "Fish", value: `${s.caught}/${s.quota}` },
        { label: "Casts", value: String(s.casts) },
      ],
    };
  },
};
