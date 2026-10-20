-- Run this migration in the Supabase project used by the app.
-- Transport updates are public, source-attributed records. Only the
-- server-side collector writes; app clients can read them under RLS.
create table if not exists public.transport_news (
  id uuid primary key default gen_random_uuid(),
  source_kind text not null check (source_kind in ('x', 'news', 'operator')),
  external_id text not null,
  source_name text not null,
  source_handle text,
  source_url text not null,
  item_url text not null,
  operator_name text,
  area_name text not null default 'Western Cape',
  headline text,
  content text not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_kind, external_id)
);

create index if not exists transport_news_published_at_idx
  on public.transport_news (published_at desc nulls last, created_at desc);

create index if not exists transport_news_area_idx
  on public.transport_news (area_name);

alter table public.transport_news enable row level security;

grant select on public.transport_news to anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'transport_news'
      and policyname = 'Transport news is publicly readable'
  ) then
    create policy "Transport news is publicly readable"
      on public.transport_news
      for select
      to anon, authenticated
      using (true);
  end if;
end
$$;
