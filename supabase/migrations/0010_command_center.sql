-- Command Center: the admin home dashboard. Everything on it comes from these
-- tables, so an outside agent (Moe) can keep it current with plain SQL.
-- See docs/command-center.md for the insert/update recipes.
--
-- Admin only: RLS is on with no policies, anon/authenticated get nothing, and
-- only the server (service_role) and the database owner can read or write.
-- updated_at is set automatically on every insert and update.

create or replace function public.cc_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Lists: Needs my action now, Heads ups, Moving or done, Upcoming.
create table if not exists public.cc_items (
  id          uuid primary key default gen_random_uuid(),
  section     text not null check (section in ('action', 'heads_up', 'moving', 'upcoming')),
  client      text check (char_length(client) <= 80),
  title       text not null check (char_length(title) between 1 and 200),
  detail      text check (char_length(detail) <= 2000),
  status      text check (char_length(status) <= 40),
  priority    smallint not null default 2 check (priority between 1 and 3),
  due_date    date,
  due_time    time,
  kind        text check (kind in ('shoot', 'meeting', 'deadline', 'other')),
  owner       text check (char_length(owner) <= 60),
  link        text check (char_length(link) <= 1000),
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists cc_items_section_idx on public.cc_items(section, archived, priority, due_date);

-- Money: one row per invoice. Totals on the page are added up from these.
create table if not exists public.cc_invoices (
  id          uuid primary key default gen_random_uuid(),
  client      text not null check (char_length(client) between 1 and 80),
  label       text check (char_length(label) <= 120),
  amount      numeric(10,2) not null check (amount >= 0),
  status      text not null default 'sent' check (status in ('draft', 'sent', 'overdue', 'paid', 'void')),
  issued_on   date,
  due_date    date,
  paid_on     date,
  note        text check (char_length(note) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists cc_invoices_client_idx on public.cc_invoices(client, status);

-- Clients: one card per client with current issues and next steps.
create table if not exists public.cc_clients (
  client      text primary key check (char_length(client) between 1 and 80),
  health      text not null default 'good' check (health in ('good', 'watch', 'at_risk')),
  summary     text check (char_length(summary) <= 500),
  issues      text[] not null default '{}',
  next_steps  text[] not null default '{}',
  sort        int not null default 0,
  active      boolean not null default true,
  updated_at  timestamptz not null default now()
);

-- Team status: one row per bot / teammate.
create table if not exists public.cc_team (
  name        text primary key check (char_length(name) between 1 and 60),
  role        text check (char_length(role) <= 120),
  state       text not null default 'ok' check (state in ('ok', 'working', 'blocked', 'offline')),
  status      text check (char_length(status) <= 500),
  sort        int not null default 0,
  updated_at  timestamptz not null default now()
);

-- Extra headline numbers (optional), shown as tiles at the top of Money.
create table if not exists public.cc_metrics (
  key         text primary key check (key ~ '^[a-z0-9_]{1,60}$'),
  label       text not null check (char_length(label) between 1 and 60),
  value       text not null check (char_length(value) <= 40),
  note        text check (char_length(note) <= 200),
  sort        int not null default 0,
  updated_at  timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['cc_items', 'cc_invoices', 'cc_clients', 'cc_team', 'cc_metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.cc_touch()', t || '_touch', t);
  end loop;
end $$;

-- Starting client cards (empty; Moe fills issues and next steps).
insert into public.cc_clients (client, sort) values
  ('FurnitureLand / Quality Furniture', 1),
  ('Crema Cafe', 2),
  ('Foreign Fleet', 3)
on conflict (client) do nothing;
