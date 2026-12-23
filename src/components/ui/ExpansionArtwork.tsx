import React from "react";
import type { GameSlug } from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";

function CardFace({ rank, suit, red, className, style }: { rank: string; suit: string; red?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={cn(
        "absolute w-9 h-12 rounded-md bg-[#fbf7ee] border border-[#d8cfbf] shadow-lg flex flex-col items-center justify-center leading-none",
        red ? "text-rose-600" : "text-slate-900",
        className
      )}
      style={style}
    >
      <span className="absolute left-1 top-0.5 text-[9px] font-bold">{rank}</span>
      <span className="text-lg">{suit}</span>
    </div>
  );
}

function CardBack({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={cn("absolute w-9 h-12 rounded-md bg-[#1e3a5f] border border-sky-200/40 shadow-lg", className)}
      style={{
        backgroundImage: "repeating-linear-gradient(45deg, rgba(147,197,253,0.25) 0 2px, transparent 2px 6px)",
        ...style,
      }}
    />
  );
}

function Die({ value, className, style }: { value: number; className?: string; style?: React.CSSProperties }) {
  const pips: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  return (
    <div className={cn("absolute w-9 h-9 rounded-lg bg-[#f8f4ea] shadow-lg grid grid-cols-3 grid-rows-3 p-1.5", className)} style={style}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={cn("m-auto w-1.5 h-1.5 rounded-full", pips[value]?.includes(i) ? "bg-slate-900" : "bg-transparent")} />
      ))}
    </div>
  );
}

function Chip({ color, className, style, label }: { color: string; className?: string; style?: React.CSSProperties; label?: string }) {
  return (
    <div
      className={cn("absolute w-9 h-9 rounded-full border-4 border-dashed border-white/80 shadow-lg flex items-center justify-center text-[9px] font-black text-white", className)}
      style={{ background: color, ...style }}
    >
      {label}
    </div>
  );
}

export function ExpansionArtwork({ slug, compact }: { slug: GameSlug; compact: boolean }) {
  const wrap = cn("relative flex items-center justify-center w-32 h-20", compact ? "scale-75" : "scale-100");

  switch (slug) {
    case "skyline-defense":
      return (
        <div className={wrap}>
          <div className="absolute bottom-1 inset-x-2 h-8 flex items-end justify-around">
            {[18, 28, 14, 24, 20].map((h, i) => (
              <div key={i} className="w-4 bg-slate-700 border-t-2 border-sky-300/60" style={{ height: h }} />
            ))}
          </div>
          <div className="absolute left-6 top-2 w-0.5 h-10 bg-rose-400 rotate-[28deg] shadow-[0_0_6px_#fb7185]" />
          <div className="absolute right-8 top-1 w-0.5 h-9 bg-rose-400 -rotate-[20deg]" />
          <div className="absolute left-1/2 top-6 w-8 h-8 rounded-full border-2 border-amber-200 bg-amber-300/30 shadow-[0_0_14px_#fde68a]" />
        </div>
      );
    case "artillery-duel":
      return (
        <div className={wrap}>
          <div className="absolute bottom-1 left-0 w-full h-8 bg-emerald-800" style={{ clipPath: "polygon(0 60%, 20% 20%, 45% 70%, 70% 15%, 100% 55%, 100% 100%, 0 100%)" }} />
          <div className="absolute left-4 bottom-5 w-7 h-4 rounded bg-green-600">
            <div className="absolute -top-1 left-4 w-6 h-1.5 bg-green-800 -rotate-[35deg] origin-left" />
          </div>
          <div className="absolute right-4 bottom-5 w-7 h-4 rounded bg-red-600">
            <div className="absolute -top-1 right-4 w-6 h-1.5 bg-red-800 rotate-[35deg] origin-right" />
          </div>
          <div className="absolute left-1/2 top-3 border-t-2 border-dashed border-amber-200 w-14 h-8 rounded-t-full" />
        </div>
      );
    case "relic-depths":
      return (
        <div className={wrap}>
          <div className="absolute inset-1 grid grid-cols-6 grid-rows-4 gap-px opacity-80">
            {Array.from({ length: 24 }, (_, i) => (
              <div key={i} className={cn("rounded-[2px]", [0, 1, 5, 6, 11, 12, 17, 18, 22, 23].includes(i) ? "bg-stone-700" : "bg-stone-500/70")} />
            ))}
          </div>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rotate-45 bg-purple-300 shadow-[0_0_12px_#c084fc] border border-white/70" />
          <div className="absolute right-5 bottom-3 text-amber-300 text-lg">⚿</div>
        </div>
      );
    case "beat-pulse":
      return (
        <div className={cn(wrap, "gap-1.5")}>
          {["#f472b6", "#a78bfa", "#38bdf8", "#4ade80"].map((c, i) => (
            <div key={c} className="relative w-5 h-20 rounded bg-white/5 border border-white/10">
              <div className="absolute inset-x-0.5 h-2.5 rounded-sm" style={{ background: c, top: 8 + ((i * 17) % 36), boxShadow: `0 0 8px ${c}` }} />
              <div className="absolute inset-x-0 bottom-2 h-1.5 rounded bg-white/70" />
            </div>
          ))}
        </div>
      );
    case "echo-keys":
      return (
        <div className={cn(wrap, "gap-1")}>
          {["←", "↑", "↓", "→"].map((a, i) => (
            <div key={a} className={cn("w-7 h-7 rounded-lg flex items-center justify-center text-lg font-black border", i === 1 ? "bg-teal-300 text-slate-900 border-white shadow-[0_0_10px_#5eead4]" : "bg-teal-900/70 text-teal-200 border-teal-300/40")}>
              {a}
            </div>
          ))}
        </div>
      );
    case "deep-current":
      return (
        <div className={cn(wrap, "overflow-hidden rounded-lg bg-gradient-to-b from-cyan-700 to-blue-950")}>
          <div className="absolute top-0 inset-x-0 h-4 bg-slate-800" style={{ clipPath: "polygon(0 0, 100% 0, 100% 40%, 80% 100%, 60% 30%, 35% 90%, 15% 40%, 0 80%)" }} />
          <div className="absolute bottom-0 inset-x-0 h-4 bg-slate-800" style={{ clipPath: "polygon(0 100%, 100% 100%, 100% 30%, 75% 0, 50% 70%, 25% 10%, 0 60%)" }} />
          <div className="absolute left-8 top-1/2 -translate-y-1/2 w-12 h-5 rounded-full bg-yellow-400 border border-yellow-700">
            <div className="absolute right-2 top-1 w-2 h-2 rounded-full bg-sky-200" />
            <div className="absolute -left-2 top-0.5 w-3 h-4 bg-yellow-600" style={{ clipPath: "polygon(100% 0, 0 0, 40% 50%, 0 100%, 100% 100%)" }} />
          </div>
          <div className="absolute right-6 top-7 w-2 h-2 rounded-full bg-amber-200 shadow-[0_0_6px_#fde68a]" />
        </div>
      );
    case "meteor-storm":
      return (
        <div className={cn(wrap, "overflow-hidden rounded-lg bg-[#050816]")}>
          {[[14, 10, 16], [70, 4, 22], [96, 30, 12]].map(([x, y, s]) => (
            <div key={x} className="absolute rounded-full bg-gradient-to-br from-orange-300 via-stone-500 to-stone-800 shadow-[0_0_10px_#fb923c]" style={{ left: x, top: y, width: s, height: s }} />
          ))}
          <div className="absolute left-1/2 bottom-2 -translate-x-1/2 w-0 h-0 border-x-[10px] border-x-transparent border-b-[20px] border-b-sky-300" />
          <div className="absolute left-1/2 bottom-7 -translate-x-1/2 w-0.5 h-5 bg-cyan-200" />
        </div>
      );
    case "target-gallery":
      return (
        <div className={wrap}>
          <div className="absolute left-3 top-5 w-10 h-10 rounded-full bg-white border-[5px] border-red-500 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full bg-red-500" />
          </div>
          <div className="absolute right-5 top-3 w-8 h-10 rounded-full bg-yellow-300 border-2 border-amber-600" />
          <div className="absolute right-14 bottom-2 w-6 h-9 rounded-t-full bg-emerald-500 border-2 border-emerald-800" />
          <div className="absolute left-1/2 top-1/2 w-8 h-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white">
            <div className="absolute left-1/2 -top-1.5 -bottom-1.5 w-px bg-white" />
            <div className="absolute top-1/2 -left-1.5 -right-1.5 h-px bg-white" />
          </div>
        </div>
      );

    case "cribbage":
      return (
        <div className={wrap}>
          <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-10 rounded-full bg-gradient-to-b from-[#b9824b] to-[#7a4b22] border border-[#e2b27c]/50 shadow-lg">
            <div className="absolute inset-x-5 top-2 flex justify-between">{Array.from({ length: 10 }, (_, i) => <span key={i} className="w-1 h-1 rounded-full bg-[#3b2410]" />)}</div>
            <div className="absolute inset-x-5 bottom-2 flex justify-between">{Array.from({ length: 10 }, (_, i) => <span key={i} className="w-1 h-1 rounded-full bg-[#3b2410]" />)}</div>
          </div>
          <div className="absolute left-10 top-[30px] w-1.5 h-5 rounded bg-sky-300" />
          <div className="absolute left-20 top-[46px] w-1.5 h-5 rounded bg-rose-400" />
        </div>
      );
    case "euchre":
      return (
        <div className={wrap}>
          <CardFace rank="J" suit="♠" className="-translate-x-5 rotate-[-12deg]" />
          <CardFace rank="J" suit="♣" className="translate-x-5 rotate-[12deg] z-10" />
        </div>
      );
    case "gin-rummy":
      return (
        <div className={wrap}>
          <CardFace rank="7" suit="♥" red className="-translate-x-8 rotate-[-14deg]" />
          <CardFace rank="8" suit="♥" red className="z-10" />
          <CardFace rank="9" suit="♥" red className="translate-x-8 rotate-[14deg]" />
        </div>
      );
    case "spider-solitaire":
      return (
        <div className={wrap}>
          {["K", "Q", "J", "10"].map((r, i) => (
            <CardFace key={r} rank={r} suit="♠" style={{ left: 18 + i * 22, top: 8 + i * 5, zIndex: i }} />
          ))}
        </div>
      );
    case "freecell":
      return (
        <div className={wrap}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="absolute top-1 w-7 h-9 rounded border border-dashed border-emerald-200/50" style={{ left: 6 + i * 30 }} />
          ))}
          <CardFace rank="A" suit="♦" red style={{ left: 5, top: 2, width: 28, height: 34 }} />
          <CardFace rank="K" suit="♣" style={{ left: 50, bottom: 0 }} />
          <CardFace rank="Q" suit="♥" red style={{ left: 76, bottom: 4 }} />
        </div>
      );
    case "pyramid-solitaire":
      return (
        <div className={wrap}>
          <CardFace rank="K" suit="♠" style={{ left: 46, top: 0, width: 32, height: 30 }} />
          <CardFace rank="Q" suit="♥" red style={{ left: 30, top: 24, width: 32, height: 30 }} />
          <CardFace rank="A" suit="♣" style={{ left: 62, top: 24, width: 32, height: 30 }} />
          <CardFace rank="9" suit="♦" red style={{ left: 14, top: 48, width: 32, height: 30 }} />
          <CardFace rank="4" suit="♠" style={{ left: 46, top: 48, width: 32, height: 30 }} />
          <CardFace rank="J" suit="♥" red style={{ left: 78, top: 48, width: 32, height: 30 }} />
        </div>
      );
    case "canasta":
      return (
        <div className={wrap}>
          {Array.from({ length: 7 }, (_, i) => (
            <CardFace key={i} rank="7" suit={i % 2 ? "♦" : "♣"} red={i % 2 === 1} style={{ left: 8 + i * 14, top: 16, zIndex: i }} />
          ))}
        </div>
      );
    case "old-maid":
      return (
        <div className={wrap}>
          <CardBack className="-translate-x-7 rotate-[-15deg]" />
          <CardFace rank="Q" suit="♠" className="z-10" />
          <CardBack className="translate-x-7 rotate-[15deg]" />
        </div>
      );
    case "golf-solitaire":
      return (
        <div className={wrap}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="absolute top-1 flex flex-col" style={{ left: 4 + i * 24 }}>
              {[0, 1, 2].map((j) => (
                <div key={j} className="w-5 h-7 -mt-3 first:mt-0 rounded-sm bg-[#fbf7ee] border border-[#cfc6b6] text-[8px] text-center text-slate-900 font-bold">
                  {["A", "5", "K", "9", "2"][(i + j) % 5]}
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    case "tripeaks":
      return (
        <div className={wrap}>
          {[
            [50, 2], [14, 2], [86, 2],
            [40, 22], [60, 22], [4, 22], [24, 22], [76, 22], [96, 22],
          ].map(([x, y], i) => (
            <div key={i} className={cn("absolute w-6 h-8 rounded-sm border shadow", i < 3 ? "bg-[#1e3a5f] border-sky-200/40" : "bg-[#fbf7ee] border-[#cfc6b6]")} style={{ left: x, top: y + (i < 3 ? 0 : 0) }} />
          ))}
          <CardBack className="left-1/2 bottom-0 -translate-x-1/2" style={{ width: 26, height: 30 }} />
        </div>
      );

    case "roulette":
      return (
        <div className={wrap}>
          <div
            className="w-[72px] h-[72px] rounded-full border-4 border-amber-600 shadow-lg"
            style={{ background: "repeating-conic-gradient(#b91c1c 0deg 10deg, #111 10deg 20deg)" }}
          >
            <div className="m-auto mt-[22px] w-6 h-6 rounded-full bg-emerald-600 border-2 border-amber-300" />
          </div>
          <Chip color="#1d4ed8" className="right-2 bottom-1" label="25" />
        </div>
      );
    case "craps":
      return (
        <div className={wrap}>
          <Die value={5} className="left-7 top-4 rotate-[-12deg]" />
          <Die value={2} className="right-7 top-7 rotate-[14deg]" />
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-widest text-emerald-200">PASS LINE</div>
        </div>
      );
    case "slots":
      return (
        <div className={cn(wrap, "rounded-xl bg-gradient-to-b from-purple-800 to-purple-950 border-2 border-amber-400")}>
          <div className="flex gap-1">
            {["7", "★", "7"].map((s, i) => (
              <div key={i} className="w-7 h-10 rounded bg-[#fff8e7] text-red-600 font-black text-xl flex items-center justify-center">{s}</div>
            ))}
          </div>
          <div className="absolute -right-1 top-4 w-1.5 h-8 bg-slate-300 rounded" />
        </div>
      );
    case "keno":
      return (
        <div className={cn(wrap, "grid grid-cols-8 gap-0.5 p-1")}>
          {Array.from({ length: 40 }, (_, i) => (
            <div key={i} className={cn("w-3 h-3 rounded-full text-[6px] flex items-center justify-center font-bold", [3, 8, 14, 21, 27, 35].includes(i) ? "bg-amber-300 text-slate-900" : [5, 12, 19, 30].includes(i) ? "bg-sky-400 text-slate-900" : "bg-white/10 text-white/50")}>
              {i + 1}
            </div>
          ))}
        </div>
      );
    case "three-card-poker":
      return (
        <div className={wrap}>
          <CardFace rank="Q" suit="♠" className="-translate-x-7 rotate-[-14deg]" />
          <CardFace rank="Q" suit="♥" red className="z-10" />
          <CardFace rank="Q" suit="♦" red className="translate-x-7 rotate-[14deg]" />
        </div>
      );
    case "sic-bo":
      return (
        <div className={wrap}>
          <Die value={6} className="left-4 top-6 rotate-[-8deg]" />
          <Die value={6} className="left-[46px] top-3" />
          <Die value={6} className="right-4 top-6 rotate-[10deg]" />
        </div>
      );

    case "ultimate-tic-tac-toe":
      return (
        <div className={cn(wrap, "grid grid-cols-3 gap-1")}>
          {["X", "O", "", "O", "X", "X", "", "O", "X"].map((v, i) => (
            <div key={i} className={cn("w-6 h-6 rounded-sm border border-amber-200/30 grid place-items-center text-sm font-black", v === "X" ? "text-amber-200 bg-amber-200/10" : "text-sky-300 bg-white/5")}>{v}</div>
          ))}
        </div>
      );
    case "quoridor":
      return (
        <div className={cn(wrap, "bg-[#c89b62] rounded-md p-1 grid grid-cols-5 grid-rows-4 gap-0.5")}>
          {Array.from({ length: 20 }, (_, i) => <div key={i} className="bg-[#e7c99a] rounded-[2px]" />)}
          <div className="absolute left-1/2 top-2 -translate-x-1/2 w-3 h-3 rounded-full bg-sky-700 border border-white" />
          <div className="absolute left-1/2 bottom-2 -translate-x-1/2 w-3 h-3 rounded-full bg-rose-600 border border-white" />
          <div className="absolute left-8 top-9 w-12 h-1.5 rounded bg-[#6b3f1d]" />
        </div>
      );
    case "hex":
      return (
        <div className={cn(wrap, "flex flex-wrap content-center justify-center gap-0.5 w-28")}>
          {Array.from({ length: 25 }, (_, i) => (
            <div
              key={i}
              className={cn("w-4 h-[18px]", [6, 7, 12, 13, 18].includes(i) ? "bg-[#f5ecd7]" : [3, 8, 9, 14].includes(i) ? "bg-sky-500" : "bg-[#8a6239]")}
              style={{ clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)", marginLeft: Math.floor(i / 5) % 2 ? 4 : 0 }}
            />
          ))}
        </div>
      );
    case "nine-mens-morris":
      return (
        <div className={wrap}>
          <div className="absolute w-[76px] h-[76px] border-2 border-amber-200/70" />
          <div className="absolute w-[50px] h-[50px] border-2 border-amber-200/70" />
          <div className="absolute w-6 h-6 border-2 border-amber-200/70" />
          <div className="absolute w-[76px] h-0.5 bg-amber-200/70" />
          <div className="absolute h-[76px] w-0.5 bg-amber-200/70" />
          <div className="absolute left-[24px] top-[1px] w-3 h-3 rounded-full bg-[#f5ecd7]" />
          <div className="absolute right-[24px] bottom-[1px] w-3 h-3 rounded-full bg-slate-900 border border-white/40" />
          <div className="absolute left-[37px] top-[13px] w-3 h-3 rounded-full bg-[#f5ecd7]" />
        </div>
      );
    case "mastermind":
      return (
        <div className={cn(wrap, "flex-col gap-1.5")}>
          {[["#ef4444", "#3b82f6", "#eab308", "#22c55e"], ["#a855f7", "#ef4444", "#f97316", "#3b82f6"]].map((row, i) => (
            <div key={i} className="flex items-center gap-1.5 rounded-full bg-black/30 px-2 py-1">
              {row.map((c, j) => <span key={j} className="w-4 h-4 rounded-full shadow-inner" style={{ background: c }} />)}
              <span className="ml-1 grid grid-cols-2 gap-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-black border border-white/40" />
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
              </span>
            </div>
          ))}
        </div>
      );
    case "ludo":
      return (
        <div className={cn(wrap, "w-20 h-20 grid grid-cols-3 grid-rows-3 bg-[#f5ecd7] rounded")}>
          <div className="bg-red-500 m-0.5 rounded-sm" />
          <div className="bg-white" />
          <div className="bg-green-500 m-0.5 rounded-sm" />
          <div className="bg-white" />
          <div className="bg-[conic-gradient(#ef4444_0_25%,#22c55e_0_50%,#eab308_0_75%,#3b82f6_0)]" />
          <div className="bg-white" />
          <div className="bg-blue-500 m-0.5 rounded-sm" />
          <div className="bg-white" />
          <div className="bg-yellow-400 m-0.5 rounded-sm" />
        </div>
      );
    case "dots-and-boxes":
      return (
        <div className={cn(wrap, "grid grid-cols-4 grid-rows-4 w-20 h-20")}>
          {Array.from({ length: 16 }, (_, i) => (
            <div key={i} className="relative">
              <span className="absolute -left-1 -top-1 w-2 h-2 rounded-full bg-amber-100" />
              {i % 4 !== 3 && <span className="absolute top-0 left-0 right-0 h-0.5 bg-amber-200/70" />}
              {i < 12 && (i % 3 !== 1) && <span className="absolute top-0 bottom-0 left-0 w-0.5 bg-amber-200/70" />}
              {[1, 6, 10].includes(i) && <span className="absolute inset-1 text-[10px] font-bold text-sky-300 flex items-center justify-center bg-sky-400/15">A</span>}
            </div>
          ))}
        </div>
      );
    case "go":
      return (
        <div
          className={cn(wrap, "w-20 h-20 rounded bg-[#d9a85c]")}
          style={{ backgroundImage: "linear-gradient(#3b2a14 1px, transparent 1px), linear-gradient(90deg, #3b2a14 1px, transparent 1px)", backgroundSize: "10px 10px" }}
        >
          {[[20, 20, "#111"], [30, 20, "#111"], [30, 30, "#f8f8f8"], [50, 40, "#111"], [40, 50, "#f8f8f8"], [60, 20, "#f8f8f8"]].map(([x, y, c], i) => (
            <span key={i} className="absolute w-2.5 h-2.5 rounded-full shadow" style={{ left: x as number, top: y as number, background: c as string }} />
          ))}
        </div>
      );
    case "pente":
      return (
        <div
          className={cn(wrap, "w-20 h-20 rounded bg-[#c89b62]")}
          style={{ backgroundImage: "linear-gradient(rgba(60,35,10,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(60,35,10,.6) 1px, transparent 1px)", backgroundSize: "10px 10px" }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="absolute w-2.5 h-2.5 rounded-full bg-[#f5ecd7] shadow" style={{ left: 15 + i * 10, top: 15 + i * 10 }} />
          ))}
          <span className="absolute w-2.5 h-2.5 rounded-full bg-slate-900" style={{ left: 55, top: 25 }} />
          <span className="absolute w-2.5 h-2.5 rounded-full bg-slate-900" style={{ left: 65, top: 25 }} />
        </div>
      );

    case "nonogram":
      return (
        <div className={cn(wrap, "grid grid-cols-5 gap-0.5 p-2 rounded bg-[#1b1a17] border border-amber-200/30")}>
          {[0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0].map((v, i) => (
            <div key={i} className={cn("w-3.5 h-3.5", v ? "bg-amber-300" : "bg-white/5")} />
          ))}
        </div>
      );
    case "word-groups":
      return (
        <div className={cn(wrap, "grid grid-cols-4 gap-1")}>
          {Array.from({ length: 16 }, (_, i) => (
            <div key={i} className={cn("w-6 h-4 rounded-sm", i < 4 ? "bg-yellow-300" : i < 8 ? "bg-green-400" : "bg-[#e6dcc6]")} />
          ))}
        </div>
      );
    case "mini-crossword":
      return (
        <div className={cn(wrap, "grid grid-cols-5 gap-px bg-slate-900 p-px")}>
          {"PARLORGAMEHUBXWORDS".slice(0, 25).split("").map((ch, i) => (
            <div key={i} className={cn("w-4 h-4 text-[9px] font-bold flex items-center justify-center", [3, 11, 19].includes(i) ? "bg-slate-900" : "bg-[#fbf7ee] text-slate-900")}>
              {[3, 11, 19].includes(i) ? "" : ch}
            </div>
          ))}
        </div>
      );
    case "hangman":
      return (
        <div className={wrap}>
          <div className="absolute left-6 bottom-2 w-12 h-1 bg-amber-700" />
          <div className="absolute left-10 bottom-2 w-1 h-16 bg-amber-700" />
          <div className="absolute left-10 top-1 w-10 h-1 bg-amber-700" />
          <div className="absolute left-[76px] top-1 w-0.5 h-3 bg-amber-200" />
          <div className="absolute left-[70px] top-4 w-3.5 h-3.5 rounded-full border-2 border-amber-100" />
          <div className="absolute left-[76px] top-7 w-0.5 h-5 bg-amber-100" />
          <div className="absolute right-3 bottom-3 text-xs font-mono tracking-widest text-amber-100">_ A _ E</div>
        </div>
      );
    case "memory-match":
      return (
        <div className={cn(wrap, "grid grid-cols-4 gap-1")}>
          {["★", "", "♥", "", "", "★", "", "♥"].map((s, i) => (
            <div key={i} className={cn("w-6 h-8 rounded flex items-center justify-center text-sm", s ? "bg-[#fbf7ee] text-purple-600" : "bg-purple-800 border border-purple-300/40")}
              style={s ? undefined : { backgroundImage: "repeating-linear-gradient(45deg, rgba(216,180,254,.3) 0 2px, transparent 2px 5px)" }}>
              {s}
            </div>
          ))}
        </div>
      );
    case "fifteen-puzzle":
      return (
        <div className={cn(wrap, "grid grid-cols-4 gap-0.5 p-1 rounded bg-[#3b2a16] border border-amber-500/40")}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0].map((n, i) => (
            <div key={i} className={cn("w-4 h-4 rounded-sm text-[8px] font-bold flex items-center justify-center", n ? "bg-gradient-to-b from-amber-200 to-amber-500 text-amber-950" : "bg-transparent")}>
              {n || ""}
            </div>
          ))}
        </div>
      );
    case "mahjong-solitaire":
      return (
        <div className={wrap}>
          {[[20, 30], [48, 30], [76, 30], [34, 18], [62, 18], [48, 6]].map(([x, y], i) => (
            <div key={i} className="absolute w-7 h-9 rounded bg-[#f4ecd8] border-b-4 border-r-2 border-emerald-800 shadow text-center text-sm leading-9 text-emerald-800 font-bold" style={{ left: x, top: y }}>
              {["🀇", "中", "🀙", "發", "🀐", "東"][i]}
            </div>
          ))}
        </div>
      );
    case "farkle":
      return (
        <div className={wrap}>
          <Die value={1} className="left-3 top-2 rotate-[-10deg]" />
          <Die value={5} className="left-12 top-8" />
          <Die value={1} className="right-10 top-1 rotate-[8deg]" />
          <Die value={3} className="right-2 top-9 rotate-[-6deg]" />
        </div>
      );

    case "darts-501":
      return (
        <div className={wrap}>
          <div className="w-[76px] h-[76px] rounded-full border-4 border-black" style={{ background: "repeating-conic-gradient(#111 0deg 9deg, #f5e6c8 9deg 18deg)" }}>
            <div className="w-full h-full rounded-full border-[5px] border-transparent" style={{ boxShadow: "inset 0 0 0 4px #dc2626, inset 0 0 0 18px transparent, inset 0 0 0 21px #16a34a" }} />
          </div>
          <div className="absolute w-4 h-4 rounded-full bg-red-600 border border-green-500" />
          <div className="absolute right-3 top-2 w-8 h-1 bg-slate-300 rotate-[30deg]" />
        </div>
      );
    case "ten-pin-bowling":
      return (
        <div className={cn(wrap, "overflow-hidden rounded bg-gradient-to-b from-[#e8c48e] to-[#b9824b]")}>
          <div className="absolute inset-y-0 left-2 w-2 bg-[#6b3f1d]" />
          <div className="absolute inset-y-0 right-2 w-2 bg-[#6b3f1d]" />
          <div className="absolute top-2 left-1/2 -translate-x-1/2 grid grid-cols-4 gap-0.5">
            {Array.from({ length: 10 }, (_, i) => <span key={i} className="w-2 h-3 rounded-t-full bg-white border-t-2 border-red-500" />)}
          </div>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-gradient-to-br from-sky-400 to-blue-800 shadow" />
        </div>
      );
    case "shuffleboard":
      return (
        <div className={cn(wrap, "rounded bg-gradient-to-r from-[#d9a86c] to-[#b9824b] border-2 border-[#6b3f1d] overflow-hidden")}>
          <div className="absolute right-2 inset-y-1 w-6 border-l-2 border-[#6b3f1d] flex items-center justify-center text-[10px] font-bold text-[#3b2410]">3</div>
          <div className="absolute right-9 inset-y-1 w-6 border-l-2 border-[#6b3f1d]" />
          <div className="absolute left-4 top-5 w-5 h-5 rounded-full bg-blue-600 border-2 border-blue-300" />
          <div className="absolute right-12 top-8 w-5 h-5 rounded-full bg-red-600 border-2 border-red-300" />
        </div>
      );
    case "carrom":
      return (
        <div className={cn(wrap, "w-20 h-20 bg-[#e8c99a] border-4 border-[#6b3f1d] rounded-sm")}>
          {["left-0 top-0", "right-0 top-0", "left-0 bottom-0", "right-0 bottom-0"].map((p) => (
            <span key={p} className={cn("absolute w-3 h-3 rounded-full bg-black", p)} />
          ))}
          <span className="absolute left-1/2 top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600" />
          <span className="absolute left-[22px] top-[24px] w-2.5 h-2.5 rounded-full bg-white border border-stone-400" />
          <span className="absolute right-[22px] top-[38px] w-2.5 h-2.5 rounded-full bg-stone-900" />
          <span className="absolute left-1/2 bottom-1 w-4 h-4 -translate-x-1/2 rounded-full bg-[#f5ecd7] border-2 border-red-500" />
        </div>
      );
    case "gilded-drop":
      return (
        <div className={cn(wrap, "w-24 h-28 rounded-lg overflow-hidden bg-[#e7d3a6] border-2 border-[#8a5a2b]")}>
          <div className="absolute left-3 top-3 w-2 h-2 rounded-full bg-[#c4a46a]" />
          <div className="absolute left-8 top-4 w-2 h-2 rounded-full bg-[#f5c451]" />
          <div className="absolute left-14 top-3 w-2 h-2 rounded-full bg-[#c4a46a]" />
          <div className="absolute left-5 top-8 w-2 h-2 rounded-full bg-[#c4a46a]" />
          <div className="absolute left-11 top-9 w-2 h-2 rounded-full bg-[#c4a46a]" />
          <div className="absolute left-1/2 top-12 w-4 h-4 -translate-x-1/2 rounded-full bg-[#e2b85e] border border-[#fff4cc]" />
          <div className="absolute left-2 bottom-2 w-5 h-4 rounded-sm bg-[#6b3f22]" />
          <div className="absolute left-9 bottom-2 w-5 h-4 rounded-sm bg-[#7f1d1d]" />
          <div className="absolute right-2 bottom-2 w-5 h-4 rounded-sm bg-[#6b3f22]" />
        </div>
      );
    case "lantern-vale":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg overflow-hidden bg-[#1b2838] border border-[#f0c975]/40")}>
          <div className="absolute right-3 top-2 w-4 h-4 rounded-full bg-[#f4e7c3]" />
          <div className="absolute left-0 right-0 bottom-0 h-8 bg-[#163022]" />
          <div className="absolute left-3 bottom-3 w-2 h-8 bg-[#8a6a3a]" />
          <div className="absolute left-2 bottom-10 w-4 h-4 rounded-sm bg-[#fde68a] shadow-[0_0_10px_#fde68a]" />
          <div className="absolute right-6 bottom-2 w-3 h-7 rounded-t-full bg-[#7f1d1d]" />
          <div className="absolute left-10 bottom-4 w-10 h-3 bg-[#c4a46a]/50" style={{ clipPath: "polygon(18% 100%, 82% 100%, 100% 0, 0 0)" }} />
        </div>
      );
    case "ring-toss":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#2a1830] border border-[#f0abfc]/40")}>
          <span className="absolute left-4 bottom-3 w-2 h-10 bg-[#c4a46a]" />
          <span className="absolute left-10 bottom-3 w-2 h-12 bg-[#c4a46a]" />
          <span className="absolute left-16 bottom-3 w-2 h-9 bg-[#c4a46a]" />
          <span className="absolute left-8 top-4 w-7 h-4 rounded-full border-2 border-white" />
        </div>
      );
    case "claw-catch":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#1b2438] border border-[#7dd3fc]/40")}>
          <span className="absolute left-1/2 top-2 w-0.5 h-8 bg-slate-300" />
          <span className="absolute left-[46px] top-9 w-8 h-2 bg-slate-200" />
          <span className="absolute left-6 bottom-3 w-5 h-5 rounded-full bg-pink-400" />
          <span className="absolute right-6 bottom-3 w-4 h-4 rounded-full bg-amber-300" />
        </div>
      );
    case "hoop-shot":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#1e293b] border border-orange-300/40")}>
          <span className="absolute right-5 top-3 w-8 h-6 bg-white" />
          <span className="absolute right-6 top-8 w-6 h-2 rounded-full border-2 border-orange-400" />
          <span className="absolute left-6 bottom-3 w-5 h-5 rounded-full bg-orange-500" />
        </div>
      );
    case "brass-maze":
      return (
        <div className={cn(wrap, "w-24 h-24 rounded-md bg-[#d7b27a] border-2 border-[#6b4428]")}>
          <span className="absolute left-2 top-2 w-8 h-2 bg-[#6b4428]" />
          <span className="absolute right-2 top-6 w-2 h-10 bg-[#6b4428]" />
          <span className="absolute left-6 bottom-4 w-10 h-2 bg-[#6b4428]" />
          <span className="absolute left-8 top-10 w-3 h-3 rounded-full bg-[#e2b85e]" />
        </div>
      );
    case "harbor-haul":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg overflow-hidden bg-[#0e7490]")}>
          <span className="absolute inset-x-0 top-0 h-7 bg-[#7dd3fc]" />
          <span className="absolute left-3 bottom-4 w-12 h-4 rounded-sm bg-[#7c4a22]" />
          <span className="absolute right-6 bottom-6 w-6 h-3 rounded-full bg-[#bae6fd]" />
        </div>
      );
    case "gem-burrow":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#3f2a1c] border border-[#67e8f9]/30")}>
          <span className="absolute left-4 top-4 w-4 h-4 bg-[#67e8f9] rotate-45" />
          <span className="absolute right-5 bottom-4 w-5 h-4 rounded bg-orange-400" />
          <span className="absolute left-10 bottom-3 w-8 h-2 bg-[#8a5a32]" />
        </div>
      );
    case "vault-run":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#1c1917] border border-red-300/30")}>
          <span className="absolute left-4 bottom-3 w-4 h-6 rounded bg-white" />
          <span className="absolute right-5 bottom-4 w-4 h-5 rounded bg-red-400" />
          <span className="absolute right-3 top-4 w-8 h-6 bg-red-400/20" style={{ clipPath: "polygon(0 50%, 100% 0, 100% 100%)" }} />
        </div>
      );
    case "clockwork-keep":
      return (
        <div className={cn(wrap, "w-28 h-20 rounded-lg bg-[#1e293b] border border-[#f0c14b]/40")}>
          <span className="absolute left-4 bottom-3 w-16 h-2 bg-stone-400" />
          <span className="absolute right-6 top-4 w-7 h-7 rounded-full border-4 border-[#f0c14b]" />
          <span className="absolute left-8 bottom-5 w-3 h-5 rounded bg-white" />
        </div>
      );
    case "abalone":
      return (
        <div className={cn(wrap, "w-24 h-24 rounded-full bg-[#c99a62] border-2 border-[#6b4428]")}>
          <span className="absolute left-4 top-5 w-3 h-3 rounded-full bg-white" />
          <span className="absolute left-9 top-4 w-3 h-3 rounded-full bg-white" />
          <span className="absolute right-5 bottom-5 w-3 h-3 rounded-full bg-slate-800" />
          <span className="absolute left-8 bottom-6 w-3 h-3 rounded-full bg-slate-800" />
        </div>
      );
    case "royal-game-of-ur":
      return (
        <div className={cn(wrap, "w-28 h-16 rounded-md bg-[#5a3c1c] border border-[#f0c975]/40 grid grid-cols-4 gap-1 p-2")}>
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className={cn("rounded-sm", i === 2 || i === 5 ? "bg-[#7f1d1d]" : "bg-[#e7d3a1]")} />
          ))}
        </div>
      );
    case "santorini":
      return (
        <div className={cn(wrap, "w-24 h-20")}>
          <span className="absolute left-3 bottom-2 w-8 h-4 bg-stone-300" />
          <span className="absolute left-5 bottom-6 w-5 h-4 bg-stone-100" />
          <span className="absolute right-4 bottom-2 w-8 h-8 bg-stone-200" />
          <span className="absolute right-6 bottom-10 w-4 h-4 rounded-full bg-white border border-amber-300" />
        </div>
      );
    case "palace":
      return (
        <div className={wrap}>
          <CardBack className="left-3 top-3 -rotate-12" />
          <CardFace rank="10" suit="♠" className="left-10 top-2" />
          <CardFace rank="2" suit="♥" red className="left-[68px] top-4 rotate-12" />
        </div>
      );
    case "speed":
      return (
        <div className={wrap}>
          <CardFace rank="7" suit="♣" className="left-6 top-3" />
          <CardFace rank="8" suit="♦" red className="right-6 top-3" />
        </div>
      );
    case "scopa":
      return (
        <div className={wrap}>
          <CardFace rank="7" suit="♦" red className="left-5 top-3 -rotate-6" />
          <CardFace rank="3" suit="♠" className="left-12 top-4" />
          <CardFace rank="4" suit="♥" red className="left-[76px] top-3 rotate-6" />
        </div>
      );
    case "pai-gow-poker":
      return (
        <div className={wrap}>
          <CardFace rank="A" suit="♠" className="left-2 top-3" />
          <CardFace rank="K" suit="♥" red className="left-8 top-2" />
          <Chip color="#1d1d22" className="right-3 bottom-2" label="25" />
        </div>
      );
    case "let-it-ride":
      return (
        <div className={wrap}>
          <CardBack className="left-4 top-3" />
          <CardFace rank="Q" suit="♦" red className="left-12 top-2" />
          <Chip color="#1f8a4c" className="right-2 bottom-1" label="10" />
        </div>
      );
    case "sokoban":
      return (
        <div className={cn(wrap, "w-24 h-20 rounded-md bg-[#e7d3a1] border-2 border-[#5c4030]")}>
          <span className="absolute left-3 top-3 w-6 h-6 bg-[#b45309]" />
          <span className="absolute right-4 bottom-3 w-5 h-5 rounded-full bg-[#1e3a5f]" />
          <span className="absolute left-12 top-8 w-4 h-4 border-2 border-[#b45309]" />
        </div>
      );
    case "lights-out":
      return (
        <div className={cn(wrap, "w-24 h-24 rounded-md bg-[#0f172a] grid grid-cols-3 gap-1 p-2")}>
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className={cn("rounded", i % 2 === 0 ? "bg-amber-200" : "bg-slate-700")} />
          ))}
        </div>
      );
    case "word-hunt":
      return (
        <div className={cn(wrap, "w-24 h-24 rounded-md bg-[#1e3a5f] grid grid-cols-2 gap-1 p-2 text-[11px] font-black text-slate-900")}>
          {["W", "O", "R", "D"].map((letter) => (
            <span key={letter} className="rounded bg-white flex items-center justify-center">{letter}</span>
          ))}
        </div>
      );
    default:
      return null;
  }
}
