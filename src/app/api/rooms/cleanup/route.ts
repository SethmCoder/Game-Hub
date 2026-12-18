import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanupStaleRooms } from "@/lib/multiplayer/server";

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ skipped: true });
  await cleanupStaleRooms(admin);
  return NextResponse.json({ ok: true });
}

export const GET = handle;
export const POST = handle;
