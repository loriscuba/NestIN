-- Dati demo NestIN (generati da scripts/seed-demo.ts)
begin;
insert into public.families (id, payer) overriding system value values
  (1, '{"name":"Laura Ricci","cf":"RICLAU85A01Z101X","address":"Via Aurelia 4","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia1@esempio.it"}'::jsonb),
  (2, '{"name":"Marco Bianchi","cf":"BIAMAR85A01Z102X","address":"Via Valletta 7","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia2@esempio.it"}'::jsonb),
  (3, '{"name":"Francesca Conti","cf":"CONFRA85A01Z103X","address":"Corso Italia 10","cap":"17100","city":"Savona","prov":"SV","email":"famiglia3@esempio.it"}'::jsonb),
  (4, '{"name":"Andrea Greco","cf":"GREAND85A01Z104X","address":"Via Garibaldi 13","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia4@esempio.it"}'::jsonb),
  (5, '{"name":"Silvia Russo","cf":"RUSSIL85A01Z105X","address":"Via Roma 16","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia5@esempio.it"}'::jsonb),
  (6, '{"name":"Elena Ferrari","cf":"FERELE85A01Z106X","address":"Via Aurelia 19","cap":"17100","city":"Savona","prov":"SV","email":"famiglia6@esempio.it"}'::jsonb),
  (7, '{"name":"Davide Marino","cf":"MARDAV85A01Z107X","address":"Via Valletta 22","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia7@esempio.it"}'::jsonb),
  (8, '{"name":"Chiara Gallo","cf":"GALCHI85A01Z108X","address":"Corso Italia 25","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia8@esempio.it"}'::jsonb),
  (9, '{"name":"Valentina Costa","cf":"COSVAL85A01Z109X","address":"Via Garibaldi 28","cap":"17100","city":"Savona","prov":"SV","email":"famiglia9@esempio.it"}'::jsonb),
  (10, '{"name":"Stefano Fontana","cf":"FONSTE85A01Z110X","address":"Via Roma 31","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia10@esempio.it"}'::jsonb),
  (11, '{"name":"Martina Villa","cf":"VILMAR85A01Z111X","address":"Via Aurelia 34","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia11@esempio.it"}'::jsonb),
  (12, '{"name":"Luca Serra","cf":"SERLUC85A01Z112X","address":"Via Valletta 37","cap":"17100","city":"Savona","prov":"SV","email":"famiglia12@esempio.it"}'::jsonb),
  (13, '{"name":"Giorgia Barbieri","cf":"BARGIO85A01Z113X","address":"Corso Italia 40","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia13@esempio.it"}'::jsonb),
  (14, '{"name":"Paolo Lombardi","cf":"LOMPAO85A01Z114X","address":"Via Garibaldi 43","cap":"17047","city":"Quiliano","prov":"SV","email":"famiglia14@esempio.it"}'::jsonb),
  (15, '{"name":"Sara Moretti","cf":"MORSAR85A01Z115X","address":"Via Roma 46","cap":"17100","city":"Savona","prov":"SV","email":"famiglia15@esempio.it"}'::jsonb)
on conflict (id) do nothing;
select setval(pg_get_serial_sequence('public.families', 'id'), (select max(id) from public.families));
insert into public.kids (id, family_id, sec, name, info) values
  (1, 1, 'farm', 'Sofia Ricci', '{"id":1,"sec":"farm","name":"Sofia Ricci","eta":"2 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0001","delega":"Nonna Maria","present":true,"ingresso":"07:50"}'::jsonb),
  (2, 2, 'farm', 'Leonardo Bianchi', '{"id":2,"sec":"farm","name":"Leonardo Bianchi","eta":"2 anni","nota":"Allergia: latticini","contatto":"Papà · 340 000 0002","delega":"Zia Elena","present":true,"ingresso":"08:25"}'::jsonb),
  (3, 3, 'farm', 'Giulia Conti', '{"id":3,"sec":"farm","name":"Giulia Conti","eta":"2 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0003","delega":"Nonno Piero","present":true,"ingresso":"08:40"}'::jsonb),
  (4, 4, 'farm', 'Aurora Greco', '{"id":4,"sec":"farm","name":"Aurora Greco","eta":"2 anni","nota":"Nessuna nota","contatto":"Papà · 340 000 0004","delega":"Nonna Rosa","present":false,"ingresso":"—"}'::jsonb),
  (5, 5, 'farm', 'Tommaso Russo', '{"id":5,"sec":"farm","name":"Tommaso Russo","eta":"2 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0005","delega":"Zio Marco","present":true,"ingresso":"09:00"}'::jsonb),
  (6, 6, 'jungle', 'Mattia Ferrari', '{"id":6,"sec":"jungle","name":"Mattia Ferrari","eta":"3 anni","nota":"Menù senza glutine","contatto":"Mamma · 340 000 0006","delega":"Nonna Lidia","present":false,"ingresso":"—"}'::jsonb),
  (7, 7, 'jungle', 'Emma Marino', '{"id":7,"sec":"jungle","name":"Emma Marino","eta":"3 anni","nota":"Allergia: uova","contatto":"Papà · 340 000 0007","delega":"Nonno Carlo","present":true,"ingresso":"08:10"}'::jsonb),
  (8, 8, 'jungle', 'Lorenzo Gallo', '{"id":8,"sec":"jungle","name":"Lorenzo Gallo","eta":"3 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0008","delega":"Zia Paola","present":true,"ingresso":"08:30"}'::jsonb),
  (9, 9, 'jungle', 'Ginevra Costa', '{"id":9,"sec":"jungle","name":"Ginevra Costa","eta":"3 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0009","delega":"Nonna Anna","present":true,"ingresso":"07:45"}'::jsonb),
  (10, 10, 'jungle', 'Edoardo Fontana', '{"id":10,"sec":"jungle","name":"Edoardo Fontana","eta":"3 anni","nota":"Nessuna nota","contatto":"Papà · 340 000 0010","delega":"Nonno Livio","present":true,"ingresso":"08:50"}'::jsonb),
  (11, 11, 'ocean', 'Matilde Villa', '{"id":11,"sec":"ocean","name":"Matilde Villa","eta":"5 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0011","delega":"Zio Franco","present":true,"ingresso":"08:05"}'::jsonb),
  (12, 12, 'ocean', 'Pietro Serra', '{"id":12,"sec":"ocean","name":"Pietro Serra","eta":"4 anni","nota":"Nessuna nota","contatto":"Papà · 340 000 0012","delega":"Nonna Gina","present":true,"ingresso":"08:20"}'::jsonb),
  (13, 13, 'ocean', 'Alice Barbieri', '{"id":13,"sec":"ocean","name":"Alice Barbieri","eta":"6 anni","nota":"Allergia: frutta secca","contatto":"Mamma · 340 000 0013","delega":"Nonno Aldo","present":true,"ingresso":"07:35"}'::jsonb),
  (14, 14, 'ocean', 'Diego Lombardi', '{"id":14,"sec":"ocean","name":"Diego Lombardi","eta":"5 anni","nota":"Nessuna nota","contatto":"Papà · 340 000 0014","delega":"Zia Silvia","present":false,"ingresso":"—"}'::jsonb),
  (15, 15, 'ocean', 'Chiara Moretti', '{"id":15,"sec":"ocean","name":"Chiara Moretti","eta":"4 anni","nota":"Nessuna nota","contatto":"Mamma · 340 000 0015","delega":"Nonna Carla","present":true,"ingresso":"08:35"}'::jsonb)
on conflict (id) do nothing;
insert into public.courses (id, name, price, hours, descr) values
  (1, 'Pingu''s English Courses', 0, 0, 'Learning Centre, 0–14 anni, classi di massimo 7 bambini'),
  (2, 'Cambridge Courses', 0, 0, 'Preparazione ai test Cambridge Young Learners: Pre A1 Starters, A1 Movers, A2 Flyers'),
  (3, 'Laboratori a tema in inglese', 0, 0, 'Laboratori esclusivamente in inglese, anche di riciclo creativo'),
  (4, 'English Summer School', 0, 0, 'Dal 15 giugno all’11 settembre, tutta in inglese')
on conflict (id) do nothing;
insert into public.enrollments (kid_id, course_id) values
  (1, 2),
  (2, 1),
  (2, 2),
  (4, 1),
  (5, 2),
  (6, 1),
  (7, 1),
  (7, 2),
  (9, 3),
  (10, 1),
  (10, 3),
  (11, 1),
  (11, 3),
  (11, 4),
  (12, 4),
  (13, 1),
  (13, 2),
  (13, 4),
  (15, 1),
  (15, 3)
on conflict do nothing;
insert into public.school_settings (id, data) values (1, '{"ragioneSociale":"P.E. Savona SRL","piva":"01825430091","cf":"01825430091","address":"Via Bellotto 16b/5","cap":"17047","city":"Quiliano","prov":"SV","iban":"IT85O0307502200CC8500877699","dueDay":10,"bolloToFamily":true,"firstNumber":1,"numSuffix":"/00","rettaText":"Retta mensile {mese} {anno} – Sezione {sezione}","courseText":"{nome} – {mese} {anno}"}'::jsonb) on conflict (id) do nothing;
commit;
