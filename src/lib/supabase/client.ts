import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

let supabaseClient: SupabaseClient | null = null;

export function createClient(): SupabaseClient {
  if (supabaseClient) return supabaseClient;

  const { url, anonKey } = getSupabaseConfig();
  supabaseClient = createBrowserClient(url, anonKey);

  return supabaseClient;
}
