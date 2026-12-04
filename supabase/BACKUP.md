# Backup del database

Il workflow `.github/workflows/backup.yml` copia ogni notte (e quando lo lanci a mano da
GitHub → Actions → *Backup database Supabase* → *Run workflow*) il database Supabase in tre file:

- `roles.sql`: ruoli del database
- `schema.sql`: struttura (tabelle, funzioni, regole RLS)
- `data.sql`: dati

I tre file vengono compressi e **cifrati con AES-256** (GPG, passphrase) e salvati come artifact del
workflow per **30 giorni**. Il repository è pubblico: senza cifratura chiunque potrebbe scaricarli.

## Prima di partire (una volta)

1. In Supabase → progetto → **Connect** → *Session pooler*: copia la stringa di connessione e metti la
   password del database al posto di `[YOUR-PASSWORD]`.
2. Inventa una passphrase lunga (es. 6 parole a caso) e salvala nel gestore di password, **fuori da GitHub**.
   Senza di lei il backup non si recupera.
3. GitHub → Settings → Secrets and variables → Actions → *New repository secret*:
   `SUPABASE_DB_URL` e `BACKUP_PASSPHRASE`.
4. Lancia il workflow a mano una volta e controlla che finisca in verde.
5. **Prova il ripristino** su un progetto Supabase di prova (sotto), almeno una volta prima del lancio
   e poi ogni qualche mese.

## Ripristino

```bash
# 1. Scarica l'artifact da GitHub → Actions → run del backup → Artifacts, poi:
gpg --decrypt nestin-backup-AAAA-MM-GG_HHMM.tar.gz.gpg | tar -xzf - -C ripristino/

# 2. Carica in un progetto Supabase (vuoto) con psql:
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file ripristino/roles.sql \
  --file ripristino/schema.sql \
  --command 'SET session_replication_role = replica' \
  --file ripristino/data.sql \
  --dbname "<stringa di connessione del progetto di destinazione>"
```

Dopo il ripristino vanno ripubblicate le Edge Functions (`supabase/functions`) e rifatto il job
pg_cron dei promemoria se il progetto è nuovo (vedi `migrations/20261203000012_push_reminders.sql`).

Al primo backup riuscito controlla che `data.sql` contenga anche gli account (`auth.users`): servono
per non dover ricreare utenti e codici famiglia.
