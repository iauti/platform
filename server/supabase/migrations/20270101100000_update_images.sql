-- Images for the update screen (spec §6.0), uploaded in the dashboard.
--
-- Public bucket: the apps load these without a key. Served at
-- https://api.iautilabs.com/images/<project id>/<file> (apps/api-proxy), so a manifest never
-- names the backend. Members upload into their project's folder; names are random, so a file
-- never changes once written and caches can keep it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('appops-images', 'appops-images', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "appops: members upload update images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'appops-images' and ops.is_member_folder((storage.foldername(name))[1]));

create policy "appops: members list update images" on storage.objects
  for select to authenticated
  using (bucket_id = 'appops-images' and ops.is_member_folder((storage.foldername(name))[1]));

create policy "appops: members delete update images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'appops-images' and ops.is_member_folder((storage.foldername(name))[1]));
