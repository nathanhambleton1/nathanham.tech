import { createClient } from "@supabase/supabase-js";

// Drunkopoly's Supabase client. Player accounts are real Supabase Auth users,
// so this client keeps its session under its own storage key — separate from
// the site owner's session (src/lib/supabase.ts) so signing into a game never
// signs anyone into, or out of, the owner tools.
export const SUPABASE_URL = "https://kcyrvubzhsphpxfsewii.supabase.co";
// Publishable key: meant to be public, access is governed by row level security.
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_31191W8H9MpHoSAz_wJSYQ_lQAlg2iA";

export const drunkSupabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storageKey: "drunkopoly-auth",
    persistSession: true,
    autoRefreshToken: true,
    // Sessions come from the drunk-auth edge function, never from a link.
    detectSessionInUrl: false,
  },
});

export default drunkSupabase;
