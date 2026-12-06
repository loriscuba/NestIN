-- Con il flusso avviso → pagato → fattura c'è un solo avviso e una sola fattura per bambino e mese
-- (le prestazioni una tantum entrano nell'avviso del mese): torna il vincolo (mese, bambino),
-- accanto a quello (mese, numero).
alter table public.invoices add constraint invoices_month_key_kid_id_key unique (month_key, kid_id);
