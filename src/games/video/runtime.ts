export type VideoStatus = "ready" | "playing" | "paused" | "over" | "won";

export interface PointerState {
  x: number;
  y: number;
  down: boolean;
  pressed: boolean;
  released: boolean;
  startX: number;
  startY: number;
  /** True once the pointer has moved over the game screen. */
  moved?: boolean;
  /** True when the current press was used to start the game. */
  startedGame?: boolean;
  /** Pointer path while held, used by slicing games. */
  strokes: { x1: number; y1: number; x2: number; y2: number }[];
}

export interface FrameInput {
  down: (key: string) => boolean;
  pressed: (key: string) => boolean;
  pointer: PointerState;
}

export interface VideoHud {
  score: number;
  stats: { label: string; value: string }[];
  status: VideoStatus;
  title?: string;
  message?: string;
  summary?: string;
}

export interface TouchButton {
  label: string;
  key: string;
  hold?: boolean;
}

export interface VideoDefinition<S> {
  slug: string;
  width: number;
  height: number;
  hint: string;
  startLabel?: string;
  touchButtons: TouchButton[];
  /** Portion of the canvas shown on narrow screens, when controls sit beside the playfield. */
  mobileView?: { width: number; height: number };
  /** Controls shown below the canvas on narrow screens. */
  mobileButtons?: TouchButton[];
  /** Letter games receive P as typed input; Escape or the Pause button pauses them. */
  usesLetterP?: boolean;
  create: () => S;
  begin: (state: S) => void;
  update: (state: S, input: FrameInput, dt: number) => void;
  draw: (ctx: CanvasRenderingContext2D, state: S, time: number) => void;
  hud: (state: S) => VideoHud;
  /** Called when the player chooses Play Again after a finished run. */
  restart?: (state: S) => void;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity?: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function segmentHitsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
  t = clamp(t, 0, 1);
  const px = x1 + dx * t;
  const py = y1 + dy * t;
  return dist(px, py, cx, cy) <= r;
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number
): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

export function burst(
  particles: Particle[],
  x: number,
  y: number,
  color: string,
  count = 12,
  speed = 180
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * rand(0.35, 1);
    const life = rand(0.3, 0.7);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life,
      maxLife: life,
      size: rand(1.5, 4),
      color,
      gravity: 120,
    });
  }
  if (particles.length > 240) particles.splice(0, particles.length - 240);
}

export function updateParticles(particles: Particle[], dt: number): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += (p.gravity ?? 0) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    circle(ctx, p.x, p.y, p.size);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function updatePopups(popups: Popup[], dt: number): void {
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.life -= dt;
    p.y -= 36 * dt;
    if (p.life <= 0) popups.splice(i, 1);
  }
}

export function drawPopups(ctx: CanvasRenderingContext2D, popups: Popup[]): void {
  ctx.save();
  ctx.font = "800 16px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const p of popups) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillText(p.text, p.x + 1, p.y + 1.5);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.restore();
}

export function addPopup(popups: Popup[], x: number, y: number, text: string, color: string): void {
  popups.push({ x, y, text, color, life: 0.8, maxLife: 0.8 });
}

export function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  weight = 800
): void {
  ctx.font = `${weight} ${size}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function verticalGradient(
  ctx: CanvasRenderingContext2D,
  y0: number,
  y1: number,
  stops: [number, string][]
): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}
