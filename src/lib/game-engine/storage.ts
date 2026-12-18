import {
  DEFAULT_ROOM_SETTINGS,
  type AIDifficulty,
  type GameMode,
  type GameSlug,
  type RoomSettings,
  type SeatConfig,
} from "./types";

export interface SavedLocalGame {
  id: string;
  slug: GameSlug;
  mode: Extract<GameMode, "single" | "local">;
  players: SeatConfig[];
  config: Record<string, unknown>;
  difficulty: AIDifficulty;
  state: unknown;
  statusText: string;
  updatedAt: string;
  startedAt: string;
}

export interface LocalGameRecord {
  id: string;
  slug: GameSlug;
  mode: GameMode;
  outcome: "win" | "loss" | "draw";
  summary: string;
  durationSeconds: number;
  finishedAt: string;
}

const SAVES_KEY = "parlor_saved_games_v1";
const RECENT_KEY = "parlor_recent_slugs_v1";
const SETTINGS_KEY = "parlor_room_settings_v1";
const HISTORY_KEY = "parlor_local_history_v1";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function loadSavedGames(): SavedLocalGame[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedLocalGame[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getSavedGame(id: string): SavedLocalGame | null {
  return loadSavedGames().find((g) => g.id === id) ?? null;
}

export function upsertSavedGame(save: SavedLocalGame): void {
  if (!isBrowser()) return;
  try {
    const list = loadSavedGames().filter((g) => g.id !== save.id);
    list.unshift(save);
    window.localStorage.setItem(SAVES_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // ignore quota errors
  }
}

export function deleteSavedGame(id: string): void {
  if (!isBrowser()) return;
  try {
    const list = loadSavedGames().filter((g) => g.id !== id);
    window.localStorage.setItem(SAVES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadRecentSlugs(): GameSlug[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as GameSlug[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentSlug(slug: GameSlug): void {
  if (!isBrowser()) return;
  try {
    const list = loadRecentSlugs().filter((s) => s !== slug);
    list.unshift(slug);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // ignore
  }
}

export function loadRoomSettings(): RoomSettings {
  if (!isBrowser()) return DEFAULT_ROOM_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_ROOM_SETTINGS;
    return { ...DEFAULT_ROOM_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_ROOM_SETTINGS;
  }
}

export function saveRoomSettings(settings: RoomSettings): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadLocalHistory(): LocalGameRecord[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalGameRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendLocalHistory(record: LocalGameRecord): void {
  if (!isBrowser()) return;
  try {
    const list = [record, ...loadLocalHistory()].slice(0, 50);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}
