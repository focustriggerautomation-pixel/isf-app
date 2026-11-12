-- Task evidence accepts photos only (security review, 28 Oct 2026).
-- "image/*" also admitted SVG, which can carry script that runs when the file
-- is opened in a browser from the storage domain. The app always uploads JPEG;
-- the other formats cover photos from other devices.
--
-- Two layers: the bucket's allowed MIME types (enforced by Supabase Storage on
-- upload) and the upload policy's file-name extension (enforced by Postgres).
-- To revert: set allowed_mime_types back to array['image/*'] and recreate
-- evidence_upload without the final extension condition.

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
 where id = 'evidence';

drop policy if exists evidence_upload on storage.objects;
create policy evidence_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = 'taskEvidence'
    and (storage.foldername(name))[3] = auth.uid()::text
    and (select app.is_staff())
    and exists (
      select 1 from public.tasks t
      where t.id::text = (storage.foldername(name))[2] and auth.uid() = any (t.assignee_ids)
    )
    and lower(name) ~ '\.(jpe?g|png|webp|heic|heif)$'
  );
