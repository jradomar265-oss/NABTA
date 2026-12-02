import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseServerConfig } from "@/lib/supabase/env";

/**
 * Server-only client for school provisioning. The service-role key never
 * reaches browser code, responses, logs, or model context.
 */
export function createSchoolProvisioningClient(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("School provisioning is server-only.");
  }
  const config = getSupabaseServerConfig();
  return createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
