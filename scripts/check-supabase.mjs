import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function check() {
  console.log("Checking Supabase connection...");
  const { data: user } = await supabase.auth.getUser();
  console.log("Auth check completed.");

  // Check digital_twins table
  const { data, error } = await supabase.from("digital_twins").select("*").limit(1);
  console.log("digital_twins table query result:", { data, error });
}

check();
