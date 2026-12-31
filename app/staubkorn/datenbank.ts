import 'server-only';
import { createClient } from '@supabase/supabase-js';

/** Datenbank ohne Anmeldung: Strichliste und Rückmeldungen sollen nicht wissen, wer spielt. null = keine Schlüssel */
export function datenbank() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
