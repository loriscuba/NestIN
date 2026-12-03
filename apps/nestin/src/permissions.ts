import type { Role } from './store';

/**
 * Mappa sezioni → ruoli che le vedono. È l'unico posto da cambiare per spostare un permesso.
 * Internamente 'segreteria' = Amministratore e 'maestra' = Insegnante.
 * I dati amministrativi sono protetti anche nel database (regole RLS): nascondere il menu non basta.
 */
export const ROLE_LABEL: Record<Role, string> = { segreteria: 'Amministratore', maestra: 'Insegnante' };

export interface Section { path: string; label: string; title: string; roles: Role[]; why: string }
const ALL: Role[] = ['segreteria', 'maestra'];
const ADMIN: Role[] = ['segreteria'];

export const SECTIONS_MAP: Section[] = [
  { path: '/', label: 'Panoramica', title: 'Panoramica', roles: ALL, why: 'La giornata della scuola; le voci economiche le vede solo l’Amministratore.' },
  { path: '/presenze', label: 'Presenze', title: 'Presenze di oggi', roles: ALL, why: 'Le insegnanti segnano entrate e uscite in sezione.' },
  { path: '/diario', label: 'Diario', title: 'Diario della giornata', roles: ALL, why: 'Le insegnanti scrivono alle famiglie com’è andata la giornata.' },
  { path: '/bambini', label: 'Bambini', title: 'Bambini', roles: ALL, why: 'Allergie, deleghe e contatti servono in sezione; rette e corsi li vede solo l’Amministratore.' },
  { path: '/comunicazioni', label: 'Comunicazioni', title: 'Comunicazioni', roles: ALL, why: 'Avvisi alle famiglie, anche dalla singola sezione.' },
  { path: '/agenda', label: 'Agenda', title: 'Agenda colloqui', roles: ALL, why: 'Le insegnanti vedono in settimana o nel mese i colloqui prenotati dai genitori.' },
  { path: '/colloqui', label: 'Colloqui', title: 'Colloqui con le famiglie', roles: ALL, why: 'Le insegnanti creano gli slot (anche in automatico) e confermano gli incontri.' },
  { path: '/pasti', label: 'Pasti', title: 'Pasti di lunedì 5 ottobre', roles: ADMIN, why: 'Ordini, costi e spesa della cucina sono gestione amministrativa.' },
  { path: '/rette', label: 'Rette', title: 'Rette', roles: ADMIN, why: 'Pagamenti delle famiglie: dati economici riservati.' },
  { path: '/corsi', label: 'Corsi', title: 'Listino corsi', roles: ADMIN, why: 'Prezzi e iscrizioni ai corsi a pagamento.' },
  { path: '/fatturazione', label: 'Fatturazione', title: 'Fatturazione mensile', roles: ADMIN, why: 'Fatture, dati fiscali e codici fiscali dei genitori.' },
  { path: '/economico', label: 'Economico', title: 'Economico', roles: ADMIN, why: 'Ricavi, costi e margini della scuola.' },
  { path: '/classi', label: 'Classi', title: 'Classi e maestre', roles: ADMIN, why: 'Composizione delle classi e maestre associate.' },
  { path: '/impostazioni', label: 'Impostazioni', title: 'Impostazioni', roles: ADMIN, why: 'Regole generali della scuola, es. maestre per classe o per bambino.' },
  { path: '/utenti', label: 'Utenti', title: 'Utenti e ruoli', roles: ADMIN, why: 'Solo l’Amministratore crea, modifica e disattiva gli account.' }
];
