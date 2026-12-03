import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';

/**
 * Collegamento a Supabase (progetto "NestIN", regione eu-west-1).
 *
 * Indirizzo e chiave pubblica (publishable) arrivano dalle variabili VITE_SUPABASE_URL e
 * VITE_SUPABASE_KEY: in locale dal file .env.local (non nel repo), su GitHub Pages dalle
 * variabili del repository. Mai la chiave service_role. Chi può leggere o scrivere cosa
 * lo decidono le regole RLS nel database (vedi supabase/migrations):
 * - gestore (tabella staff): legge e scrive tutto;
 * - famiglia: legge solo i propri figli e le proprie fatture;
 * - senza login: niente. In quel caso (o se Supabase non risponde, o mancano le variabili)
 *   le app lavorano come prima, con i dati di esempio e il localStorage del browser.
 */
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined)?.trim();

export const supabase: SupabaseClient | null = (() => {
  if (!URL || !KEY) return null;
  try {
    return createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'nestin.auth.v1' }
    });
  } catch {
    return null;
  }
})();

/** Il collegamento è configurato (variabili presenti). */
export const cloudConfigured = !!supabase;

/**
 * - local: nessun login (o Supabase non raggiungibile) → comportamento di prima
 * - staff: gestore, legge e scrive su Supabase
 * - family: genitore, legge le proprie fatture
 * - other: login riuscito ma l'account non è né gestore né famiglia
 */
export type CloudRole = 'loading' | 'local' | 'staff' | 'family' | 'other';

export interface CloudState {
  role: CloudRole;
  userId?: string;
  email?: string;
  /** Bambini della famiglia collegata (solo per role = family) */
  kidIds: number[];
  /** Messaggio se Supabase non risponde: si resta sui dati del browser */
  error?: string;
}

let state: CloudState = { role: supabase ? 'loading' : 'local', kidIds: [] };
const listeners = new Set<() => void>();
const set = (s: CloudState) => { state = s; listeners.forEach((l) => l()); };

async function resolve(): Promise<void> {
  if (!supabase) return set({ role: 'local', kidIds: [] });
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return set({ role: 'local', kidIds: [] });
    const base = { userId: user.id, email: user.email ?? undefined };
    const staff = await supabase.from('staff').select('user_id').eq('user_id', user.id).maybeSingle();
    if (staff.error) throw staff.error;
    if (staff.data) return set({ ...base, role: 'staff', kidIds: [] });
    const kids = await supabase.from('kids').select('id');
    if (kids.error) throw kids.error;
    if (kids.data.length) return set({ ...base, role: 'family', kidIds: kids.data.map((k) => k.id as number) });
    set({ ...base, role: 'other', kidIds: [] });
  } catch {
    set({ role: 'local', kidIds: [], error: 'Supabase non risponde: uso i dati salvati in questo browser.' });
  }
}

if (supabase) {
  void resolve();
  // Le chiamate a Supabase dentro il callback vanno rimandate (consiglio della libreria).
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') setTimeout(() => void resolve(), 0);
  });
}

export function useCloud(): CloudState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
}

/** true se i dati vanno letti da Supabase (gestore o famiglia collegati). */
export const isLive = (c: CloudState): boolean => c.role === 'staff' || c.role === 'family';

const italian = (msg: string): string =>
  /invalid login credentials/i.test(msg) ? 'Email o password non corrette.'
    : /fetch|network/i.test(msg) ? 'Supabase non risponde. Controlla la connessione.'
      : msg;

/** Login con email e password. Restituisce un messaggio d'errore in italiano, oppure null. */
export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return 'Collegamento a Supabase non configurato.';
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? italian(error.message) : null;
  } catch (e) {
    return italian(String(e));
  }
}

export async function signOut(): Promise<void> {
  try { await supabase?.auth.signOut(); } catch { /* ignore */ }
  await resolve();
}

/** Cambia la password dell'utente collegato (es. dopo la password provvisoria). */
export async function changePassword(password: string): Promise<string | null> {
  if (!supabase) return 'Collegamento a Supabase non configurato.';
  if (password.length < 8) return 'La password deve avere almeno 8 caratteri.';
  try {
    const { error } = await supabase.auth.updateUser({ password });
    return error ? italian(error.message) : null;
  } catch (e) {
    return italian(String(e));
  }
}

/** Richiama `onChange` ogni volta che cambia una delle tabelle indicate (tempo reale, con le stesse regole RLS). */
export function subscribeTables(name: string, tables: string[], onChange: () => void): () => void {
  if (!supabase) return () => {};
  const sb = supabase;
  let ch = sb.channel(`${name}-${Math.random().toString(36).slice(2)}`);
  for (const table of tables) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, onChange);
  ch.subscribe();
  return () => { void sb.removeChannel(ch); };
}
