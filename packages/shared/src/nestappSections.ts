import { useCallback, useEffect, useState } from 'react';
import { subscribeTables, supabase, useCloud } from './cloud';

/**
 * Sezioni dell'app genitori (NestApp) che l'Amministratore mostra o nasconde da NestIN → Permessi.
 * Salvate su Supabase (tabella nestapp_sections). Valgono anche nel database: con una sezione nascosta
 * le famiglie non possono leggerne i dati (regole RLS con private.family_section).
 * Se il superuser spegne il modulo collegato, la sezione sparisce comunque.
 */
export type NestAppSectionKey = 'colloqui' | 'oggi' | 'menu' | 'avvisi' | 'rette';

export interface NestAppSection { key: NestAppSectionKey; label: string; module: string; why: string }
export const NESTAPP_SECTIONS: NestAppSection[] = [
  { key: 'colloqui', label: 'Colloqui', module: 'colloqui', why: 'I genitori prenotano e annullano i colloqui con le maestre.' },
  { key: 'oggi', label: 'Oggi', module: 'diario', why: 'Presenza, diario della giornata e segnalazione delle assenze.' },
  { key: 'menu', label: 'Menù', module: 'pasti', why: 'Il menù della settimana.' },
  { key: 'avvisi', label: 'Avvisi', module: 'comunicazioni', why: 'Le comunicazioni della scuola, con eventuale risposta.' },
  { key: 'rette', label: 'Rette', module: 'rette', why: 'Fatture e stato dei pagamenti della famiglia.' }
];

/** Alla partenza è visibile solo Colloqui (decisione del 4 dicembre 2026). */
export const DEFAULT_NESTAPP_VISIBLE: Record<NestAppSectionKey, boolean> = { colloqui: true, oggi: false, menu: false, avvisi: false, rette: false };

export function useNestAppSections() {
  const cloud = useCloud();
  const live = !!supabase && (cloud.role === 'staff' || cloud.role === 'family');
  const [visible, setVis] = useState<Record<NestAppSectionKey, boolean>>(DEFAULT_NESTAPP_VISIBLE);

  useEffect(() => {
    if (!live) { setVis(DEFAULT_NESTAPP_VISIBLE); return; }
    let alive = true;
    const load = async () => {
      const { data } = await supabase!.from('nestapp_sections').select('key, visible');
      if (alive && data) {
        // Sezioni non presenti nella tabella = nascoste.
        const next = Object.fromEntries(NESTAPP_SECTIONS.map((s) => [s.key, false])) as Record<NestAppSectionKey, boolean>;
        for (const r of data) next[r.key as NestAppSectionKey] = r.visible === true;
        setVis(next);
      }
    };
    void load();
    const stop = subscribeTables('nestapp-sections', ['nestapp_sections'], () => void load());
    return () => { alive = false; stop(); };
  }, [live, cloud.userId]);

  /** Solo l'Amministratore (lo impone anche il database). Restituisce un errore in italiano, oppure null. */
  const setVisible = useCallback(async (key: NestAppSectionKey, on: boolean): Promise<string | null> => {
    setVis((v) => ({ ...v, [key]: on }));
    if (!live) return null;
    const { data, error } = await supabase!.from('nestapp_sections')
      .update({ visible: on, updated_at: new Date().toISOString(), updated_by: cloud.userId ?? null }).eq('key', key).select('key');
    if (error || !data?.length) {
      setVis((v) => ({ ...v, [key]: !on }));
      return error ? `Non riesco a salvare: ${error.message}` : 'Solo l’Amministratore può cambiare le sezioni di NestApp.';
    }
    return null;
  }, [live, cloud.userId]);

  return { visible, live, setVisible };
}
