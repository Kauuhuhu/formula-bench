-- Run this once in Supabase: SQL Editor > New query > paste > Run.

create table if not exists public.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  blob text not null,
  updated_at timestamptz default now()
);
alter table public.accounts enable row level security;

create policy "own row read"   on public.accounts for select using (auth.uid() = user_id);
create policy "own row insert" on public.accounts for insert with check (auth.uid() = user_id);
create policy "own row update" on public.accounts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own row delete" on public.accounts for delete using (auth.uid() = user_id);

-- Private bucket for uploaded syllabi (4 MB limit per file).
insert into storage.buckets (id, name, public, file_size_limit)
values ('syllabi', 'syllabi', false, 4194304)
on conflict (id) do nothing;

create policy "own files read"   on storage.objects for select using (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files insert" on storage.objects for insert with check (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files delete" on storage.objects for delete using (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
