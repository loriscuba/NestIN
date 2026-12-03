-- Le funzioni delle regole RLS non devono essere chiamabili dall'API pubblica (/rest/v1/rpc):
-- le sposto in uno schema non esposto. Le policy restano collegate (Postgres le segue per OID).
create schema if not exists private;
grant usage on schema private to authenticated;
alter function public.is_staff() set schema private;
alter function public.my_family_ids() set schema private;
