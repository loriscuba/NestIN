-- Interruttore del superuser anche per le sezioni dell'app famiglie NestApp.
--
-- Ogni sezione di NestApp ha ora una sua chiave in app_modules (app_colloqui, app_oggi, app_menu,
-- app_avvisi, app_rette). Spenta dal superuser = sparisce per tutte le famiglie e l'Amministratore
-- non può riaccenderla. La sezione sparisce anche quando è spento il modulo del gestionale da cui
-- dipende (colloqui, diario, pasti, comunicazioni, rette).
--
-- private.visible('nestapp', ...) tiene conto di entrambi: così le regole RLS delle famiglie e le
-- funzioni book_meeting/cancel_meeting, che già la usano, chiudono i dati senza toccare le policy.

insert into public.app_modules (key) values
  ('app_colloqui'), ('app_oggi'), ('app_menu'), ('app_avvisi'), ('app_rette')
on conflict do nothing;

create or replace function private.visible(p_app text, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select visible from public.section_visibility where app = p_app and key = p_key), true)
    and (p_app <> 'nestapp' or (
      private.module_on('app_' || p_key)
      and private.module_on(case p_key
        when 'colloqui' then 'colloqui'
        when 'oggi' then 'diario'
        when 'menu' then 'pasti'
        when 'avvisi' then 'comunicazioni'
        when 'rette' then 'rette'
        else 'app_' || p_key end)
    ));
$$;
revoke execute on function private.visible(text, text) from public, anon;
grant execute on function private.visible(text, text) to authenticated;
