# Supabase (progetto "NestIN", eu-west-1)

- `migrations/`: schema e regole RLS, già applicati al progetto.
- `seed.sql`: solo dati demo, generato con `npm run seed:sql > supabase/seed.sql` da `packages/shared/src/data.ts`.

## Ruoli

- **Amministratore** (`staff.role = 'admin'`): tutto, compresi fatturazione, listino, dati di pagamento e gestione utenti.
- **Insegnante** (`staff.role = 'teacher'`): sezioni operative (presenze, diario, bambini, comunicazioni, colloqui).
- **Famiglia**: accesso separato da NestApp, solo i propri figli e le proprie fatture.
- Utente disattivato (`staff.active = false`): bloccato anche in Supabase Auth, non vede niente.

La mappa sezioni → ruoli dell'interfaccia è in `apps/nestin/src/permissions.ts`.

## Chi vede cosa (RLS)

| Tabella | Amministratore | Insegnante | Famiglia | Senza login |
| --- | --- | --- | --- | --- |
| kids | tutto | legge | i propri figli | niente |
| families (intestatari) | tutto | niente | la propria | niente |
| courses, enrollments | tutto | niente | niente | niente |
| school_settings | legge e modifica | legge | legge (PDF) | niente |
| invoices | tutto | niente | le proprie | niente |
| staff | legge tutti | sé stesso | — | niente |
| meeting_slots (colloqui) | tutto | tutto | legge gli slot prenotabili dai figli; prenota/annulla solo con `book_meeting` / `cancel_meeting` | niente |
| classes | tutto | legge | le classi dei figli | niente |
| push_subscriptions | — | — | i propri telefoni | niente |
| family_codes, code_attempts, push_settings | solo funzioni server | — | — | niente |
| classes, class_kids | tutto | legge | la classe dei propri figli (class_kids) | niente |
| teacher_links (maestra → classe o bambino) | tutto | i propri | niente | niente |
| school_prefs (maestre per classe/bambino) | legge e modifica | legge | niente | niente |

## Gestione utenti

Accesso con nome utente: funzione `functions/username-login` (trova l'email lato server, risposta uguale se il nome non esiste).

Creare, cambiare ruolo, disattivare/riattivare e rigenerare la password passa dalla Edge Function
`functions/admin-users` (chiave di servizio solo lato server). Controlla che chi chiama sia un Amministratore
attivo e che resti sempre almeno un Amministratore attivo.

## Account

- Famiglia: utente Supabase Auth collegato con `update families set user_id = '<id utente>' where id = …`.
- Famiglia demo (dati inventati): `famiglia.demo@example.com`, collegata a Sofia Ricci.

Nel codice e nel workflow ci sono solo URL e chiave pubblica (publishable). Mai la chiave service_role.

## NestApp: accesso con codice famiglia

- L'Amministratore apre la scheda del bambino in NestIN → **Accesso a NestApp** → *Genera codice* (es. `K7MQ-3XPA`).
  Il codice si vede solo in quel momento (nel database resta l'impronta SHA-256); *Rigenera* annulla il precedente.
- Il genitore scrive il codice in NestApp (o apre il link `…/nestapp/#/?codice=K7MQ-3XPA`): la funzione
  `functions/family-code-login` crea al primo uso l'account della famiglia (senza email reale) e apre la sessione,
  che resta salvata sul telefono. Un codice per famiglia, valido per tutti i figli e su più telefoni.
- Protezione: 8 tentativi sbagliati in 15 minuti dallo stesso indirizzo → blocco temporaneo.
- Gestione codici: funzione `functions/family-code` (solo Amministratore attivo).
- Invio per email (singolo o massivo, con report): funzione `functions/family-code-email` (Brevo API, segreti
  `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_FROM_NAME`). Vedi `docs/codice-famiglia-email.md`.

## NestApp: notifiche push

- Il genitore attiva le notifiche dal popup; l'iscrizione del telefono va in `push_subscriptions` (`save_push_subscription`).
- `functions/push-send` manda: il **promemoria 2 giorni prima** del colloquio (pg_cron `nestapp-promemoria-colloqui`,
  ogni giorno alle 17:00 UTC) e l'avviso quando la maestra **conferma o rifiuta** (trigger su `meeting_slots`).
- Chiavi VAPID generate dalla funzione al primo uso e salvate in `push_settings` (mai nel repo).
- iPhone: solo da iOS 16.4 e con NestApp aggiunta alla schermata Home (il popup lo spiega).
