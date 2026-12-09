/** Id di una sezione della scuola (es. 'farm'): le sezioni si configurano in Impostazioni. */
export type SectionId = string;
export interface SchoolSection {
  id: SectionId;
  name: string;
  /** Età o tipo, es. "3 anni" */
  tag: string;
  desc: string;
  /** Posti disponibili */
  capacity: number;
  educatrici: number;
  /** Retta mensile in euro */
  retta: number;
  /** Colore (#rrggbb) di etichette e grafici */
  color: string;
}
export type PayStatus = 'paid' | 'wait' | 'late';
/** Destinatari di un avviso: 'Tutti' oppure l'id di una sezione */
export type NoticeTarget = 'Tutti' | SectionId;

export interface Kid {
  id: number;
  sec: SectionId;
  name: string;
  eta: string;
  nota: string;
  contatto: string;
  delega: string;
  present: boolean;
  ingresso: string;
  /** Iscritto solo ai corsi (es. corso di inglese): in fattura niente retta di sezione */
  soloCorsi?: boolean;
  /** Aggiunto da una fattura XML del gestionale (si può rimuovere da Fatturazione) */
  importato?: boolean;
  /** Data di nascita AAAA-MM-GG: se c'è, l'età si calcola da qui */
  nascita?: string;
  /** Codice fiscale del bambino (le fatture del gestionale sono intestate al bambino) */
  cf?: string;
  /** Secondo contatto (es. l'altro genitore) */
  contatto2?: string;
  /** Email del contatto principale (per mandare il codice NestApp) */
  email?: string;
  /** Email del secondo contatto */
  email2?: string;
  /** Famiglia su Supabase (fratelli = stessa famiglia, stesso codice NestApp). Non sta in info. */
  familyId?: number | null;
}

export interface Notice {
  id: number;
  title: string;
  target: NoticeTarget;
  date: string;
  body: string;
  /** Azione richiesta alla famiglia (es. prenotare, autorizzare) */
  action?: string;
  doneLabel?: string;
  fresh?: boolean;
  /** Chi l'ha scritta (nome dal profilo del personale) */
  author?: string;
  /** Solo NestIN: quante famiglie hanno già risposto all'azione richiesta */
  replies?: number;
  /** Solo NestIN: chi ha risposto (famiglia su Supabase) e quando (ISO). Nella demo familyId = -id del bambino. */
  replyList?: NoticeReply[];
}

export interface NoticeReply { familyId: number; at: string }

export interface MenuDay {
  name: string;
  primo: string;
  secondo: string;
  contorno: string;
}

export interface DiaryEntry {
  time: string;
  text: string;
}

/** Spunte rapide del diario di oggi, per bambino. */
export interface DiaryFlags {
  cacca: boolean;
  nanna: boolean;
}

export const DIARY_FLAG_LABELS: Record<keyof DiaryFlags, string> = { cacca: 'Cacca', nanna: 'Nanna' };

/** Corso a pagamento del listino (es. Inglese, Musica), con canone mensile e ore settimanali. */
export interface Course {
  id: number;
  name: string;
  /** Canone mensile in euro */
  price: number;
  /** Ore di corso a settimana */
  hours: number;
  /** Giorno/orario o breve descrizione */
  desc: string;
  /** Giorni della settimana in cui si tiene (ISO: 1 = lunedì … 7 = domenica) */
  days?: number[];
  /** Orario di inizio e fine, "HH:MM" */
  start?: string;
  end?: string;
  /** Per chi è: una sezione o una classe (vuoto = per tutti) */
  sec?: SectionId;
  classId?: number;
  /** Chi tiene il corso */
  teacher?: string;
}

/** Intestatario delle fatture del bambino (genitore che paga). */
export interface Payer {
  name: string;
  cf: string;
  address: string;
  cap: string;
  city: string;
  prov: string;
  email: string;
  /** In fattura il nome va scritto così com'è (Denominazione), come fa il gestionale */
  denominazione?: boolean;
}

/** Dati dell'asilo che compaiono in fattura (cedente/prestatore). */
export interface SchoolBilling {
  ragioneSociale: string;
  piva: string;
  cf: string;
  address: string;
  cap: string;
  city: string;
  prov: string;
  iban: string;
  /** Giorno del mese entro cui pagare */
  dueDay: number;
  /** Addebitare alla famiglia i 2 € di bollo sulle fatture esenti sopra 77,47 € */
  bolloToFamily: boolean;
  /** Primo numero di fattura da usare nell'anno (per continuare la numerazione del gestionale) */
  firstNumber: number;
  /** Sezionale scritto dopo il numero, es. "/00" → 1226/00 */
  numSuffix: string;
  /** Testo della riga retta in fattura: {mese}, {anno}, {sezione} */
  rettaText?: string;
  /** Testo della riga di ogni corso in fattura: {nome}, {mese}, {anno} */
  courseText?: string;
  /** Codice articolo scritto sopra la descrizione di ogni riga (gestionale: "PRESTAZIONE") */
  lineCode?: string;
  /** Modalità di pagamento stampata in fattura (gestionale: "Bonifico") */
  payMethod?: string;
  /** "Pagamento presso" (banca o sede), vuoto come nel gestionale */
  payAt?: string;
  /** Righe a piè di pagina (sedi della scuola), una per riga */
  footerText?: string;
}

/**
 * Prestazione una tantum (es. "Esame Cambridge Starter 16 gennaio"): fatturata una volta sola,
 * nel mese di competenza, ai bambini assegnati. `singola` = voce manuale di un solo bambino
 * (centro estivo, iscrizione, acconto…).
 */
export interface BillingExtra {
  id: number;
  kind: 'gruppo' | 'singola';
  name: string;
  /** Testo in fattura (vuoto = il nome) */
  descr: string;
  amount: number;
  /** Mese di competenza, AAAA-MM: la voce entra nelle fatture di quel mese */
  monthKey: string;
  /** Data della prestazione (AAAA-MM-GG), facoltativa */
  date?: string;
  /** In una fattura a parte invece che nella fattura del mese */
  separate: boolean;
  kidIds: number[];
  /** Duplicata da un'altra prestazione (es. quella dell'anno prima) */
  copiedFrom?: number;
}

/** Mesi pagati insieme in una sola fattura (es. prima tranche settembre–gennaio), AAAA-MM. */
export interface MonthRange { from: string; to: string }
