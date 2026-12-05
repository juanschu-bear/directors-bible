-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261128223002_private_storage
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('production-media','production-media',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create policy own_media_read on storage.objects for select to authenticated using(bucket_id='production-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy own_media_insert on storage.objects for insert to authenticated with check(bucket_id='production-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy own_media_delete on storage.objects for delete to authenticated using(bucket_id='production-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- No updates: every attempt gets a new immutable object path.
