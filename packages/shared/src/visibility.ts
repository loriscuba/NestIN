import { supabase } from './cloud';

/**
 * Sezioni visibili, scelte dall'Amministratore in NestIN (pagina Moduli) e salvate su Supabase
 * (tabella section_visibility). Una sezione nascosta sparisce per tutti i ruoli: dal menu,
 * dall'indirizzo e dai dati (regole RLS con private.visible).
 */
export type VisibilityApp = 'nestin' | 'nestapp';
export type VisibilityMap = Record<VisibilityApp, Record<string, boolean>>;

/** Sezioni dell'app famiglie NestApp. `module` = modulo di NestIN da cui dipende. */
export const NESTAPP_SECTIONS = [
  { key: 'colloqui', label: 'Colloqui', module: 'colloqui', why: 'I genitori prenotano il colloquio con la maestra e ricevono conferme e promemoria.' },
  { key: 'oggi', label: 'Oggi', module: 'diario', why: 'Presenza, diario della giornata e segnalazione delle assenze.' },
  { key: 'menu', label: 'Menù', module: 'pasti', why: 'Il menù della settimana.' },
  { key: 'avvisi', label: 'Avvisi', module: 'comunicazioni', why: 'Comunicazioni della scuola, con autorizzazioni e prenotazioni.' },
  { key: 'rette', label: 'Rette', module: 'rette', why: 'Rette, fatture in PDF e stato dei pagamenti.' }
] as const;
export type NestAppSectionKey = (typeof NESTAPP_SECTIONS)[number]['key'];
/** Chiave in app_modules dell'interruttore del superuser per una sezione di NestApp (es. app_oggi). */
export const nestappModuleKey = (key: string): string => `app_${key}`;

/** Nella demo senza server NestApp mostra solo Colloqui, come la configurazione di partenza. */
export const DEMO_NESTAPP_VISIBLE: Record<string, boolean> = { colloqui: true, oggi: false, menu: false, avvisi: false, rette: false };

/** Legge la visibilità delle sezioni (null se il server non risponde: valgono i predefiniti). */
export async function loadVisibility(): Promise<VisibilityMap | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('section_visibility').select('app, key, visible');
  if (error || !data) return null;
  const out: VisibilityMap = { nestin: {}, nestapp: {} };
  for (const r of data) if (r.app === 'nestin' || r.app === 'nestapp') out[r.app as VisibilityApp][r.key as string] = r.visible === true;
  return out;
}

/** Solo l'Amministratore: mostra o nasconde una sezione. Messaggio d'errore in italiano, oppure null. */
export async function saveVisibility(app: VisibilityApp, key: string, visible: boolean, userId?: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('section_visibility')
    .update({ visible, updated_at: new Date().toISOString(), updated_by: userId ?? null })
    .eq('app', app).eq('key', key).select('key');
  if (error || !data?.length) return 'Non sono riuscito a salvare: solo l’Amministratore può mostrare o nascondere le sezioni.';
  return null;
}
