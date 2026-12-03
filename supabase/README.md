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
