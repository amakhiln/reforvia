-- Reference notes for the Coach (trainer-course material). Shared by every user and read-only: rows are loaded by a
-- migration (see scripts/import_asap.py), never written by the app or an agent. The table has no select grant: the only way
-- in is search_knowledge(), which returns at most 3 matching chunks, so the notes cannot be dumped over REST.

create table public.knowledge (
  id          uuid primary key default gen_random_uuid(),
  source      text not null,                -- e.g. 'asap-kerala-fitness-trainer'
  module      integer not null,
  section     text not null,                -- the source's own numbering, e.g. '3.4'
  title       text not null,
  body        text not null,
  tags        text[] not null default '{}',
  source_note text not null,                -- who wrote it and how it reached us
  fts         tsvector generated always as (
                setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', body), 'B')
              ) stored,
  unique (source, section, title)
);

create index knowledge_fts_idx on public.knowledge using gin (fts);

alter table public.knowledge enable row level security;
revoke all on public.knowledge from public, anon, authenticated;

-- shortcut: full-text search only, upgrade to pgvector if evals show poor recall.
create or replace function public.search_knowledge(q text, lim integer default 3)
returns table (title text, section text, body text, source_note text)
language sql
stable
security definer
set search_path = public
as $$
  with p as (select websearch_to_tsquery('english', left(btrim(coalesce(q, '')), 200)) as tsq)
  select k.title, k.section, k.body, k.source_note
  from public.knowledge k, p
  where p.tsq::text <> '' and k.fts @@ p.tsq
  order by ts_rank(k.fts, p.tsq) desc, k.section, k.title
  limit least(greatest(coalesce(lim, 3), 1), 3);
$$;

revoke all on function public.search_knowledge(text, integer) from public, anon;
grant execute on function public.search_knowledge(text, integer) to authenticated;
