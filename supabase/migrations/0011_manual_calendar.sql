-- Content calendar without Buffer: posts are entered and published by hand.
--
-- How a post is stored (one row in calendar_posts):
--   client_id     which client (calendar_clients.id)
--   platforms     any of: instagram, facebook, tiktok, googlebusiness
--   scheduled_at  planned date/time (timestamptz)
--   caption, notes (notes are studio-only)
--   media         uploaded files: [{"url": "...", "name": "...", "isVideo": false}]
--   media_link    a Google Drive / Dropbox link instead of (or as well as) uploads
--   status        idea -> draft -> waiting_approval -> approved -> posted, or skipped
--   posted_links  live post URL per platform: {"instagram": "https://..."}
--   posted_at     when it actually went up
--
-- Approvals: calendar_clients.approvers lists who must approve a client's posts
-- (e.g. {Galal,Marwah} for Crema Cafe). A name that matches an admin's display
-- name approves from the admin side; anyone else approves from the client's
-- share link. Each decision is one row in calendar_post_approvals; a post moves
-- to approved once every approver's latest decision is 'approved'.
--
-- Old Buffer tables (buffer_channels, app_settings buffer_* keys) are left as
-- they are and no longer read. Additive only, except the status rule on
-- calendar_posts (the table was empty when this was written).

alter table public.calendar_posts
  add column if not exists platforms     text[] not null default '{}',
  add column if not exists media         jsonb  not null default '[]'::jsonb,
  add column if not exists media_link    text check (char_length(media_link) <= 600),
  add column if not exists posted_links  jsonb  not null default '{}'::jsonb,
  add column if not exists posted_at     timestamptz;

update public.calendar_posts set status = 'approved' where status = 'scheduled';
update public.calendar_posts set platforms = array[platform] where platforms = '{}' and platform is not null;

alter table public.calendar_posts drop constraint if exists calendar_posts_status_check;
alter table public.calendar_posts
  add constraint calendar_posts_status_check
  check (status in ('idea', 'draft', 'waiting_approval', 'approved', 'posted', 'skipped'));
alter table public.calendar_posts alter column status set default 'draft';

do $$ begin
  alter table public.calendar_posts
    add constraint calendar_posts_platforms_check
    check (platforms <@ array['instagram', 'facebook', 'tiktok', 'googlebusiness']::text[]);
exception when duplicate_object then null; end $$;

create index if not exists calendar_posts_client_when_idx on public.calendar_posts(client_id, scheduled_at);
create index if not exists calendar_posts_status_idx on public.calendar_posts(status, scheduled_at);

alter table public.calendar_clients
  add column if not exists approvers text[] not null default '{}';

create table if not exists public.calendar_post_approvals (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.calendar_posts(id) on delete cascade,
  approver    text not null check (char_length(approver) between 1 and 60),
  decision    text not null check (decision in ('approved', 'changes')),
  note        text check (char_length(note) <= 2000),
  via         text not null default 'admin' check (via in ('admin', 'link')),
  created_at  timestamptz not null default now()
);
create index if not exists calendar_post_approvals_post_idx on public.calendar_post_approvals(post_id, created_at);

alter table public.calendar_post_approvals enable row level security;
grant select, insert, update, delete on public.calendar_post_approvals to service_role;

-- Crema Cafe needs both Galal and Marwah to approve.
update public.calendar_clients set approvers = array['Galal', 'Marwah']
  where lower(name) like 'crema%' and approvers = '{}';
