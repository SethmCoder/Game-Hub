"use client";

import type { ArcadeAction, ArcadeView } from "@/lib/game-engine/arcade";
import type { GameAction, GameBoardProps } from "@/lib/game-engine/types";
import { VideoCabinet } from "./VideoCabinet";
import { mesaRunner } from "./games/mesa-runner";
import { cloudHopper } from "./games/cloud-hopper";
import { jetstream } from "./games/jetstream";
import { riverCrossing } from "./games/river-crossing";
import { towerStack } from "./games/tower-stack";
import { bubblePop } from "./games/bubble-pop";
import { ridgeGlider } from "./games/ridge-glider";
import { moonfall } from "./games/moonfall";
import { neonCircuit } from "./games/neon-circuit";
import { starTunnel } from "./games/star-tunnel";
import { sliceFrenzy } from "./games/slice-frenzy";
import { spiralDrop } from "./games/spiral-drop";
import { platformQuest } from "./games/platform-quest";
import { caveClimber } from "./games/cave-climber";
import { frostRun } from "./games/frost-run";
import { gardenDefense } from "./games/garden-defense";

type Props = GameBoardProps<ArcadeView, ArcadeAction & GameAction>;

export function MesaRunnerBoard(props: Props) {
  return <VideoCabinet {...props} definition={mesaRunner} />;
}
export function CloudHopperBoard(props: Props) {
  return <VideoCabinet {...props} definition={cloudHopper} />;
}
export function JetstreamBoard(props: Props) {
  return <VideoCabinet {...props} definition={jetstream} />;
}
export function RiverCrossingBoard(props: Props) {
  return <VideoCabinet {...props} definition={riverCrossing} />;
}
export function TowerStackBoard(props: Props) {
  return <VideoCabinet {...props} definition={towerStack} />;
}
export function BubblePopBoard(props: Props) {
  return <VideoCabinet {...props} definition={bubblePop} />;
}
export function RidgeGliderBoard(props: Props) {
  return <VideoCabinet {...props} definition={ridgeGlider} />;
}
export function MoonfallBoard(props: Props) {
  return <VideoCabinet {...props} definition={moonfall} />;
}
export function NeonCircuitBoard(props: Props) {
  return <VideoCabinet {...props} definition={neonCircuit} />;
}
export function StarTunnelBoard(props: Props) {
  return <VideoCabinet {...props} definition={starTunnel} />;
}
export function SliceFrenzyBoard(props: Props) {
  return <VideoCabinet {...props} definition={sliceFrenzy} />;
}
export function SpiralDropBoard(props: Props) {
  return <VideoCabinet {...props} definition={spiralDrop} />;
}
export function PlatformQuestBoard(props: Props) {
  return <VideoCabinet {...props} definition={platformQuest} />;
}
export function CaveClimberBoard(props: Props) {
  return <VideoCabinet {...props} definition={caveClimber} />;
}
export function FrostRunBoard(props: Props) {
  return <VideoCabinet {...props} definition={frostRun} />;
}
export function GardenDefenseBoard(props: Props) {
  return <VideoCabinet {...props} definition={gardenDefense} />;
}
