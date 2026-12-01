-- Умная приёмная: изолированные записи и закрытое файловое хранилище.
-- Не изменяет таблицы и пользовательские данные мессенджера.

create table if not exists public.docs_intake_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_kind text not null check (source_kind in ('text', 'file')),
  title text,
  content text,
  original_filename text,
  mime_type text,
  storage_path text,
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'reviewed', 'organized', 'rejected')),
  analysis jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint docs_intake_content_kind_check check (
    (source_kind = 'text' and content is not null and storage_path is null)
    or
    (source_kind = 'file' and storage_path is not null)
  )
);

create index if not exists docs_intake_owner_created_idx
  on public.docs_intake_items (owner_id, created_at desc);

alter table public.docs_intake_items enable row level security;

revoke all on public.docs_intake_items from anon;
revoke update, delete on public.docs_intake_items from authenticated;
grant select, insert on public.docs_intake_items to authenticated;

drop policy if exists "Users read own intake" on public.docs_intake_items;
create policy "Users read own intake"
on public.docs_intake_items for select
to authenticated
using ((select auth.uid()) = owner_id);

drop policy if exists "Users create own intake" on public.docs_intake_items;
create policy "Users create own intake"
on public.docs_intake_items for insert
to authenticated
with check ((select auth.uid()) = owner_id);

drop policy if exists "Users update own intake" on public.docs_intake_items;
drop policy if exists "Users delete own intake" on public.docs_intake_items;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'docs-intake',
  'docs-intake',
  false,
  20971520,
  array[
    'text/plain',
    'text/markdown',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users read own intake files" on storage.objects;
create policy "Users read own intake files"
on storage.objects for select
to authenticated
using (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users upload own intake files" on storage.objects;
create policy "Users upload own intake files"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users delete own intake files" on storage.objects;
create policy "Users delete own intake files"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
