-- When the storage sweep (lib/storage-sweep.ts) removed an unfiled brief's
-- media, so it isn't listed again.
alter table public.briefs add column if not exists media_swept_at timestamptz;
