-- Изолированная база для Умной приёмной.
-- Не изменяет существующие таблицы приложения.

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
  updated_at timestamptz not null default now()
);

alter table public.docs_intake_items enable row level security;

grant select, insert, update, delete on public.docs_intake_items to authenticated;

drop policy if exists "Users read own intake" on public.docs_intake_items;
create policy "Users read own intake"
on public.docs_intake_items for select
to authenticated
using (auth.uid() = owner_id);

drop policy if exists "Users create own intake" on public.docs_intake_items;
create policy "Users create own intake"
on public.docs_intake_items for insert
to authenticated
with check (auth.uid() = owner_id);

drop policy if exists "Users update own intake" on public.docs_intake_items;
create policy "Users update own intake"
on public.docs_intake_items for update
to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

drop policy if exists "Users delete own intake" on public.docs_intake_items;
create policy "Users delete own intake"
on public.docs_intake_items for delete
to authenticated
using (auth.uid() = owner_id);

insert into storage.buckets (id, name, public)
values ('docs-intake', 'docs-intake', false)
on conflict (id) do update set public = false;

drop policy if exists "Users read own intake files" on storage.objects;
create policy "Users read own intake files"
on storage.objects for select
to authenticated
using (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users upload own intake files" on storage.objects;
create policy "Users upload own intake files"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users delete own intake files" on storage.objects;
create policy "Users delete own intake files"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'docs-intake'
  and (storage.foldername(name))[1] = auth.uid()::text
);
