import type { GameEvent, RoomSettings } from "./types";
import { playSound } from "./sound";

export function playSoundsForEvents(
  events: readonly GameEvent[],
  settings: RoomSettings
): void {
  if (!settings.soundEnabled || events.length === 0) return;
  const last = events[events.length - 1];
  if (events.some((e) => e.type === "game_over")) {
    playSound("win", true);
    return;
  }
  switch (last.type) {
    case "card_deal":
    case "card_draw":
    case "card_flip":
    case "card_play":
    case "card_move":
    case "shuffle":
      playSound("card", true);
      break;
    case "chip_bet":
    case "pot_award":
      playSound("chip", true);
      break;
    case "tile_draw":
    case "tile_discard":
    case "tile_claim":
    case "tile_meld":
      playSound("tile", true);
      break;
    case "piece_capture":
      playSound("capture", true);
      break;
    case "piece_move":
    case "piece_drop":
    case "piece_promote":
      playSound("piece", true);
      break;
    case "dice_roll":
      playSound("dice", true);
      break;
    case "book_made":
    case "check":
    case "round_end":
      playSound("tick", true);
      break;
  }
}
