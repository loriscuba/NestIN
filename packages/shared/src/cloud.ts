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
 *   le app lavorano come prima, con i dati di esempio in memoria (niente salvato nel browser).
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

/** Ruolo del personale nella scuola. */
export type StaffRole = 'admin' | 'teacher';
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { admin: 'Amministratore', teacher: 'Insegnante' };

export interface CloudState {
  role: CloudRole;
  /** Solo per il personale (role = staff) */
  staffRole?: StaffRole;
  /** Superuser (solo Loris): l'unico che accende e spegne i moduli dell'applicazione */
  superuser?: boolean;
  /** Password provvisoria: finché non la cambia, l'utente del personale non vede nessun dato */
  mustChangePassword?: boolean;
  name?: string;
  userId?: string;
  email?: string;
  /** Bambini della famiglia collegata (solo per role = family) */
  kidIds: number[];
  /** Messaggio se Supabase non risponde: si resta sui dati di esempio */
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
    const staff = await supabase.from('staff').select('role, active, name, is_superuser, must_change_password').eq('user_id', user.id).maybeSingle();
    if (staff.error) throw staff.error;
    if (staff.data && !staff.data.active) return set({ ...base, role: 'other', kidIds: [], error: 'Questo account è disattivato.' });
    if (staff.data) return set({ ...base, role: 'staff', staffRole: staff.data.role as StaffRole, superuser: staff.data.is_superuser === true, mustChangePassword: staff.data.must_change_password === true, name: staff.data.name || undefined, kidIds: [] });
    const kids = await supabase.from('kids').select('id');
    if (kids.error) throw kids.error;
    if (kids.data.length) return set({ ...base, role: 'family', kidIds: kids.data.map((k) => k.id as number) });
    set({ ...base, role: 'other', kidIds: [] });
  } catch {
    set({ role: 'local', kidIds: [], error: 'Supabase non risponde: riprova tra poco.' });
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

/** true se i dati vanno letti da Supabase (personale o famiglia collegati). */
export const isLive = (c: CloudState): boolean => c.role === 'staff' || c.role === 'family';
/** Amministratore collegato: l'unico che legge e scrive fatture, listino e dati di pagamento. */
export const isAdmin = (c: CloudState): boolean => c.role === 'staff' && c.staffRole === 'admin';

/** Utente del personale come lo vede l'Amministratore. */
export interface StaffUser { user_id: string; email: string | null; username: string | null; name: string; role: StaffRole; active: boolean; is_superuser?: boolean; must_change_password?: boolean; created_at: string }
export type StaffAction =
  | { action: 'list' }
  | { action: 'create'; email: string; username?: string; name: string; role: StaffRole }
  | { action: 'update'; userId: string; name?: string; username?: string; role?: StaffRole }
  | { action: 'setActive'; userId: string; active: boolean }
  | { action: 'resetPassword'; userId: string };

/**
 * Gestione utenti: passa dalla funzione "admin-users" sul server Supabase, che controlla che
 * chi chiama sia un Amministratore attivo e usa la chiave di servizio (mai nel browser).
 */
export async function staffAdmin(req: StaffAction): Promise<{ users?: StaffUser[]; password?: string; error?: string }> {
  if (!supabase) return { error: 'Collegamento a Supabase non configurato.' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-users', { body: req });
    if (error) {
      // Il messaggio in italiano della funzione è nel corpo della risposta.
      const ctx = (error as { context?: Response }).context;
      try { const j = ctx ? await ctx.json() : null; if (j?.error) return { error: j.error }; } catch { /* ignore */ }
      return { error: italian(error.message) };
    }
    return data;
  } catch (e) {
    return { error: italian(String(e)) };
  }
}

const italian = (msg: string): string =>
  /invalid login credentials/i.test(msg) ? 'Email o password non corrette.'
    : /should be different/i.test(msg) ? 'La nuova password deve essere diversa da quella provvisoria.'
    : /weak|pwned|leaked|compromised/i.test(msg) ? 'Password troppo debole o già finita in elenchi di password rubate: scegline un’altra.'
    : /fetch|network|failed to send/i.test(msg) ? 'Il server non risponde. Controlla la connessione e riprova.'
      : msg;

/**
 * Login con email (o, per il personale, nome utente) e password.
 * Il nome utente passa dalla funzione "username-login", che trova l'email lato server.
 * Restituisce un messaggio d'errore in italiano, oppure null.
 */
export async function signIn(login: string, password: string): Promise<string | null> {
  if (!supabase) return 'Collegamento a Supabase non configurato.';
  const id = login.trim();
  try {
    if (!id.includes('@')) {
      const { data, error } = await supabase.functions.invoke('username-login', { body: { username: id, password } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        try { const j = ctx ? await ctx.json() : null; if (j?.error) return j.error; } catch { /* ignore */ }
        return italian(error.message);
      }
      const s = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      return s.error ? italian(s.error.message) : null;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: id, password });
    return error ? italian(error.message) : null;
  } catch (e) {
    return italian(String(e));
  }
}

export async function signOut(): Promise<void> {
  try { await supabase?.auth.signOut(); } catch { /* ignore */ }
  await resolve();
}

/** Regola minima per le password del personale: almeno 10 caratteri, con lettere e numeri. Null se va bene. */
export function passwordRule(password: string): string | null {
  if (password.length < 10) return 'La password deve avere almeno 10 caratteri.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'La password deve contenere lettere e numeri.';
  return null;
}

/** Cambia la password dell'utente collegato (es. dopo la password provvisoria). */
export async function changePassword(password: string): Promise<string | null> {
  if (!supabase) return 'Collegamento a Supabase non configurato.';
  const rule = passwordRule(password);
  if (rule) return rule;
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

/** Messaggio d'errore in italiano scritto dalla funzione nel corpo della risposta. */
async function fnError(error: { message: string }): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  try { const j = ctx ? await ctx.json() : null; if (j?.error) return j.error; } catch { /* ignore */ }
  return italian(error.message);
}

/**
 * NestApp: accesso del genitore con il codice dato dalla scuola (es. "K7MQ-3XPA").
 * La funzione "family-code-login" collega il telefono alla famiglia e apre la sessione,
 * che resta salvata: il codice si scrive una volta sola. Restituisce un errore in italiano, oppure null.
 */
export async function signInWithCode(code: string): Promise<string | null> {
  if (!supabase) return 'Collegamento non configurato.';
  if (code.replace(/[^a-z0-9]/gi, '').length !== 8) return 'Il codice ha 8 caratteri, ad esempio K7MQ-3XPA.';
  try {
    const { data, error } = await supabase.functions.invoke('family-code-login', { body: { code } });
    if (error) return fnError(error);
    const s = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    return s.error ? italian(s.error.message) : null;
  } catch (e) {
    return italian(String(e));
  }
}

/** Codice NestApp di una famiglia, come lo vede l'Amministratore (il codice in chiaro solo appena generato). */
export interface FamilyCodeStatus { kidId: number; familyId: number | null; createdAt: string | null; lastUsedAt: string | null }

/** Amministratore: stato dei codici NestApp delle famiglie di questi bambini, o generazione di un codice nuovo. */
export async function familyCodes(
  req: { action: 'status'; kidIds: number[] } | { action: 'generate'; kidId: number }
): Promise<{ status?: FamilyCodeStatus[]; code?: string; error?: string }> {
  if (!supabase) return { error: 'Collegamento a Supabase non configurato.' };
  try {
    const { data, error } = await supabase.functions.invoke('family-code', { body: req });
    if (error) return { error: await fnError(error) };
    return data;
  } catch (e) {
    return { error: italian(String(e)) };
  }
}

/** true se il server Supabase risponde (una lettura senza login: torna vuota, ma senza errori). */
export async function pingCloud(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('school_settings').select('id').limit(1);
    return !error;
  } catch {
    return false;
  }
}
