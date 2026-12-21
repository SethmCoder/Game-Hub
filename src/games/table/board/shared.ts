import { roundRect, type VideoStatus } from "../../video/runtime";

export const FONT = "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif";

export const THEME = {
  bgTop: "#1c1712",
  bgBottom: "#0b0a09",
  gold: "#d9ab4e",
  goldSoft: "#f0c975",
  ivory: "#f5f0e6",
  muted: "#b7ad9d",
  dim: "#7d7468",
  panel: "rgba(20, 16, 12, 0.82)",
  player: "#f3ead8",
  computer: "#2a2622",
  accentBlue: "#6ea8d8",
  danger: "#d96b5f",
  good: "#79b884",
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ButtonSpec extends Rect {
  label: string;
  id: string;
  active?: boolean;
  disabled?: boolean;
}

export function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function clicked(released: boolean, x: number, y: number, r: Rect): boolean {
  return released && inside(r, x, y);
}

export function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, THEME.bgTop);
  g.addColorStop(0.55, "#120f0c");
  g.addColorStop(1, THEME.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.42, Math.max(w, h) * 0.7);
  glow.addColorStop(0, "rgba(217, 171, 78, 0.08)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255,255,255,0.018)";
  for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1);
}

export function drawWoodPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 18,
  tone: "walnut" | "maple" | "ebony" = "walnut"
): void {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, x, y, w, h, radius);
  const frame = ctx.createLinearGradient(x, y, x + w, y + h);
  if (tone === "maple") {
    frame.addColorStop(0, "#c99a62");
    frame.addColorStop(0.5, "#a8743f");
    frame.addColorStop(1, "#7a4f28");
  } else if (tone === "ebony") {
    frame.addColorStop(0, "#4a3a2c");
    frame.addColorStop(0.5, "#2c221a");
    frame.addColorStop(1, "#17110d");
  } else {
    frame.addColorStop(0, "#7b4b2c");
    frame.addColorStop(0.45, "#5a341e");
    frame.addColorStop(1, "#352014");
  }
  ctx.fillStyle = frame;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.strokeStyle = "rgba(0,0,0,0.08)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < h; i += 7) {
    ctx.beginPath();
    const wave = Math.sin(i * 0.08) * 5;
    ctx.moveTo(x, y + i);
    ctx.bezierCurveTo(x + w * 0.3, y + i + wave, x + w * 0.65, y + i - wave, x + w, y + i + wave * 0.4);
    ctx.stroke();
  }
  const sheen = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.4, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, Math.max(2, radius - 1));
  ctx.strokeStyle = "rgba(240, 201, 117, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, Math.max(2, radius - 6));
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawInset(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string
): void {
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const shade = ctx.createLinearGradient(0, y, 0, y + h);
  shade.addColorStop(0, "rgba(0,0,0,0.22)");
  shade.addColorStop(0.12, "rgba(0,0,0,0)");
  shade.addColorStop(0.9, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(255,255,255,0.04)");
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  roundRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  weight: number | string = 700
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function drawHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  title: string,
  subtitle: string,
  turn: "player" | "computer" | "neutral" | "over",
  turnLabel: string
): void {
  text(ctx, title, 28, 34, 24, THEME.ivory, "left", 800);
  text(ctx, subtitle, 28, 62, 14, THEME.muted, "left", 500);

  const pillW = Math.max(150, turnLabel.length * 9 + 54);
  const px = w - 28 - pillW;
  const py = 22;
  roundRect(ctx, px, py, pillW, 42, 21);
  ctx.fillStyle = "rgba(12, 10, 8, 0.78)";
  ctx.fill();
  ctx.strokeStyle =
    turn === "player" ? "rgba(240, 201, 117, 0.7)" : turn === "computer" ? "rgba(110, 168, 216, 0.65)" : "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(px + 22, py + 21, 7, 0, Math.PI * 2);
  ctx.fillStyle = turn === "player" ? THEME.goldSoft : turn === "computer" ? THEME.accentBlue : turn === "over" ? THEME.danger : THEME.dim;
  ctx.fill();
  text(ctx, turnLabel, px + 38, py + 21, 15, THEME.ivory, "left", 700);
}

export function drawButton(
  ctx: CanvasRenderingContext2D,
  b: ButtonSpec,
  hover: boolean
): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 12);
  if (b.disabled) {
    ctx.fillStyle = "rgba(255,255,255,0.04)";
  } else if (b.active) {
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    g.addColorStop(0, "#edc36f");
    g.addColorStop(1, "#b9872f");
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    g.addColorStop(0, hover ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.10)");
    g.addColorStop(1, hover ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)");
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = b.active ? "rgba(255, 236, 190, 0.8)" : "rgba(240, 201, 117, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  text(
    ctx,
    b.label,
    b.x + b.w / 2,
    b.y + b.h / 2 + 1,
    Math.min(16, b.h * 0.4),
    b.disabled ? "rgba(245,240,230,0.3)" : b.active ? "#1a1308" : THEME.ivory,
    "center",
    750
  );
  ctx.restore();
}

export function drawStone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  light: boolean,
  tint?: string
): void {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = r * 0.45;
  ctx.shadowOffsetY = r * 0.22;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
  if (tint) {
    g.addColorStop(0, lighten(tint, 0.35));
    g.addColorStop(0.55, tint);
    g.addColorStop(1, darken(tint, 0.35));
  } else if (light) {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.5, "#eee6d6");
    g.addColorStop(1, "#b9ad97");
  } else {
    g.addColorStop(0, "#5d5650");
    g.addColorStop(0.5, "#272320");
    g.addColorStop(1, "#0c0b0a");
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = light || tint ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(x - r * 0.3, y - r * 0.38, r * 0.3, r * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = light ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.16)";
  ctx.fill();
}

export function drawRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  width = 3
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function drawFooter(ctx: CanvasRenderingContext2D, w: number, h: number, message: string): void {
  text(ctx, message, w / 2, h - 24, 15, THEME.muted, "center", 600);
}

export function drawEndBanner(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  message: string,
  won: boolean
): void {
  const bw = Math.min(w - 80, 460);
  const bx = (w - bw) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  roundRect(ctx, bx, y, bw, 48, 14);
  ctx.fillStyle = "rgba(17, 14, 11, 0.92)";
  ctx.fill();
  ctx.restore();
  roundRect(ctx, bx, y, bw, 48, 14);
  ctx.strokeStyle = won ? "rgba(240, 201, 117, 0.75)" : "rgba(255,255,255,0.2)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, message, w / 2, y + 24, 18, won ? THEME.goldSoft : THEME.ivory, "center", 800);
}

export function statusTitle(status: VideoStatus, playingTitle: string, result: string): string {
  if (status === "won") return "You won!";
  if (status === "over") return result;
  return playingTitle;
}

export function shuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lighten(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.round(v + (255 - v) * amount);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

export function darken(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.round(v * (1 - amount));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
