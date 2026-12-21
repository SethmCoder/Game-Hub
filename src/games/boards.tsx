"use client";

import React from "react";
import dynamic from "next/dynamic";
import type {
  BaseGameView,
  GameAction,
  GameBoardProps,
  GameSlug,
} from "@/lib/game-engine/types";
import { Loader2 } from "lucide-react";

function BoardFallback() {
  return (
    <div className="flex-1 flex items-center justify-center text-[#c8c1b4] gap-2">
      <Loader2 className="w-5 h-5 animate-spin text-[#d9ab4e]" />
      Preparing table...
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBoard = React.ComponentType<GameBoardProps<any, any>>;

const BOARDS: Record<GameSlug, AnyBoard> = {
  poker: dynamic(() => import("./poker/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "go-fish": dynamic(() => import("./go-fish/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  blackjack: dynamic(() => import("./blackjack/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "crazy-eights": dynamic(() => import("./crazy-eights/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  war: dynamic(() => import("./war/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  rummy: dynamic(() => import("./rummy/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  solitaire: dynamic(() => import("./solitaire/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  hearts: dynamic(() => import("./hearts/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  spades: dynamic(() => import("./spades/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  baccarat: dynamic(() => import("./baccarat/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "video-poker": dynamic(() => import("./video-poker/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  mahjong: dynamic(() => import("./mahjong/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  chess: dynamic(() => import("./chess/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  checkers: dynamic(() => import("./checkers/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  backgammon: dynamic(() => import("./backgammon/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "connect-four": dynamic(() => import("./connect-four/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  pinball: dynamic(() => import("./pinball/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  breakout: dynamic(() => import("./breakout/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  snake: dynamic(() => import("./snake/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  pong: dynamic(() => import("./pong/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  tetris: dynamic(() => import("./tetris/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  asteroids: dynamic(() => import("./asteroids/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "space-invaders": dynamic(() => import("./space-invaders/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "pac-maze": dynamic(() => import("./pac-maze/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "air-hockey": dynamic(() => import("./air-hockey/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "skee-ball": dynamic(() => import("./skee-ball/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  minesweeper: dynamic(() => import("./minesweeper/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  othello: dynamic(() => import("./othello/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  battleship: dynamic(() => import("./battleship/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  mancala: dynamic(() => import("./mancala/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  dominoes: dynamic(() => import("./dominoes/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  gomoku: dynamic(() => import("./gomoku/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "chinese-checkers": dynamic(() => import("./chinese-checkers/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  yahtzee: dynamic(() => import("./yahtzee/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "2048": dynamic(() => import("./2048/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "word-guess": dynamic(() => import("./word-guess/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "liars-dice": dynamic(() => import("./liars-dice/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  billiards: dynamic(() => import("./billiards/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  sudoku: dynamic(() => import("./sudoku/Board"), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "mesa-runner": dynamic(() => import("./video/boards").then((m) => m.MesaRunnerBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "cloud-hopper": dynamic(() => import("./video/boards").then((m) => m.CloudHopperBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  jetstream: dynamic(() => import("./video/boards").then((m) => m.JetstreamBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "river-crossing": dynamic(() => import("./video/boards").then((m) => m.RiverCrossingBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "tower-stack": dynamic(() => import("./video/boards").then((m) => m.TowerStackBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "bubble-pop": dynamic(() => import("./video/boards").then((m) => m.BubblePopBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "ridge-glider": dynamic(() => import("./video/boards").then((m) => m.RidgeGliderBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  moonfall: dynamic(() => import("./video/boards").then((m) => m.MoonfallBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "neon-circuit": dynamic(() => import("./video/boards").then((m) => m.NeonCircuitBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "star-tunnel": dynamic(() => import("./video/boards").then((m) => m.StarTunnelBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "slice-frenzy": dynamic(() => import("./video/boards").then((m) => m.SliceFrenzyBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "spiral-drop": dynamic(() => import("./video/boards").then((m) => m.SpiralDropBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "platform-quest": dynamic(() => import("./video/boards").then((m) => m.PlatformQuestBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "cave-climber": dynamic(() => import("./video/boards").then((m) => m.CaveClimberBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "frost-run": dynamic(() => import("./video/boards").then((m) => m.FrostRunBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "garden-defense": dynamic(() => import("./video/boards").then((m) => m.GardenDefenseBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
};

export function GameBoardRenderer(
  props: GameBoardProps<BaseGameView, GameAction> & { slug: GameSlug }
) {
  const { slug, ...rest } = props;
  const Component = BOARDS[slug];
  return <Component {...rest} />;
}
