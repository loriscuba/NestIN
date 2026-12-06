-- Foto profilo degli utenti (personale e famiglie).
-- Bucket privato "avatars": ognuno scrive e cancella solo i file nella propria cartella (<user id>/...),
-- leggono solo gli utenti collegati. Il percorso della foto attuale sta in auth.users.raw_user_meta_data.avatar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "avatars: lettura utenti collegati" on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy "avatars: caricamento nella propria cartella" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: modifica nella propria cartella" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: cancellazione nella propria cartella" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
