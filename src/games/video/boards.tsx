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
import { skylineDefense } from "./games/skyline-defense";
import { artilleryDuel } from "./games/artillery-duel";
import { relicDepths } from "./games/relic-depths";
import { beatPulse } from "./games/beat-pulse";
import { echoKeys } from "./games/echo-keys";
import { deepCurrent } from "./games/deep-current";
import { meteorStorm } from "./games/meteor-storm";
import { targetGallery } from "./games/target-gallery";
import { gildedDrop } from "./games/gilded-drop";
import { lanternVale } from "./games/lantern-vale";
import { ringToss } from "./games/ring-toss";
import { clawCatch } from "./games/claw-catch";
import { hoopShot } from "./games/hoop-shot";
import { brassMaze } from "./games/brass-maze";
import { harborHaul } from "./games/harbor-haul";
import { gemBurrow } from "./games/gem-burrow";
import { vaultRun } from "./games/vault-run";
import { clockworkKeep } from "./games/clockwork-keep";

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
export function SkylineDefenseBoard(props: Props) {
  return <VideoCabinet {...props} definition={skylineDefense} />;
}
export function ArtilleryDuelBoard(props: Props) {
  return <VideoCabinet {...props} definition={artilleryDuel} />;
}
export function RelicDepthsBoard(props: Props) {
  return <VideoCabinet {...props} definition={relicDepths} />;
}
export function BeatPulseBoard(props: Props) {
  return <VideoCabinet {...props} definition={beatPulse} />;
}
export function EchoKeysBoard(props: Props) {
  return <VideoCabinet {...props} definition={echoKeys} />;
}
export function DeepCurrentBoard(props: Props) {
  return <VideoCabinet {...props} definition={deepCurrent} />;
}
export function MeteorStormBoard(props: Props) {
  return <VideoCabinet {...props} definition={meteorStorm} />;
}
export function TargetGalleryBoard(props: Props) {
  return <VideoCabinet {...props} definition={targetGallery} />;
}
export function GildedDropBoard(props: Props) {
  return <VideoCabinet {...props} definition={gildedDrop} />;
}
export function LanternValeBoard(props: Props) {
  return <VideoCabinet {...props} definition={lanternVale} />;
}
export function RingTossBoard(props: Props) {
  return <VideoCabinet {...props} definition={ringToss} />;
}
export function ClawCatchBoard(props: Props) {
  return <VideoCabinet {...props} definition={clawCatch} />;
}
export function HoopShotBoard(props: Props) {
  return <VideoCabinet {...props} definition={hoopShot} />;
}
export function BrassMazeBoard(props: Props) {
  return <VideoCabinet {...props} definition={brassMaze} />;
}
export function HarborHaulBoard(props: Props) {
  return <VideoCabinet {...props} definition={harborHaul} />;
}
export function GemBurrowBoard(props: Props) {
  return <VideoCabinet {...props} definition={gemBurrow} />;
}
export function VaultRunBoard(props: Props) {
  return <VideoCabinet {...props} definition={vaultRun} />;
}
export function ClockworkKeepBoard(props: Props) {
  return <VideoCabinet {...props} definition={clockworkKeep} />;
}
