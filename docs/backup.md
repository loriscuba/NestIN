# Backup del database NestIN

Il piano free di Supabase non fa backup scaricabili. Per questo c'è il workflow
**Backup database** (`.github/workflows/backup-db.yml`): esporta il database, lo **cifra** con una
passphrase e lo salva negli artifact di GitHub Actions per 30 giorni.

- Quando: ogni notte alle 02:30 UTC, e a mano da *Actions → Backup database → Run workflow*.
- Cosa: struttura, dati e regole RLS degli schemi `public` e `private`, più gli account
  (`auth.users`, `auth.identities`) per poterli ricollegare. Le Edge Functions sono nel repository.
- Perché cifrato: il repository è pubblico e gli artifact dei repository pubblici si possono scaricare.
  Il file contiene dati di minori e delle famiglie: senza passphrase è illeggibile.

## Da fare una volta, prima della partenza

1. In Supabase: *Project Settings → Database → Connection string → Session pooler*: copia la stringa
   (porta 5432, utente `postgres.krldyguympndhhkuvkhe`) e metti la password del database.
   Il "Direct connection" non va bene: i runner di GitHub non hanno IPv6.
2. Genera una passphrase lunga (es. 6 parole a caso) e **salvala in un posto sicuro fuori da GitHub**
   (password manager). Se la perdi, i backup non si possono più aprire.
3. Su GitHub: *Settings → Secrets and variables → Actions → New repository secret*:
   - `SUPABASE_DB_URL` = la stringa del punto 1
   - `BACKUP_PASSPHRASE` = la passphrase del punto 2
4. Avvia a mano il workflow e controlla che il riepilogo dica "Backup riuscito".
5. Prova un ripristino almeno una volta (vedi sotto), su un progetto di prova.

Finché i secrets mancano il workflow si ferma senza errore e lo scrive nel riepilogo.

## Ripristino

```bash
# 1. Scarica l'artifact dal run di Actions e decifra
gpg --decrypt nestin-AAAAMMGG-HHMM.tar.gz.gpg > nestin.tar.gz   # chiede la passphrase
tar -xzf nestin.tar.gz                                           # nestin-app.dump, nestin-auth.dump

# 2. Su un progetto Supabase NUOVO (stringa Session pooler del nuovo progetto in $DB):
pg_restore --dbname "$DB" --data-only nestin-auth.dump           # prima gli account
pg_restore --dbname "$DB" --no-owner --no-privileges nestin-app.dump
```

Dopo il ripristino: ripubblicare le Edge Functions (`supabase/functions`), rimettere i loro secrets
(chiavi VAPID per le notifiche) e aggiornare `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY` del repository.
Serve `pg_restore` 17 (stessa versione del database).

## Conservazione

Gli artifact si cancellano da soli dopo 30 giorni. È coerente con il registro dei trattamenti
(backup conservati al massimo 30 giorni). Se serve conservare un backup più a lungo
(es. prima di un cambio importante), scaricalo e tienilo cifrato in un posto con accesso limitato.
