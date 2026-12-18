import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseAdminConfigured } from "./config";

let adminClient: SupabaseClient | null = null;

/**
 * Server-only Supabase client authenticated with the service_role key.
 * Used exclusively inside Next.js Route Handlers to read/write private
 * `room_states` and enforce authoritative server-side game rules.
 */
export function createAdminClient(): SupabaseClient | null {
  if (!isSupabaseAdminConfigured()) return null;
  if (!adminClient) {
    adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return adminClient;
}
