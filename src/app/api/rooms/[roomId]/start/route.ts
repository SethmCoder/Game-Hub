import { NextResponse } from "next/server";
import {
  buildSanitizedRoomPayload,
  requireAuthenticatedContext,
  runPendingAITurns,
  toSeatConfigs,
  type LoggedEvent,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";
import { getGameMeta, isValidGameSlug } from "@/games/metadata";
import { getGameEngine } from "@/games/registry";
import { randomSeed } from "@/lib/game-engine/rng";
import { AVATAR_COLORS } from "@/lib/utils";

const BOT_NAMES = ["Arthur", "Clara", "Julian", "Margot", "Victor", "Nora"];

export async function POST(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const { roomId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    fillWithAI?: boolean;
    aiDifficulty?: "easy" | "medium" | "hard";
  };

  const { data: roomData } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }
  if (room.host_id !== ctx.userId) {
    return NextResponse.json({ error: "Only the host can start the game." }, { status: 403 });
  }
  if (room.status !== "waiting" && room.status !== "finished") {
    return NextResponse.json({ error: "Game is already running." }, { status: 409 });
  }
  if (!isValidGameSlug(room.game_slug)) {
    return NextResponse.json({ error: "Invalid game." }, { status: 400 });
  }

  const meta = getGameMeta(room.game_slug)!;
  const engine = getGameEngine(room.game_slug)!;

  const { data: pRows } = await ctx.admin
    .from("room_players")
    .select("*")
    .eq("room_id", roomId)
    .order("seat_index", { ascending: true });
  let players = ((pRows ?? []) as RoomPlayerRow[]).filter((p) => p.status !== "left");

  if (body.fillWithAI && players.length < room.max_players) {
    const taken = new Set(players.map((p) => p.seat_index));
    const difficulty = body.aiDifficulty ?? "medium";
    const toInsert = [];
    let botIdx = 0;
    for (let i = players.length; i < room.max_players; i++) {
      let seat = 0;
      while (taken.has(seat)) seat++;
      taken.add(seat);
      toInsert.push({
        room_id: roomId,
        seat_index: seat,
        user_id: null,
        is_ai: true,
        ai_difficulty: difficulty,
        display_name: `${BOT_NAMES[botIdx % BOT_NAMES.length]} (AI)`,
        avatar_color: AVATAR_COLORS[(seat + 2) % AVATAR_COLORS.length],
        status: "connected",
      });
      botIdx++;
    }
    if (toInsert.length > 0) {
      await ctx.admin.from("room_players").insert(toInsert);
      const { data: refreshed } = await ctx.admin
        .from("room_players")
        .select("*")
        .eq("room_id", roomId)
        .neq("status", "left")
        .order("seat_index", { ascending: true });
      players = (refreshed ?? []) as RoomPlayerRow[];
    }
  }

  if (players.length < meta.minPlayers) {
    return NextResponse.json(
      { error: `Need at least ${meta.minPlayers} players to start ${meta.name}.` },
      { status: 400 }
    );
  }

  const seats = toSeatConfigs(players);
  const init = engine.createInitialState(seats, room.config, randomSeed());
  let state = init.state;
  let version = room.version + 1;
  const events: LoggedEvent[] = init.events.map((e) => ({ ...e, version }));

  const aiRun = await runPendingAITurns(room.game_slug, state, seats, version);
  state = aiRun.state;
  version = aiRun.nextVersion;
  events.push(...aiRun.events);

  const { error: stateErr } = await ctx.admin.from("room_states").upsert({
    room_id: roomId,
    state,
    event_log: events.slice(-120),
    version,
    updated_at: new Date().toISOString(),
  });

  if (stateErr) {
    return NextResponse.json({ error: "Failed to initialize game state." }, { status: 500 });
  }

  await ctx.admin
    .from("rooms")
    .update({
      status: "playing",
      version,
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", roomId);

  const updatedRoom: RoomRow = { ...room, status: "playing", version };
  const payload = await buildSanitizedRoomPayload(ctx.admin, updatedRoom, players, ctx.userId, 0);
  return NextResponse.json(payload);
}
