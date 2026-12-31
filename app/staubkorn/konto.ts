import type { AuthError } from '@supabase/supabase-js';
import type { Json } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import type { AccountPort, Refusal } from './spiel/staubkorn.js';

const refusal = (e: AuthError): Refusal => {
  switch (e.code) {
    case 'invalid_credentials': return 'login';
    case 'user_already_exists':
    case 'email_exists': return 'exists';
    case 'weak_password': return 'weak';
    case 'email_not_confirmed': return 'unconfirmed';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit': return 'limit';
    case 'validation_failed':
    case 'email_address_invalid': return 'login';
    default: return 'net';
  }
};

/** Nur so viel, dass man das eigene Konto erkennt: Der Name steht im Spiel und landet sonst auf Bildschirmfotos und in Streams */
const kurz = (email: string) => email.replace(/^(.)[^@]*/, '$1…');

/** Das Konto der Website als Anschluss für das Spiel. Ohne Supabase-Schlüssel gibt es keins, das Spiel speichert dann nur auf dem Gerät. */
export function konto(): AccountPort | undefined {
  if (!supabase) return undefined;
  const { auth } = supabase, saves = () => supabase!.from('staubkorn_saves');
  return {
    forgot: '/login',
    async user() {
      // Liest die Sitzung aus dem Cookie. Ob sie gilt, prüft die Datenbank bei jedem Zugriff selbst (RLS)
      const { data: { session }, error } = await auth.getSession();
      if (error) throw error;
      return session && { id: session.user.id, name: session.user.email ? kurz(session.user.email) : 'HORIZON' };
    },
    async signIn(email, password) {
      const { error } = await auth.signInWithPassword({ email, password });
      return error && refusal(error);
    },
    async signUp(email, password) {
      const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + window.location.pathname } });
      if (error) return refusal(error);
      // Supabase verrät hier nicht, dass es das Konto schon gibt, es fehlt nur die Anmeldeart
      if (data.user && !data.user.identities?.length) return 'exists';
      return data.session ? null : 'mail';
    },
    async signOut() {
      // Nur dieses Gerät abmelden
      await auth.signOut({ scope: 'local' });
    },
    async load(user) {
      const { data, error } = await saves().select('rev, save').eq('user_id', user).maybeSingle();
      if (error) throw error;
      return data;
    },
    async store(user, save, rev, backup) {
      const row = { save: save as Json, ...(backup !== undefined && { backup: backup as Json }) };
      if (rev === null) {
        const { data, error } = await saves().insert({ user_id: user, ...row }).select('rev').single();
        // 23505: Ein anderes Gerät hat gerade angelegt
        if (error?.code === '23505') return null;
        if (error) throw error;
        return data.rev;
      }
      const { data, error } = await saves().update(row).eq('user_id', user).eq('rev', rev).select('rev').maybeSingle();
      if (error) throw error;
      return data?.rev ?? null;
    },
  };
}
