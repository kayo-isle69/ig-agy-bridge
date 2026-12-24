-- Run once in your Supabase SQL Editor for ig-agy-bridge
-- RLS is enabled with ZERO public policies so only the Vercel service_role key can read/write.

create table if not exists public.ig_jobs (
  id uuid primary key default gen_random_uuid(),
  mid text not null unique,
  sender_id text not null,
  recipient_id text not null default '',
  text text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  discovery_only boolean not null default false,
  event_timestamp bigint not null default 0,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  result_summary text not null default '',
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  completed_at timestamptz
);

create index if not exists idx_ig_jobs_status_created
  on public.ig_jobs (status, created_at asc);

create table if not exists public.ig_media (
  token text primary key,
  content_type text not null,
  data_base64 text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ig_media_expires
  on public.ig_media (expires_at);

alter table public.ig_jobs enable row level security;
alter table public.ig_media enable row level security;
