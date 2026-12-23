"use client";

import type { ArcadeAction, ArcadeView } from "@/lib/game-engine/arcade";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { VideoCabinet } from "../video/VideoCabinet";
import type { VideoDefinition } from "../video/runtime";

import { cribbage } from "./cards/cribbage";
import { euchre } from "./cards/euchre";
import { ginRummy } from "./cards/gin-rummy";
import { spiderSolitaire } from "./cards/spider-solitaire";
import { freecell } from "./cards/freecell";
import { pyramidSolitaire } from "./cards/pyramid-solitaire";
import { canasta } from "./cards/canasta";
import { oldMaid } from "./cards/old-maid";
import { golfSolitaire } from "./cards/golf-solitaire";
import { tripeaks } from "./cards/tripeaks";

import { roulette } from "./casino/roulette";
import { craps } from "./casino/craps";
import { slots } from "./casino/slots";
import { keno } from "./casino/keno";
import { threeCardPoker } from "./casino/three-card-poker";
import { sicBo } from "./casino/sic-bo";

import { ultimateTicTacToe } from "./board/ultimate-tic-tac-toe";
import { quoridor } from "./board/quoridor";
import { hex } from "./board/hex";
import { nineMensMorris } from "./board/nine-mens-morris";
import { mastermind } from "./board/mastermind";
import { ludo } from "./board/ludo";
import { dotsAndBoxes } from "./board/dots-and-boxes";
import { go } from "./board/go";
import { pente } from "./board/pente";

import { nonogram } from "./casual/nonogram";
import { wordGroups } from "./casual/word-groups";
import { miniCrossword } from "./casual/mini-crossword";
import { hangman } from "./casual/hangman";
import { memoryMatch } from "./casual/memory-match";
import { fifteenPuzzle } from "./casual/fifteen-puzzle";
import { mahjongSolitaire } from "./casual/mahjong-solitaire";
import { farkle } from "./casual/farkle";

import { darts501 } from "./pub/darts-501";
import { tenPinBowling } from "./pub/ten-pin-bowling";
import { shuffleboard } from "./pub/shuffleboard";
import { carrom } from "./pub/carrom";

import { abalone } from "./board/abalone";
import { royalGameOfUr } from "./board/royal-game-of-ur";
import { santorini } from "./board/santorini";
import { palace } from "./cards/palace";
import { speed } from "./cards/speed";
import { scopa } from "./cards/scopa";
import { paiGowPoker } from "./casino/pai-gow-poker";
import { letItRide } from "./casino/let-it-ride";
import { sokoban } from "./casual/sokoban";
import { lightsOut } from "./casual/lights-out";
import { wordHunt } from "./casual/word-hunt";

type Props = GameBoardProps<ArcadeView, ArcadeAction & GameAction>;

function cabinet<S>(definition: VideoDefinition<S>) {
  return function TableBoard(props: Props) {
    return <VideoCabinet {...props} definition={definition} />;
  };
}

export const CribbageBoard = cabinet(cribbage);
export const EuchreBoard = cabinet(euchre);
export const GinRummyBoard = cabinet(ginRummy);
export const SpiderSolitaireBoard = cabinet(spiderSolitaire);
export const FreeCellBoard = cabinet(freecell);
export const PyramidSolitaireBoard = cabinet(pyramidSolitaire);
export const CanastaBoard = cabinet(canasta);
export const OldMaidBoard = cabinet(oldMaid);
export const GolfSolitaireBoard = cabinet(golfSolitaire);
export const TriPeaksBoard = cabinet(tripeaks);

export const RouletteBoard = cabinet(roulette);
export const CrapsBoard = cabinet(craps);
export const SlotsBoard = cabinet(slots);
export const KenoBoard = cabinet(keno);
export const ThreeCardPokerBoard = cabinet(threeCardPoker);
export const SicBoBoard = cabinet(sicBo);

export const UltimateTicTacToeBoard = cabinet(ultimateTicTacToe);
export const QuoridorBoard = cabinet(quoridor);
export const HexBoard = cabinet(hex);
export const NineMensMorrisBoard = cabinet(nineMensMorris);
export const MastermindBoard = cabinet(mastermind);
export const LudoBoard = cabinet(ludo);
export const DotsAndBoxesBoard = cabinet(dotsAndBoxes);
export const GoBoard = cabinet(go);
export const PenteBoard = cabinet(pente);

export const NonogramBoard = cabinet(nonogram);
export const WordGroupsBoard = cabinet(wordGroups);
export const MiniCrosswordBoard = cabinet(miniCrossword);
export const HangmanBoard = cabinet(hangman);
export const MemoryMatchBoard = cabinet(memoryMatch);
export const FifteenPuzzleBoard = cabinet(fifteenPuzzle);
export const MahjongSolitaireBoard = cabinet(mahjongSolitaire);
export const FarkleBoard = cabinet(farkle);

export const Darts501Board = cabinet(darts501);
export const TenPinBowlingBoard = cabinet(tenPinBowling);
export const ShuffleboardBoard = cabinet(shuffleboard);
export const CarromBoard = cabinet(carrom);

export const AbaloneBoard = cabinet(abalone);
export const RoyalGameOfUrBoard = cabinet(royalGameOfUr);
export const SantoriniBoard = cabinet(santorini);
export const PalaceBoard = cabinet(palace);
export const SpeedBoard = cabinet(speed);
export const ScopaBoard = cabinet(scopa);
export const PaiGowPokerBoard = cabinet(paiGowPoker);
export const LetItRideBoard = cabinet(letItRide);
export const SokobanBoard = cabinet(sokoban);
export const LightsOutBoard = cabinet(lightsOut);
export const WordHuntBoard = cabinet(wordHunt);
