import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSanitizedRoomPayload,
  recordFinishedMultiplayerGame,
  requireAuthenticatedContext,
  runPendingAITurns,
  seatIdForPlayer,
  toSeatConfigs,
  type LoggedEvent,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";
import { isValidGameSlug } from "@/games/metadata";
import { getGameEngine } from "@/games/registry";
import type { GameAction } from "@/lib/game-engine/types";

const MoveSchema = z.object({
  action: z.object({ type: z.string() }).passthrough(),
  expectedVersion: z.number().int().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const { roomId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = MoveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action payload." }, { status: 400 });
  }

  const { data: roomData } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room || room.status !== "playing") {
    return NextResponse.json({ error: "Room is not actively playing." }, { status: 409 });
  }
  if (!isValidGameSlug(room.game_slug)) {
    return NextResponse.json({ error: "Unsupported game." }, { status: 400 });
  }

  const engine = getGameEngine(room.game_slug);
  if (!engine) {
    return NextResponse.json({ error: "Engine unavailable." }, { status: 500 });
  }

  const { data: playerRows } = await ctx.admin
    .from("room_players")
    .select("*")
    .eq("room_id", roomId)
    .order("seat_index", { ascending: true });
  const players = (playerRows ?? []) as RoomPlayerRow[];
  const myRow = players.find((p) => p.user_id === ctx.userId && p.status !== "left");
  if (!myRow) {
    return NextResponse.json({ error: "You are not seated in this room." }, { status: 403 });
  }
  const actorId = seatIdForPlayer(myRow);

  const { data: stateRow } = await ctx.admin
    .from("room_states")
    .select("state, event_log, version")
    .eq("room_id", roomId)
    .single();
  if (!stateRow) {
    return NextResponse.json({ error: "Game state missing." }, { status: 500 });
  }

  const currentVersion: number = stateRow.version;
  if (
    parsed.data.expectedVersion !== undefined &&
    parsed.data.expectedVersion !== currentVersion
  ) {
    const fresh = await buildSanitizedRoomPayload(
      ctx.admin,
      room,
      players,
      ctx.userId,
      parsed.data.expectedVersion
    );
    return NextResponse.json(
      { error: "State out of sync. Refreshed.", ...fresh },
      { status: 409 }
    );
  }

  const activeIds = engine.getActivePlayerIds(stateRow.state);
  if (!activeIds.includes(actorId)) {
    return NextResponse.json({ error: "It is not your turn." }, { status: 403 });
  }

  const action = parsed.data.action as GameAction;
  const validation = engine.validateAction(stateRow.state, actorId, action);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.reason }, { status: 400 });
  }

  const applied = engine.applyAction(stateRow.state, actorId, action);
  let nextState = applied.state;
  let nextVersion = currentVersion + 1;
  const newEvents: LoggedEvent[] = applied.events.map((ev) => ({
    ...ev,
    version: nextVersion,
  }));

  // Execute any queued AI turns on the server (using strictly sanitized AI views)
  const seats = toSeatConfigs(players);
  const aiRun = await runPendingAITurns(
    room.game_slug,
    nextState,
    seats,
    nextVersion
  );
  nextState = aiRun.state;
  nextVersion = aiRun.nextVersion;
  newEvents.push(...aiRun.events);

  const existingLog = Array.isArray(stateRow.event_log)
    ? (stateRow.event_log as LoggedEvent[])
    : [];
  const trimmedLog = [...existingLog, ...newEvents].slice(-120);

  // Optimistic concurrency update
  const { data: updatedRows, error: updateErr } = await ctx.admin
    .from("room_states")
    .update({
      state: nextState,
      event_log: trimmedLog,
      version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("room_id", roomId)
    .eq("version", currentVersion)
    .select("version");

  if (updateErr || !updatedRows || updatedRows.length === 0) {
    return NextResponse.json(
      { error: "Concurrent move detected. Please retry." },
      { status: 409 }
    );
  }

  const result = engine.getResult(nextState);
  const nextStatus = result ? "finished" : "playing";

  await ctx.admin
    .from("rooms")
    .update({
      version: nextVersion,
      status: nextStatus,
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", roomId);

  if (result) {
    await recordFinishedMultiplayerGame(ctx.admin, room, players, result);
  }

  const updatedRoom: RoomRow = { ...room, version: nextVersion, status: nextStatus };
  const payload = await buildSanitizedRoomPayload(
    ctx.admin,
    updatedRoom,
    players,
    ctx.userId,
    currentVersion
  );
  return NextResponse.json(payload);
}
