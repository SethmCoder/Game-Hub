import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGameAI, getGameEngine } from "@/games/registry";
import { isValidGameSlug } from "@/games/metadata";
import type {
  AIDifficulty,
  GameAction,
  GameEvent,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export interface RoomRow {
  id: string;
  code: string;
  game_slug: string;
  host_id: string;
  visibility: "private" | "public";
  status: "waiting" | "playing" | "finished" | "abandoned";
  config: Record<string, unknown>;
  max_players: number;
  version: number;
  last_activity_at: string;
  created_at: string;
}

export interface RoomPlayerRow {
  id: string;
  room_id: string;
  seat_index: number;
  user_id: string | null;
  is_ai: boolean;
  ai_difficulty: AIDifficulty | null;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  status: "connected" | "disconnected" | "left";
  last_seen_at: string;
  joined_at: string;
}

export interface LoggedEvent extends GameEvent {
  version: number;
}

export function seatIdForPlayer(row: RoomPlayerRow): string {
  return row.is_ai ? row.id : row.user_id ?? row.id;
}

export function toSeatConfigs(rows: RoomPlayerRow[]): SeatConfig[] {
  return rows
    .filter((r) => r.status !== "left")
    .sort((a, b) => a.seat_index - b.seat_index)
    .map((r) => ({
      id: seatIdForPlayer(r),
      name: r.display_name,
      seatIndex: r.seat_index,
      avatarUrl: r.avatar_url,
      avatarColor: r.avatar_color,
      isAI: r.is_ai,
      aiDifficulty: r.ai_difficulty ?? undefined,
    }));
}

export async function requireAuthenticatedContext(): Promise<
  | {
      ok: true;
      userId: string;
      profile: {
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        avatar_color: string;
      };
      admin: SupabaseClient;
    }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createServerSupabaseClient();
  const admin = createAdminClient();
  if (!supabase || !admin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase multiplayer is not configured on this server." },
        { status: 503 }
      ),
    };
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
  }

  let { data: profile } = await admin
    .from("profiles")
    .select("id, username, display_name, avatar_url, avatar_color")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    const fallbackName =
      (user.email ? user.email.split("@")[0] : "player").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 18) ||
      "player";
    const { data: created } = await admin
      .from("profiles")
      .upsert({
        id: user.id,
        username: `${fallbackName.toLowerCase()}_${user.id.slice(0, 4)}`,
        display_name: fallbackName,
        avatar_color: "#047857",
      })
      .select("id, username, display_name, avatar_url, avatar_color")
      .single();
    profile = created;
  }

  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Could not load user profile." }, { status: 500 }),
    };
  }

  return { ok: true, userId: user.id, profile, admin };
}

export async function cleanupStaleRooms(admin: SupabaseClient): Promise<void> {
  const waitingCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const playingCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  await Promise.all([
    admin
      .from("rooms")
      .update({ status: "abandoned" })
      .eq("status", "waiting")
      .lt("last_activity_at", waitingCutoff),
    admin
      .from("rooms")
      .update({ status: "abandoned" })
      .eq("status", "playing")
      .lt("last_activity_at", playingCutoff),
  ]);
}

export async function runPendingAITurns(
  gameSlug: string,
  initialState: unknown,
  seats: SeatConfig[],
  baseVersion: number
): Promise<{ state: unknown; events: LoggedEvent[]; nextVersion: number }> {
  if (!isValidGameSlug(gameSlug)) {
    return { state: initialState, events: [], nextVersion: baseVersion };
  }
  const engine = getGameEngine(gameSlug);
  const ai = getGameAI(gameSlug);
  if (!engine || !ai) {
    return { state: initialState, events: [], nextVersion: baseVersion };
  }

  let state = initialState;
  const collected: LoggedEvent[] = [];
  let version = baseVersion;

  for (let step = 0; step < 24; step++) {
    if (engine.getResult(state)) break;
    const activeIds = engine.getActivePlayerIds(state);
    const aiActorId = activeIds.find((id) => seats.find((s) => s.id === id)?.isAI);
    if (!aiActorId) break;

    const humanAlsoActive = activeIds.some((id) => !seats.find((s) => s.id === id)?.isAI);
    const preview = engine.sanitizeState(state, aiActorId);
    if (
      humanAlsoActive &&
      (preview.phase === "showdown" || preview.phase === "payout" || preview.phase === "round_end")
    ) {
      break;
    }

    const aiSeat = seats.find((s) => s.id === aiActorId)!;
    const legal = engine.getLegalActions(state, aiActorId);
    if (legal.length === 0) break;

    const chosen: GameAction = await ai.chooseAction(
      preview,
      aiActorId,
      aiSeat.aiDifficulty ?? "medium",
      legal
    );
    const check = engine.validateAction(state, aiActorId, chosen);
    if (!check.valid) break;

    const applied = engine.applyAction(state, aiActorId, chosen);
    state = applied.state;
    version += 1;
    for (const ev of applied.events) {
      collected.push({ ...ev, version });
    }
  }

  return { state, events: collected, nextVersion: version };
}

export async function recordFinishedMultiplayerGame(
  admin: SupabaseClient,
  room: RoomRow,
  players: RoomPlayerRow[],
  result: GameResult
): Promise<void> {
  const activePlayers = players.filter((p) => p.status !== "left");
  const humanPlayers = activePlayers.filter((p) => !p.is_ai && p.user_id);
  const participantIds = humanPlayers.map((p) => p.user_id!);
  const winnerIds = humanPlayers
    .filter((p) => result.winners.includes(seatIdForPlayer(p)))
    .map((p) => p.user_id!);

  const durationSeconds = Math.max(
    1,
    Math.round((Date.now() - new Date(room.created_at).getTime()) / 1000)
  );

  await admin.from("game_history").insert({
    room_id: room.id,
    game_slug: room.game_slug,
    mode: room.visibility,
    winner_ids: winnerIds,
    participant_ids: participantIds,
    participants: activePlayers.map((p) => ({
      id: seatIdForPlayer(p),
      name: p.display_name,
      isAI: p.is_ai,
    })),
    scores: result.scores,
    is_draw: result.isDraw,
    summary: result.summary,
    duration_seconds: durationSeconds,
  });

  await Promise.all(
    humanPlayers.map((p) => {
      const sid = seatIdForPlayer(p);
      const isWin = !result.isDraw && result.winners.includes(sid);
      const isDraw = result.isDraw;
      return admin.rpc("increment_player_stat", {
        p_user_id: p.user_id!,
        p_game_slug: room.game_slug,
        p_win: isWin ? 1 : 0,
        p_loss: !isWin && !isDraw ? 1 : 0,
        p_draw: isDraw ? 1 : 0,
      });
    })
  );
}

export async function buildSanitizedRoomPayload(
  admin: SupabaseClient,
  room: RoomRow,
  players: RoomPlayerRow[],
  userId: string,
  sinceVersion = 0
) {
  const myRow = players.find((p) => p.user_id === userId && p.status !== "left") ?? null;
  const mySeatId = myRow ? seatIdForPlayer(myRow) : null;

  let view = null;
  let legalActions: GameAction[] = [];
  let events: GameEvent[] = [];
  let stateVersion = room.version;

  if (
    (room.status === "playing" || room.status === "finished") &&
    isValidGameSlug(room.game_slug)
  ) {
    const engine = getGameEngine(room.game_slug);
    const { data: stateRow } = await admin
      .from("room_states")
      .select("state, event_log, version")
      .eq("room_id", room.id)
      .maybeSingle();

    if (engine && stateRow) {
      stateVersion = stateRow.version;
      view = engine.sanitizeState(stateRow.state, mySeatId);
      const activeIds = engine.getActivePlayerIds(stateRow.state);
      if (mySeatId && activeIds.includes(mySeatId) && !engine.getResult(stateRow.state)) {
        legalActions = engine.getLegalActions(stateRow.state, mySeatId);
      }
      const rawLog = Array.isArray(stateRow.event_log)
        ? (stateRow.event_log as LoggedEvent[])
        : [];
      events = rawLog
        .filter((e) => e.version > sinceVersion)
        .map((e) => (engine.sanitizeEvent ? engine.sanitizeEvent(e, mySeatId) : e));
    }
  }

  return {
    room,
    players: players.filter((p) => p.status !== "left"),
    mySeatId,
    isHost: room.host_id === userId,
    version: stateVersion,
    view,
    legalActions,
    events,
  };
}
