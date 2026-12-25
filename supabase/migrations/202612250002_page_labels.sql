begin;
-- page_number remains the unique reading order. Labels preserve the handwritten
-- numbering, including the two unnumbered continuations after page 3.
alter table public.diary_pages
  add column page_label text not null default '' check (length(page_label) <= 20),
  add column page_notes text not null default '' check (length(page_notes) <= 3000),
  add column source_filename text not null default '' check (length(source_filename) <= 200);
commit;
