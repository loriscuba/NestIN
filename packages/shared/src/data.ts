import type { Course, DiaryEntry, DiaryFlags, Kid, MenuDay, Notice, PayStatus, Payer, SchoolBilling, SchoolSection, SectionId } from './types';

/**
 * Dati pubblici della scuola, presi dal sito https://www.pingusenglish.it/asili-bilingue/savona/
 * (pagine Home, Kindergarten, Learning Centre, Contatti, lette il 5 dicembre 2026).
 * Bambini, famiglie, rette, menù e intestatari più sotto restano inventati.
 */
export const SCHOOL = {
  name: "Pingu's English Savona",
  short: "Pingu's English",
  city: 'Savona (SV)',
  phone: '349 686 6329',
  web: 'https://www.pingusenglish.it/asili-bilingue/savona/',
  social: {
    facebook: 'https://www.facebook.com/PingusEnglishSavona/',
    instagram: 'https://www.instagram.com/pingusenglishsavona/'
  },
  sedi: [
    {
      name: "Pingu's English International Kindergarten",
      address: 'Via Asilo 1, Quiliano (SV)',
      note: "In collaborazione con e presso la Scuola dell'Infanzia Asilo G.B. Vadone. Inaugurato il 5 settembre 2022.",
      what: 'Bambini dai 2 ai 6 anni, inglese tutto il giorno, dal lunedì al venerdì, 7:30–16:30, da settembre a giugno.'
    },
    {
      name: 'Learning Centre',
      address: 'Piazza Simone Weil 46R, Savona',
      note: 'Presso il Centro Polifunzionale “Le Officine”.',
      what: 'Corsi pomeridiani e laboratori in inglese dai 0 ai 14 anni, classi di massimo 7 bambini.'
    }
  ],
  servizi: [
    'Asilo su due piani con giardino per attività all’aperto tutto l’anno',
    'Cuoca interna',
    'Nanna dopo pranzo per i più piccoli, relax time per i più grandi',
    'Orto e vivaio in asilo'
  ],
  progetti: [
    'Ceramica e lettura', 'Vivaio in asilo', 'Api e miele', 'Educazione stradale e Pompieropoli',
    'Laboratori con nonni e genitori', 'Friday Cooking Lab', 'Uscite sul territorio'
  ],
  calendario: [
    'Anno scolastico 2026/27: si riparte il 14 settembre 2026',
    'English Summer School: dal 15 giugno all’11 settembre'
  ]
};

export const DEMO_DATE = 'Venerdì 2 ottobre 2026';
export const DEMO_DATE_SHORT = '2 ott';

/** Sezioni della scuola di partenza (demo senza server e primo avvio). Le vere stanno su Supabase (school_sections). */
export const DEFAULT_SECTIONS: SchoolSection[] = [
  { id: 'farm', name: 'Farm', tag: 'Sezione primavera', desc: 'Bambini sotto i 3 anni', capacity: 6, educatrici: 2, retta: 420, color: '#e0a21a' },
  { id: 'jungle', name: 'Jungle', tag: '3 anni', desc: "Scuola dell'infanzia", capacity: 7, educatrici: 1, retta: 380, color: '#2e8b63' },
  { id: 'ocean', name: 'Ocean', tag: '4-6 anni', desc: "Scuola dell'infanzia", capacity: 6, educatrici: 1, retta: 380, color: '#2a7bbf' }
];
const SECTION_STORE: Record<string, SchoolSection> = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s]));
/**
 * Sezioni della scuola per id. Si aggiornano da sole quando l'Amministratore le cambia
 * (vedi sections.ts). Un id sconosciuto (es. sezione appena tolta) restituisce un segnaposto, mai undefined.
 */
export const SECTIONS: Record<SectionId, SchoolSection> = new Proxy(SECTION_STORE, {
  get: (t, p) => (typeof p === 'string' && !(p in t) ? { id: p, name: p, tag: '', desc: '', capacity: 0, educatrici: 0, retta: 0, color: '#8a94a6' } : Reflect.get(t, p))
});
/** Id delle sezioni nell'ordine scelto dall'Amministratore. */
export const SECTION_IDS: SectionId[] = DEFAULT_SECTIONS.map((s) => s.id);

export const INITIAL_KIDS: Kid[] = [
  { id: 1, sec: 'farm', name: 'Sofia Ricci', eta: '2 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0001', delega: 'Nonna Maria', present: true, ingresso: '07:50' },
  { id: 2, sec: 'farm', name: 'Leonardo Bianchi', eta: '2 anni', nota: 'Allergia: latticini', contatto: 'Papà · 340 000 0002', delega: 'Zia Elena', present: true, ingresso: '08:25' },
  { id: 3, sec: 'farm', name: 'Giulia Conti', eta: '2 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0003', delega: 'Nonno Piero', present: true, ingresso: '08:40' },
  { id: 4, sec: 'farm', name: 'Aurora Greco', eta: '2 anni', nota: 'Nessuna nota', contatto: 'Papà · 340 000 0004', delega: 'Nonna Rosa', present: false, ingresso: '—' },
  { id: 5, sec: 'farm', name: 'Tommaso Russo', eta: '2 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0005', delega: 'Zio Marco', present: true, ingresso: '09:00' },
  { id: 6, sec: 'jungle', name: 'Mattia Ferrari', eta: '3 anni', nota: 'Menù senza glutine', contatto: 'Mamma · 340 000 0006', delega: 'Nonna Lidia', present: false, ingresso: '—' },
  { id: 7, sec: 'jungle', name: 'Emma Marino', eta: '3 anni', nota: 'Allergia: uova', contatto: 'Papà · 340 000 0007', delega: 'Nonno Carlo', present: true, ingresso: '08:10' },
  { id: 8, sec: 'jungle', name: 'Lorenzo Gallo', eta: '3 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0008', delega: 'Zia Paola', present: true, ingresso: '08:30' },
  { id: 9, sec: 'jungle', name: 'Ginevra Costa', eta: '3 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0009', delega: 'Nonna Anna', present: true, ingresso: '07:45' },
  { id: 10, sec: 'jungle', name: 'Edoardo Fontana', eta: '3 anni', nota: 'Nessuna nota', contatto: 'Papà · 340 000 0010', delega: 'Nonno Livio', present: true, ingresso: '08:50' },
  { id: 11, sec: 'ocean', name: 'Matilde Villa', eta: '5 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0011', delega: 'Zio Franco', present: true, ingresso: '08:05' },
  { id: 12, sec: 'ocean', name: 'Pietro Serra', eta: '4 anni', nota: 'Nessuna nota', contatto: 'Papà · 340 000 0012', delega: 'Nonna Gina', present: true, ingresso: '08:20' },
  { id: 13, sec: 'ocean', name: 'Alice Barbieri', eta: '6 anni', nota: 'Allergia: frutta secca', contatto: 'Mamma · 340 000 0013', delega: 'Nonno Aldo', present: true, ingresso: '07:35' },
  { id: 14, sec: 'ocean', name: 'Diego Lombardi', eta: '5 anni', nota: 'Nessuna nota', contatto: 'Papà · 340 000 0014', delega: 'Zia Silvia', present: false, ingresso: '—' },
  { id: 15, sec: 'ocean', name: 'Chiara Moretti', eta: '4 anni', nota: 'Nessuna nota', contatto: 'Mamma · 340 000 0015', delega: 'Nonna Carla', present: true, ingresso: '08:35' }
];

/** Stato retta di ottobre per bambino (id → stato). */
export const INITIAL_PAY: Record<number, PayStatus> = {
  1: 'wait', 2: 'wait', 3: 'paid', 4: 'wait', 5: 'paid', 6: 'late', 7: 'paid', 8: 'paid', 9: 'wait', 10: 'paid', 11: 'paid', 12: 'wait', 13: 'paid', 14: 'late', 15: 'paid'
};

/** Assenze già segnalate per lunedì 5 ottobre (id → true). */
export const INITIAL_ABSENCES_MON: Record<number, boolean> = { 4: true, 9: true };

export const INITIAL_NOTICES: Notice[] = [
  { id: 1, title: 'Colloqui di ottobre', target: 'Tutti', date: '1 ott', body: "Sono aperte le prenotazioni per i colloqui con le insegnanti. Scegli lo slot dall'app: ti arriverà una conferma.", action: 'Prenota uno slot', doneLabel: 'Slot prenotato', fresh: true },
  { id: 2, title: 'Giornata al maneggio', target: 'Tutti', date: '29 set', body: 'I bambini passeranno una giornata al maneggio a conoscere i cavalli. Serve il modulo di autorizzazione firmato entro il 9 ottobre.', action: 'Autorizzo la partecipazione', doneLabel: 'Autorizzazione inviata', replies: 5,
    replyList: [
      { familyId: -1, at: '2026-09-29T07:12:00Z' }, { familyId: -7, at: '2026-09-29T08:40:00Z' }, { familyId: -11, at: '2026-09-29T17:05:00Z' },
      { familyId: -3, at: '2026-09-30T06:58:00Z' }, { familyId: -9, at: '2026-10-01T19:22:00Z' }
    ] },
  { id: 3, title: 'Laboratorio di cucina', target: 'ocean', date: '25 set', body: 'Mercoledì prepariamo i biscotti: portate un grembiulino da casa.' },
  { id: 4, title: 'Retta di ottobre', target: 'Tutti', date: '24 set', body: 'La retta di ottobre scade il 10 ottobre. Trovi importo e avviso di pagamento nella sezione Rette.' }
];

export const MENU_WEEK: MenuDay[] = [
  { name: 'Lunedì', primo: 'Pasta al ragù', secondo: 'Frittata al forno', contorno: 'Insalata' },
  { name: 'Martedì', primo: 'Pasta al pesto', secondo: 'Cosce di pollo', contorno: 'Fagiolini' },
  { name: 'Mercoledì', primo: 'Risotto allo zafferano', secondo: 'Polpette di carne', contorno: 'Zucchine' },
  { name: 'Giovedì', primo: 'Minestrina', secondo: 'Merluzzo al forno', contorno: 'Patate' },
  { name: 'Venerdì', primo: 'Pasta al pomodoro', secondo: 'Polpette di carne', contorno: 'Zucchine' }
];

/** La routine del Kindergarten com'è descritta sul sito (orari solo dove il sito li dà). */
export const SCHEDULE = [
  { when: 'Dalle 7:30', what: 'Accoglienza' },
  { when: 'Mattina', what: 'Circle time e attività didattiche in inglese' },
  { when: 'Metà mattina', what: 'Snack time' },
  { when: '12:00', what: 'Pranzo preparato dalla cuoca interna' },
  { when: 'Dopo pranzo', what: 'Nanna per i più piccoli, relax time per i più grandi' },
  { when: 'Pomeriggio', what: 'Attività didattiche, giardino e orto, snack time' },
  { when: '16:30', what: 'Uscita' }
];

/** Diario della giornata di Sofia (visto dai genitori, scritto dalle maestre). */
export const INITIAL_DIARY: Record<number, DiaryEntry[]> = {
  1: [
    { time: '07:50', text: 'Accoglienza e gioco libero' },
    { time: '10:00', text: 'Gioco lezione in inglese e laboratorio di colori' },
    { time: '11:45', text: 'Pranzo: pasta al pomodoro, ha mangiato tutto' },
    { time: '13:00', text: 'Riposo fino alle 15:00' }
  ]
};

/** Spunte Cacca / Nanna di oggi (i bambini non presenti qui partono senza spunte). */
export const INITIAL_DIARY_FLAGS: Record<number, DiaryFlags> = {
  1: { cacca: true, nanna: true }
};

export const NO_DIARY_FLAGS: DiaryFlags = { cacca: false, nanna: false };

export const TEACHER_NOTE_SOFIA = 'Oggi Sofia ha disegnato il mare con i colori a dita ed è stata molto contenta in giardino.';

/** Famiglia usata come "utente" nella demo dell'app genitori. */
export const DEMO_CHILD_ID = 1;

export const MEAL_COST_DEFAULT = '4,50';
export const COSTI_DEFAULT = { personale: '3600', cucina: '900', altri: '800' };

/**
 * Listino corsi: nomi e descrizioni dal sito (Learning Centre). Il sito non pubblica
 * prezzi né ore settimanali: restano a 0 finché la segreteria non li inserisce in Corsi.
 */
export const INITIAL_COURSES: Course[] = [
  { id: 1, name: "Pingu's English Courses", price: 0, hours: 0, desc: 'Learning Centre, 0–14 anni, classi di massimo 7 bambini', days: [2, 4], start: '16:30', end: '17:30', teacher: 'Teacher Kate' },
  { id: 2, name: 'Cambridge Courses', price: 0, hours: 0, desc: 'Preparazione ai test Cambridge Young Learners: Pre A1 Starters, A1 Movers, A2 Flyers', days: [3], start: '17:00', end: '18:00', teacher: 'Teacher Kate' },
  { id: 3, name: 'Laboratori a tema in inglese', price: 0, hours: 0, desc: 'Laboratori esclusivamente in inglese, anche di riciclo creativo', days: [1, 5], start: '10:00', end: '11:00' },
  { id: 4, name: 'English Summer School', price: 0, hours: 0, desc: 'Dal 15 giugno all’11 settembre, tutta in inglese' }
];

/** Corsi assegnati a ogni bambino (id bambino → id corsi). */
export const INITIAL_ENROLLMENTS: Record<number, number[]> = {
  1: [2], 2: [1, 2], 3: [], 4: [1], 5: [2],
  6: [1], 7: [1, 2], 8: [], 9: [3], 10: [1, 3],
  11: [1, 3, 4], 12: [4], 13: [1, 2, 4], 14: [], 15: [1, 3]
};

const PAYER_NAMES: Record<number, string> = {
  1: 'Laura Ricci', 2: 'Marco Bianchi', 3: 'Francesca Conti', 4: 'Andrea Greco', 5: 'Silvia Russo',
  6: 'Elena Ferrari', 7: 'Davide Marino', 8: 'Chiara Gallo', 9: 'Valentina Costa', 10: 'Stefano Fontana',
  11: 'Martina Villa', 12: 'Luca Serra', 13: 'Giorgia Barbieri', 14: 'Paolo Lombardi', 15: 'Sara Moretti'
};
const STREETS = ['Via Roma', 'Via Aurelia', 'Via Valletta', 'Corso Italia', 'Via Garibaldi'];

/** Intestatari di esempio (codici fiscali inventati, non validi). */
export const INITIAL_PAYERS: Record<number, Payer> = Object.fromEntries(
  Object.entries(PAYER_NAMES).map(([id, name]) => {
    const n = Number(id);
    const [first, last] = name.toUpperCase().split(' ');
    const cf = (last.slice(0, 3) + first.slice(0, 3) + '85A01Z' + String(100 + n).slice(-3) + 'X').padEnd(16, 'X').slice(0, 16);
    return [n, {
      name, cf,
      address: `${STREETS[n % STREETS.length]} ${n * 3 + 1}`,
      cap: n % 3 === 0 ? '17100' : '17047',
      city: n % 3 === 0 ? 'Savona' : 'Quiliano',
      prov: 'SV',
      email: `famiglia${n}@esempio.it`
    }];
  })
);

/**
 * Dati di chi emette le fatture: P.E. Savona SRL, la società che gestisce l'asilo
 * (dati presi da una sua fattura reale, n. 1225/00 del 30/11/2026).
 */
export const SCHOOL_BILLING_DEFAULT: SchoolBilling = {
  ragioneSociale: 'P.E. Savona SRL',
  piva: '01825430091',
  cf: '01825430091',
  address: 'Via Bellotto 16b/5',
  cap: '17047',
  city: 'Quiliano',
  prov: 'SV',
  iban: 'IT85O0307502200CC8500877699',
  dueDay: 10,
  bolloToFamily: true,
  firstNumber: 1,
  numSuffix: '/00',
  rettaText: 'Retta {sezione} {annoscolastico}: saldo {mese} {anno}',
  courseText: '{nome} {annoscolastico}: saldo {mese} {anno}',
  lineCode: 'PRESTAZIONE',
  payMethod: 'Bonifico',
  payAt: '',
  footerText: 'Learning Center: Piazza Simone Weil 46 R, 17100 Savona (SV)\nKindergarten: Via Asilo 1, 17047 Quiliano (SV)'
};
