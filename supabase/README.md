# Supabase (progetto "NestIN", eu-west-1)

- `migrations/`: schema e regole RLS, già applicati al progetto.
- `seed.sql`: solo dati demo, generato con `npm run seed:sql > supabase/seed.sql` da `packages/shared/src/data.ts`.

## Chi vede cosa (RLS)

| Tabella | Gestore (`staff`) | Famiglia (`families.user_id`) | Senza login |
| --- | --- | --- | --- |
| families, kids | tutto | solo la propria / i propri figli | niente |
| courses, enrollments | tutto | niente | niente |
| school_settings | legge e modifica | legge (serve per il PDF) | niente |
| invoices | tutto | solo le proprie | niente |

## Account

- Gestore: utente Supabase Auth con una riga in `public.staff`.
- Famiglia: utente Supabase Auth collegato con `update families set user_id = '<id utente>' where id = …`.
- Famiglia demo (dati inventati): `famiglia.demo@example.com`, collegata a Sofia Ricci.

Nel codice e nel workflow ci sono solo URL e chiave pubblica (publishable). Mai la chiave service_role.
