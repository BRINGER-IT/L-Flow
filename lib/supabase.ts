import { createClient } from "@supabase/supabase-js";

function cleanEnv(key: string): string {
  let val = process.env[key] ?? "";
  while (val.length > 0 && val.charCodeAt(0) === 65279) val = val.slice(1);
  return val.trim();
}

export const supabaseAdmin = createClient(
  cleanEnv("NEXT_PUBLIC_SUPABASE_URL"),
  cleanEnv("SUPABASE_SERVICE_ROLE_KEY"),
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);
