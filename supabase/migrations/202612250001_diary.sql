-- Additive, diary-only objects. Run once against the chosen project.
begin;
create table public.diary_pages (
  id uuid primary key default gen_random_uuid(),
  page_number integer not null unique check (page_number between 1 and 10000),
  title text not null check (length(title) between 1 and 160),
  entry_date text not null default '' check (length(entry_date) <= 120),
  transcript text not null check (length(transcript) between 1 and 50000),
  needs_review boolean not null default true,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.diary_originals (
  page_id uuid primary key references public.diary_pages(id),
  transcript text not null,
  created_at timestamptz not null default now()
);
create table public.diary_revisions (
  id bigint generated always as identity primary key,
  page_id uuid not null references public.diary_pages(id),
  revision integer not null,
  title text not null,
  entry_date text not null,
  transcript text not null,
  needs_review boolean not null,
  created_at timestamptz not null default now(),
  unique(page_id,revision)
);
create table public.diary_photos (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.diary_pages(id),
  storage_path text not null unique,
  caption text not null default '' check (length(caption) <= 300),
  is_scan boolean not null default false,
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index diary_one_scan_per_page on public.diary_photos(page_id) where is_scan;
create table public.diary_access_attempts (
  fingerprint text primary key,
  attempts integer not null default 1,
  window_start timestamptz not null default now()
);
alter table public.diary_pages enable row level security;
alter table public.diary_originals enable row level security;
alter table public.diary_revisions enable row level security;
alter table public.diary_photos enable row level security;
alter table public.diary_access_attempts enable row level security;
revoke all on public.diary_pages, public.diary_originals, public.diary_revisions, public.diary_photos, public.diary_access_attempts from anon, authenticated;
grant all on public.diary_pages, public.diary_originals, public.diary_revisions, public.diary_photos, public.diary_access_attempts to service_role;
grant usage, select on sequence public.diary_revisions_id_seq to service_role;
grant select on public.diary_pages, public.diary_photos to anon, authenticated;
create policy diary_public_read on public.diary_pages for select to anon, authenticated using (true);
create policy diary_public_photos on public.diary_photos for select to anon, authenticated using (ready);

-- Preserve the first transcription and a full history automatically, including
-- changes made outside the website. No editor endpoint can modify the originals.
create function public.diary_capture_revision() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.diary_originals(page_id,transcript) values(new.id,new.transcript);
  else
    new.revision := old.revision + 1;
    new.updated_at := now();
  end if;
  insert into public.diary_revisions(page_id,revision,title,entry_date,transcript,needs_review)
    values(new.id,new.revision,new.title,new.entry_date,new.transcript,new.needs_review);
  return new;
end $$;
create trigger diary_page_history before insert or update on public.diary_pages for each row execute function public.diary_capture_revision();
-- A BEFORE INSERT history trigger needs deferrable references until page insertion.
alter table public.diary_originals drop constraint diary_originals_page_id_fkey;
alter table public.diary_originals add foreign key(page_id) references public.diary_pages(id) deferrable initially deferred;
alter table public.diary_revisions drop constraint diary_revisions_page_id_fkey;
alter table public.diary_revisions add foreign key(page_id) references public.diary_pages(id) deferrable initially deferred;
create function public.diary_block_history_changes() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Diary originals and revision history are append-only'; end $$;
create trigger diary_immutable_originals before update or delete on public.diary_originals for each row execute function public.diary_block_history_changes();
create trigger diary_immutable_revisions before update or delete on public.diary_revisions for each row execute function public.diary_block_history_changes();
revoke all on function public.diary_capture_revision(), public.diary_block_history_changes() from public, anon, authenticated;

-- Atomic server-side throttling, including requests with the correct passcode.
create function public.diary_allow_attempt(p_fingerprint text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.diary_access_attempts(fingerprint) values(p_fingerprint)
  on conflict(fingerprint) do update set
    attempts = case when diary_access_attempts.window_start < now() - interval '10 minutes' then 1 else diary_access_attempts.attempts + 1 end,
    window_start = case when diary_access_attempts.window_start < now() - interval '10 minutes' then now() else diary_access_attempts.window_start end
  returning attempts into n;
  delete from public.diary_access_attempts where window_start < now() - interval '1 day';
  return n <= 60;
end $$;
revoke all on function public.diary_allow_attempt(text) from public, anon, authenticated;
grant execute on function public.diary_allow_attempt(text) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('diary-images','diary-images',true,12582912,array['image/jpeg','image/png','image/webp']);
-- No public insert/update/delete storage policies. Uploads use signed URLs
-- minted by diary-editor after passcode verification, with random unique paths.
commit;
