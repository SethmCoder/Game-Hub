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
  "skyline-defense": dynamic(() => import("./video/boards").then((m) => m.SkylineDefenseBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "artillery-duel": dynamic(() => import("./video/boards").then((m) => m.ArtilleryDuelBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "relic-depths": dynamic(() => import("./video/boards").then((m) => m.RelicDepthsBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "beat-pulse": dynamic(() => import("./video/boards").then((m) => m.BeatPulseBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "echo-keys": dynamic(() => import("./video/boards").then((m) => m.EchoKeysBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "deep-current": dynamic(() => import("./video/boards").then((m) => m.DeepCurrentBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "meteor-storm": dynamic(() => import("./video/boards").then((m) => m.MeteorStormBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "target-gallery": dynamic(() => import("./video/boards").then((m) => m.TargetGalleryBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  cribbage: dynamic(() => import("./table/boards").then((m) => m.CribbageBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  euchre: dynamic(() => import("./table/boards").then((m) => m.EuchreBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "gin-rummy": dynamic(() => import("./table/boards").then((m) => m.GinRummyBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "spider-solitaire": dynamic(() => import("./table/boards").then((m) => m.SpiderSolitaireBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  freecell: dynamic(() => import("./table/boards").then((m) => m.FreeCellBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "pyramid-solitaire": dynamic(() => import("./table/boards").then((m) => m.PyramidSolitaireBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  canasta: dynamic(() => import("./table/boards").then((m) => m.CanastaBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "old-maid": dynamic(() => import("./table/boards").then((m) => m.OldMaidBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "golf-solitaire": dynamic(() => import("./table/boards").then((m) => m.GolfSolitaireBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  tripeaks: dynamic(() => import("./table/boards").then((m) => m.TriPeaksBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  roulette: dynamic(() => import("./table/boards").then((m) => m.RouletteBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  craps: dynamic(() => import("./table/boards").then((m) => m.CrapsBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  slots: dynamic(() => import("./table/boards").then((m) => m.SlotsBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  keno: dynamic(() => import("./table/boards").then((m) => m.KenoBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "three-card-poker": dynamic(() => import("./table/boards").then((m) => m.ThreeCardPokerBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "sic-bo": dynamic(() => import("./table/boards").then((m) => m.SicBoBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "ultimate-tic-tac-toe": dynamic(() => import("./table/boards").then((m) => m.UltimateTicTacToeBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  quoridor: dynamic(() => import("./table/boards").then((m) => m.QuoridorBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  hex: dynamic(() => import("./table/boards").then((m) => m.HexBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "nine-mens-morris": dynamic(() => import("./table/boards").then((m) => m.NineMensMorrisBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  mastermind: dynamic(() => import("./table/boards").then((m) => m.MastermindBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  ludo: dynamic(() => import("./table/boards").then((m) => m.LudoBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "dots-and-boxes": dynamic(() => import("./table/boards").then((m) => m.DotsAndBoxesBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  go: dynamic(() => import("./table/boards").then((m) => m.GoBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  pente: dynamic(() => import("./table/boards").then((m) => m.PenteBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  nonogram: dynamic(() => import("./table/boards").then((m) => m.NonogramBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "word-groups": dynamic(() => import("./table/boards").then((m) => m.WordGroupsBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "mini-crossword": dynamic(() => import("./table/boards").then((m) => m.MiniCrosswordBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  hangman: dynamic(() => import("./table/boards").then((m) => m.HangmanBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "memory-match": dynamic(() => import("./table/boards").then((m) => m.MemoryMatchBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "fifteen-puzzle": dynamic(() => import("./table/boards").then((m) => m.FifteenPuzzleBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "mahjong-solitaire": dynamic(() => import("./table/boards").then((m) => m.MahjongSolitaireBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  farkle: dynamic(() => import("./table/boards").then((m) => m.FarkleBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "darts-501": dynamic(() => import("./table/boards").then((m) => m.Darts501Board), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "ten-pin-bowling": dynamic(() => import("./table/boards").then((m) => m.TenPinBowlingBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  shuffleboard: dynamic(() => import("./table/boards").then((m) => m.ShuffleboardBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  carrom: dynamic(() => import("./table/boards").then((m) => m.CarromBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
  "parlor-rush": dynamic(() => import("./video/boards").then((m) => m.ParlorRushBoard), { loading: BoardFallback, ssr: false }) as AnyBoard,
};

export function GameBoardRenderer(
  props: GameBoardProps<BaseGameView, GameAction> & { slug: GameSlug }
) {
  const { slug, ...rest } = props;
  const Component = BOARDS[slug];
  return <Component {...rest} />;
}
