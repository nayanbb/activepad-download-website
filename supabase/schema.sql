-- Run this in Supabase SQL Editor.
create table if not exists public.releases (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  release_notes text,
  file_path text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  created_at timestamptz not null default now()
);

alter table public.releases enable row level security;
alter table public.support_tickets enable row level security;

-- Public can read only the currently published release.
create policy "Public can read active releases"
on public.releases for select
to anon, authenticated
using (is_active = true);

-- Public users can create support requests, but cannot read other users' tickets.
create policy "Anyone can submit support tickets"
on public.support_tickets for insert
to anon, authenticated
with check (
  length(name) between 1 and 100 and
  length(email) between 3 and 254 and
  length(subject) between 1 and 150 and
  length(message) between 5 and 5000
);

-- Admin-only management policies are intentionally not granted to public roles.
-- Manage releases and tickets through a trusted server-side admin implementation
-- or add policies restricted to a dedicated admin role after setup.

-- Create a Storage bucket named apk-releases in the Supabase dashboard.
-- For a public bucket, allow public downloads. Restrict uploads to authenticated
-- admins using Storage policies; do not allow public uploads.
