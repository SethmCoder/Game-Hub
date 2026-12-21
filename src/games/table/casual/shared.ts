import {
  clamp,
  drawParticles,
  roundRect,
  updateParticles,
  type Particle,
} from "../../video/runtime";

export const W = 1000;
export const H = 620;

export const GOLD = "#d9ab4e";
export const GOLD_LIGHT = "#f0c975";
export const CREAM = "#f5f0e6";
export const MUTED = "#b7ae9f";
export const FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
export const SERIF = "Georgia, 'Times New Roman', ui-serif, serif";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Button extends Rect {
  id: string;
  label: string;
  sub?: string;
  disabled?: boolean;
  active?: boolean;
  tone?: "gold" | "plain" | "danger" | "good";
}

export function inside(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function hitButton(buttons: Button[], x: number, y: number): string | null {
  for (const b of buttons) {
    if (!b.disabled && inside(x, y, b)) return b.id;
  }
  return null;
}

export function easeOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function drawBackground(ctx: CanvasRenderingContext2D, time: number, accent = GOLD): void {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#17151f");
  bg.addColorStop(0.55, "#11131a");
  bg.addColorStop(1, "#0b0d13");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, H * 0.38, 20, W * 0.5, H * 0.38, 560);
  glow.addColorStop(0, hexWithAlpha(accent, 0.1));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = "rgba(217, 171, 78, 0.045)";
  ctx.lineWidth = 1;
  const shift = (time * 6) % 48;
  for (let x = -48 + shift; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + H * 0.35, H);
    ctx.stroke();
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = "rgba(217, 171, 78, 0.28)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, 8, 8, W - 16, H - 16, 18);
  ctx.stroke();
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  weight: number | string = 700,
  font = FONT
): void {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function drawTitle(ctx: CanvasRenderingContext2D, title: string, subtitle: string, x = 32, y = 36): void {
  text(ctx, title, x, y, 26, GOLD_LIGHT, "left", 600, SERIF);
  if (subtitle) text(ctx, subtitle, x, y + 25, 13, MUTED, "left", 500);
  ctx.fillStyle = "rgba(217, 171, 78, 0.55)";
  ctx.fillRect(x, y + 40, 54, 2);
}

export function panel(ctx: CanvasRenderingContext2D, r: Rect, radius = 14, fill = "rgba(255,255,255,0.045)"): void {
  ctx.fillStyle = fill;
  roundRect(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fill();
  ctx.strokeStyle = "rgba(217, 171, 78, 0.18)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawButton(
  ctx: CanvasRenderingContext2D,
  b: Button,
  px: number,
  py: number,
  time = 0
): void {
  const hover = !b.disabled && inside(px, py, b);
  const tone = b.tone ?? (b.active ? "gold" : "plain");
  ctx.save();
  if (hover) {
    ctx.shadowColor = "rgba(240, 201, 117, 0.35)";
    ctx.shadowBlur = 12;
  }
  let fill: string | CanvasGradient;
  let stroke: string;
  let label: string;
  if (b.disabled) {
    fill = "rgba(255,255,255,0.035)";
    stroke = "rgba(255,255,255,0.08)";
    label = "rgba(255,255,255,0.28)";
  } else if (tone === "gold" || b.active) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, hover ? "#f6d58d" : "#e8c273");
    g.addColorStop(1, hover ? "#d9ab4e" : "#b98a35");
    fill = g;
    stroke = "#f0c975";
    label = "#17120a";
  } else if (tone === "danger") {
    fill = hover ? "rgba(248, 113, 113, 0.28)" : "rgba(248, 113, 113, 0.14)";
    stroke = "rgba(248, 113, 113, 0.55)";
    label = "#fecaca";
  } else if (tone === "good") {
    fill = hover ? "rgba(74, 222, 128, 0.26)" : "rgba(74, 222, 128, 0.13)";
    stroke = "rgba(134, 239, 172, 0.5)";
    label = "#bbf7d0";
  } else {
    fill = hover ? "rgba(240, 201, 117, 0.16)" : "rgba(255,255,255,0.07)";
    stroke = hover ? "rgba(240, 201, 117, 0.7)" : "rgba(217, 171, 78, 0.3)";
    label = CREAM;
  }
  ctx.fillStyle = fill;
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = b.active || hover ? 1.6 : 1;
  ctx.stroke();
  const lift = b.sub ? 8 : 0;
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 - lift, Math.min(15, b.h * 0.4), label, "center", 800);
  if (b.sub) {
    text(
      ctx,
      b.sub,
      b.x + b.w / 2,
      b.y + b.h / 2 + 11,
      11,
      b.disabled ? "rgba(255,255,255,0.22)" : tone === "gold" || b.active ? "rgba(23,18,10,0.72)" : GOLD_LIGHT,
      "center",
      600
    );
  }
  void time;
  ctx.restore();
}

export function drawButtons(ctx: CanvasRenderingContext2D, buttons: Button[], px: number, py: number): void {
  for (const b of buttons) drawButton(ctx, b, px, py);
}

export function wrapText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string[] {
  const words = value.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawToast(
  ctx: CanvasRenderingContext2D,
  message: string,
  timer: number,
  x: number,
  y: number,
  color = GOLD_LIGHT
): void {
  if (!message || timer <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(timer * 2.5, 0, 1);
  ctx.font = `700 15px ${FONT}`;
  const width = Math.min(560, ctx.measureText(message).width + 44);
  ctx.fillStyle = "rgba(12, 13, 19, 0.9)";
  roundRect(ctx, x - width / 2, y - 19, width, 38, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(217, 171, 78, 0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, message, x, y, 15, color, "center", 700);
  ctx.restore();
}

export function drawBanner(
  ctx: CanvasRenderingContext2D,
  title: string,
  detail: string,
  y: number,
  width = 420,
  color = GOLD_LIGHT
): void {
  const x = W / 2 - width / 2;
  ctx.save();
  ctx.fillStyle = "rgba(12, 13, 19, 0.9)";
  roundRect(ctx, x, y, width, 92, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 201, 117, 0.65)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, title, W / 2, y + 34, 26, color, "center", 600, SERIF);
  text(ctx, detail, W / 2, y + 66, 14, CREAM, "center", 600);
  ctx.restore();
}

export function stepParticles(particles: Particle[], dt: number): void {
  updateParticles(particles, dt);
}

export function paintParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  drawParticles(ctx, particles);
}

export function tickNotice(state: { notice: string; noticeTimer: number }, dt: number): void {
  state.noticeTimer = Math.max(0, state.noticeTimer - dt);
}

export function say(state: { notice: string; noticeTimer: number }, message: string, duration = 1.8): void {
  state.notice = message;
  state.noticeTimer = duration;
}
