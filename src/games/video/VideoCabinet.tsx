"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Trophy } from "lucide-react";
import {
  getArcadeHighScore,
  saveArcadeHighScore,
  type ArcadeAction,
  type ArcadeView,
} from "@/lib/game-engine/arcade";
import { playSound } from "@/lib/game-engine/sound";
import type { GameAction, GameBoardProps, GameSlug } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import type { FrameInput, VideoDefinition, VideoHud, VideoStatus } from "./runtime";

interface VideoCabinetProps<S>
  extends GameBoardProps<ArcadeView, ArcadeAction & GameAction> {
  definition: VideoDefinition<S>;
}

function normalizeKey(key: string): string {
  const k = key.toLowerCase();
  if (k === " ") return "space";
  if (k === "arrowup") return "up";
  if (k === "arrowdown") return "down";
  if (k === "arrowleft") return "left";
  if (k === "arrowright") return "right";
  return k;
}

export function VideoCabinet<S>({
  definition,
  view,
  onAction,
  settings,
}: VideoCabinetProps<S>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<S>(definition.create());
  const heldRef = useRef<Set<string>>(new Set());
  const pressedRef = useRef<Set<string>>(new Set());
  /** Keys used to start the game stay ignored until they are released. */
  const startKeysRef = useRef<Set<string>>(new Set());
  const pointerRef = useRef({
    x: definition.width / 2,
    y: definition.height / 2,
    down: false,
    pressed: false,
    released: false,
    startX: 0,
    startY: 0,
    moved: false,
    startedGame: false,
    strokes: [] as { x1: number; y1: number; x2: number; y2: number }[],
    lastX: 0,
    lastY: 0,
  });
  const soundRef = useRef(settings.soundEnabled);
  const actionRef = useRef(onAction);
  const reportedRef = useRef(false);
  const phaseRef = useRef(view.phase);
  const bestRef = useRef(0);
  const pausedByUserRef = useRef(false);
  const statusBeforePauseRef = useRef<VideoStatus>("playing");

  const [hud, setHud] = useState<VideoHud>(() => definition.hud(stateRef.current));
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const hudRef = useRef(hud);

  useEffect(() => {
    soundRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);

  useEffect(() => {
    actionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    const stored = getArcadeHighScore(definition.slug as GameSlug);
    bestRef.current = stored;
    setBest(stored);
  }, [definition.slug]);

  const resetGame = useCallback(() => {
    stateRef.current = definition.create();
    reportedRef.current = false;
    pausedByUserRef.current = false;
    setNewBest(false);
    heldRef.current.clear();
    pressedRef.current.clear();
    startKeysRef.current.clear();
    const next = definition.hud(stateRef.current);
    hudRef.current = next;
    setHud(next);
  }, [definition]);

  useEffect(() => {
    const prev = phaseRef.current;
    phaseRef.current = view.phase;
    if (prev === "finished" && view.phase === "playing") {
      resetGame();
    }
  }, [view.phase, resetGame]);

  const toLogical = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * definition.width,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * definition.height,
      };
    },
    [definition.width, definition.height]
  );

  const startIfReady = useCallback(() => {
    const current = definition.hud(stateRef.current);
    if (current.status === "ready") {
      definition.begin(stateRef.current);
    }
  }, [definition]);

  const togglePause = useCallback(() => {
    const state = stateRef.current as S & { status?: VideoStatus };
    const current = definition.hud(stateRef.current);
    if (current.status === "playing") {
      statusBeforePauseRef.current = "playing";
      pausedByUserRef.current = true;
      if (typeof state.status === "string") state.status = "paused";
    } else if (current.status === "paused" && pausedByUserRef.current) {
      pausedByUserRef.current = false;
      if (typeof state.status === "string") state.status = statusBeforePauseRef.current;
    }
  }, [definition]);

  useEffect(() => {
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      const key = normalizeKey(e.key);
      const handled = [
        "space",
        "up",
        "down",
        "left",
        "right",
        "w",
        "a",
        "s",
        "d",
        "p",
        "enter",
      ].includes(key);
      if (handled) e.preventDefault();

      if (key === "escape") {
        if (!e.repeat) togglePause();
        return;
      }

      if (key === "p" && !definition.usesLetterP) {
        if (!e.repeat) togglePause();
        return;
      }

      const startsGame =
        !e.repeat &&
        (key === "enter" || key === "space") &&
        definition.hud(stateRef.current).status === "ready";
      if (startsGame) {
        startKeysRef.current.add(key);
        startIfReady();
        return;
      }
      if (startKeysRef.current.has(key)) return;

      if (!e.repeat) {
        pressedRef.current.add(key);
      }
      heldRef.current.add(key);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = normalizeKey(e.key);
      heldRef.current.delete(key);
      startKeysRef.current.delete(key);
    };

    const onBlur = () => {
      heldRef.current.clear();
      startKeysRef.current.clear();
      pointerRef.current.down = false;
      const current = definition.hud(stateRef.current);
      if (current.status === "playing") togglePause();
    };

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [definition, startIfReady, togglePause]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(definition.width * dpr);
      canvas.height = Math.round(definition.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let raf = 0;
    let last = performance.now();
    let hudClock = 0;

    const finishIfNeeded = (snapshot: VideoHud) => {
      if (reportedRef.current) return;
      if (snapshot.status !== "over" && snapshot.status !== "won") return;
      reportedRef.current = true;
      const score = Math.max(0, Math.round(snapshot.score));
      const improved = saveArcadeHighScore(definition.slug as GameSlug, score);
      if (improved) {
        bestRef.current = score;
        setBest(score);
        setNewBest(true);
      }
      playSound(snapshot.status === "won" ? "win" : "piece", soundRef.current);
      if (view.phase === "playing") {
        const summary =
          snapshot.summary ??
          `${snapshot.status === "won" ? "Victory" : "Game over"} • ${score.toLocaleString()} pts`;
        const drawn = snapshot.status === "over" && /\b(draw|tie|tied)\b/i.test(summary);
        actionRef.current({
          type: "finish",
          score,
          winnerIndex: snapshot.status === "won" ? 0 : drawn ? null : 1,
          summary,
        });
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
      last = now;
      const state = stateRef.current;
      const p = pointerRef.current;
      const current = definition.hud(state);

      if (current.status !== "paused") {
        const input: FrameInput = {
          down: (key) => heldRef.current.has(key),
          pressed: (key) => pressedRef.current.has(key),
          pointer: p,
        };
        definition.update(state, input, dt);
      }

      ctx.save();
      definition.draw(ctx, state, now / 1000);
      ctx.restore();

      pressedRef.current.clear();
      p.pressed = false;
      p.released = false;
      p.strokes = [];

      const snapshot = definition.hud(state);
      finishIfNeeded(snapshot);

      hudClock += dt;
      if (
        hudClock > 0.08 ||
        snapshot.status !== hudRef.current.status ||
        snapshot.score !== hudRef.current.score
      ) {
        hudClock = 0;
        const prev = hudRef.current;
        const statsChanged =
          prev.stats.length !== snapshot.stats.length ||
          prev.stats.some((s, i) => s.value !== snapshot.stats[i]?.value || s.label !== snapshot.stats[i]?.label);
        if (
          prev.score !== snapshot.score ||
          prev.status !== snapshot.status ||
          prev.message !== snapshot.message ||
          prev.title !== snapshot.title ||
          statsChanged
        ) {
          hudRef.current = snapshot;
          setHud(snapshot);
        }
      }

      raf = window.requestAnimationFrame(loop);
    };

    raf = window.requestAnimationFrame(loop);
    window.addEventListener("resize", resize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [definition, view.phase]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is unavailable for this pointer; input still works without it.
    }
    const pos = toLogical(e.clientX, e.clientY);
    const p = pointerRef.current;
    p.x = pos.x;
    p.y = pos.y;
    p.lastX = pos.x;
    p.lastY = pos.y;
    p.startX = pos.x;
    p.startY = pos.y;
    p.down = true;
    p.pressed = true;
    p.moved = true;
    p.startedGame = definition.hud(stateRef.current).status === "ready";
    if (p.startedGame) {
      startIfReady();
      p.pressed = false;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = toLogical(e.clientX, e.clientY);
    const p = pointerRef.current;
    p.moved = true;
    if (p.down && (pos.x !== p.lastX || pos.y !== p.lastY)) {
      p.strokes.push({ x1: p.lastX, y1: p.lastY, x2: pos.x, y2: pos.y });
    }
    p.x = pos.x;
    p.y = pos.y;
    p.lastX = pos.x;
    p.lastY = pos.y;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = toLogical(e.clientX, e.clientY);
    const p = pointerRef.current;
    p.x = pos.x;
    p.y = pos.y;
    if (p.down && !p.startedGame) p.released = true;
    p.down = false;
    p.startedGame = false;
  };

  const pressTouch = (key: string, active: boolean) => {
    if (active) {
      if (definition.hud(stateRef.current).status === "ready") {
        startKeysRef.current.add(key);
        startIfReady();
        return;
      }
      if (startKeysRef.current.has(key)) return;
      if (!heldRef.current.has(key)) pressedRef.current.add(key);
      heldRef.current.add(key);
    } else {
      heldRef.current.delete(key);
      startKeysRef.current.delete(key);
    }
  };

  const ended = hud.status === "over" || hud.status === "won";
  const aspect = `${definition.width} / ${definition.height}`;

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-2 px-2 sm:px-4 py-2 overflow-y-auto">
      <div
        className="w-full flex flex-wrap items-center justify-center gap-2"
        style={{ maxWidth: `min(100%, ${Math.round(definition.width * 1.05)}px)` }}
      >
        <HudChip label="Score" value={Math.round(hud.score).toLocaleString()} accent />
        <HudChip label="Best" value={best.toLocaleString()} />
        {hud.stats.map((stat) => (
          <HudChip key={stat.label} label={stat.label} value={stat.value} />
        ))}
        <button
          type="button"
          onClick={togglePause}
          disabled={hud.status !== "playing" && hud.status !== "paused"}
          className="h-9 px-3 rounded-xl bg-white/8 border border-white/12 text-white/85 hover:bg-white/14 disabled:opacity-35 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          title="Pause (P)"
        >
          {hud.status === "paused" ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          {hud.status === "paused" ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          onClick={resetGame}
          className="h-9 px-3 rounded-xl bg-white/8 border border-white/12 text-white/85 hover:bg-white/14 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          title="Restart"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restart
        </button>
      </div>

      <div
        className={cn(
          "relative w-full rounded-2xl overflow-hidden border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.55)] bg-black",
          "[aspect-ratio:var(--cabinet-aspect)]",
          definition.mobileView && "max-sm:[aspect-ratio:var(--mobile-aspect)] max-sm:[max-width:min(100%,var(--mobile-max))]"
        )}
        style={{
          ...({ "--cabinet-aspect": aspect } as React.CSSProperties),
          maxWidth: `min(100%, ${definition.width}px, calc((100vh - 190px) * ${definition.width / definition.height}))`,
          ...(definition.mobileView
            ? ({
                "--mobile-aspect": `${definition.mobileView.width} / ${definition.mobileView.height}`,
                "--mobile-max": `${definition.mobileView.width}px`,
              } as React.CSSProperties)
            : {}),
        }}
      >
        <canvas
          ref={canvasRef}
          className={cn(
            "absolute inset-0 w-full h-full touch-none cursor-pointer",
            definition.mobileView && "max-sm:right-auto max-sm:w-[var(--mobile-canvas-width)] max-sm:max-w-none"
          )}
          style={
            definition.mobileView
              ? ({
                  "--mobile-canvas-width": `${(definition.width / definition.mobileView.width) * 100}%`,
                } as React.CSSProperties)
              : undefined
          }
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Game screen"
        />

        {hud.status === "ready" && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="mx-4 max-w-sm rounded-2xl bg-black/60 border border-white/15 backdrop-blur-md px-6 py-5 text-center shadow-2xl">
              <div className="font-display text-2xl font-semibold text-[#f5f0e6]">
                {hud.title ?? "Ready"}
              </div>
              <p className="mt-2 text-sm text-[#d6d0c4] leading-relaxed">{definition.hint}</p>
              <div className="mt-4 inline-flex items-center rounded-xl bg-[#d9ab4e] text-[#14110b] px-4 py-2 text-sm font-bold">
                {definition.startLabel ?? "Click, tap, or press Space to start"}
              </div>
            </div>
          </div>
        )}

        {hud.status === "paused" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-sm">
            <div className="rounded-2xl bg-[#11131a]/90 border border-white/15 px-7 py-5 text-center">
              <div className="font-display text-2xl font-semibold text-white">Paused</div>
              <button
                type="button"
                onClick={togglePause}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#d9ab4e] text-[#14110b] px-4 py-2 text-sm font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" /> Resume
              </button>
            </div>
          </div>
        )}

        {ended && (
          <div className="absolute inset-x-0 bottom-0 flex justify-center p-3 pointer-events-none">
            <div className="pointer-events-auto rounded-2xl bg-[#11131a]/92 border border-[#d9ab4e]/40 px-5 py-3 flex flex-wrap items-center justify-center gap-3 shadow-2xl">
              <div className="text-left">
                <div className="text-sm font-bold text-[#f5f0e6]">
                  {hud.status === "won" ? "You won!" : hud.title ?? "Game over"}
                </div>
                <div className="text-xs text-[#c8c1b4]">
                  {Math.round(hud.score).toLocaleString()} pts
                  {hud.message ? ` • ${hud.message}` : ""}
                </div>
              </div>
              {newBest && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  <Trophy className="w-3 h-3" /> New best
                </span>
              )}
              <button
                type="button"
                onClick={resetGame}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#d9ab4e] text-[#14110b] px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Play again
              </button>
            </div>
          </div>
        )}
      </div>

      {definition.mobileButtons && definition.mobileButtons.length > 0 && (
        <div className="sm:hidden flex flex-wrap items-center justify-center gap-1.5 w-full">
          {definition.mobileButtons.map((button) => (
            <button
              key={`mobile-${button.key}-${button.label}`}
              type="button"
              className="min-w-[64px] h-10 px-2.5 rounded-xl border text-xs font-bold select-none touch-none cursor-pointer active:scale-95 transition-transform bg-white/10 border-white/15 text-white"
              onPointerDown={(e) => {
                e.preventDefault();
                pressTouch(button.key, true);
                window.setTimeout(() => pressTouch(button.key, false), 80);
              }}
            >
              {button.label}
            </button>
          ))}
        </div>
      )}

      {definition.touchButtons.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 w-full">
          {definition.touchButtons.map((button) => (
            <button
              key={button.key + button.label}
              type="button"
              className={cn(
                "min-w-[72px] h-11 px-4 rounded-xl border text-sm font-bold select-none touch-none cursor-pointer active:scale-95 transition-transform",
                "bg-white/10 border-white/15 text-white hover:bg-white/16"
              )}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                pressTouch(button.key, true);
                if (!button.hold) {
                  window.setTimeout(() => pressTouch(button.key, false), 80);
                }
              }}
              onPointerUp={() => {
                if (button.hold) pressTouch(button.key, false);
              }}
              onPointerCancel={() => pressTouch(button.key, false)}
              onPointerLeave={() => {
                if (button.hold) pressTouch(button.key, false);
              }}
            >
              {button.label}
            </button>
          ))}
        </div>
      )}

      <p className="text-[11px] text-center text-[#9d968a]">{definition.hint} • {definition.usesLetterP ? "Esc pauses" : "P pauses"}</p>
    </div>
  );
}

function HudChip({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="h-9 min-w-[72px] px-3 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-center">
      <span className="text-[9px] uppercase tracking-wider text-white/50 leading-none">{label}</span>
      <span
        className={cn(
          "text-sm font-bold font-mono tabular-nums leading-tight",
          accent ? "text-[#f0c975]" : "text-white"
        )}
      >
        {value}
      </span>
    </div>
  );
}
