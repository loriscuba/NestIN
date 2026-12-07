import { useEffect, useState } from 'react';
import { supabase, useCloud } from './cloud';

/**
 * Preferenze del singolo utente (es. menu laterale aperto/chiuso, promemoria notifiche rimandato),
 * salvate su Supabase nella tabella user_prefs: ognuno legge e scrive solo le proprie.
 * Nel browser non si salva niente: senza accesso valgono solo finché la pagina resta aperta.
 */
let cache: Record<string, unknown> = {};
let loadedFor: string | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function load(userId: string) {
  if (loadedFor === userId) return;
  if (!loading) {
    loading = (async () => {
      const { data } = await supabase!.from('user_prefs').select('data').eq('user_id', userId).maybeSingle();
      cache = { ...((data?.data as Record<string, unknown>) ?? {}), ...cache };
      loadedFor = userId;
      emit();
    })().finally(() => { loading = null; });
  }
  await loading;
}

export function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const cloud = useCloud();
  const userId = (cloud.role === 'staff' || cloud.role === 'family') && supabase ? cloud.userId : undefined;
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  useEffect(() => {
    if (!userId) { if (loadedFor) { cache = {}; loadedFor = null; emit(); } return; }
    if (loadedFor !== userId) { cache = {}; void load(userId); }
  }, [userId]);
  const value = (key in cache ? cache[key] : fallback) as T;
  const set = (v: T) => {
    cache = { ...cache, [key]: v };
    emit();
    if (userId) void supabase!.from('user_prefs').upsert({ user_id: userId, data: cache, updated_at: new Date().toISOString() }).then(() => undefined);
  };
  return [value, set];
}

/** Legge una preferenza aspettando che quelle dell'utente siano arrivate da Supabase (fuori dai componenti). */
export async function readPref<T>(userId: string | undefined, key: string, fallback: T): Promise<T> {
  if (userId && supabase) await load(userId);
  return (key in cache ? cache[key] : fallback) as T;
}
