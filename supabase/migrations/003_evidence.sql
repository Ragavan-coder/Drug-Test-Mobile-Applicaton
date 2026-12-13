-- 003_evidence.sql: locations, evidence files, append-only audit, report signatures, shares, verification RPC.
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  label text not null check (length(label) between 1 and 120), address text,
  address_source text check (address_source in ('typed','reverse_geocoded')),
  created_at timestamptz not null default now());

create table if not exists public.session_evidence (
  session_id uuid primary key references public.test_sessions(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id),
  location_id uuid references public.locations(id),
  gps_lat double precision check (gps_lat between -90 and 90), gps_lon double precision check (gps_lon between -180 and 180),
  gps_accuracy_m real, gps_permission text not null default 'not_requested' check (gps_permission in ('granted','denied','not_requested')),
  phone_model text, app_version text, operator_name text,
  why jsonb not null default '{}',  -- purpose, case_ref, requester, basis
  server_time timestamptz not null default now());

create table if not exists public.report_signatures (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.test_sessions(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id),
  report_sha256 text not null check (report_sha256 ~ '^[0-9a-f]{64}$'),
  report_path text not null,
  signer_label text not null, signed_at timestamptz not null,
  server_signature text not null, server_algorithm text not null default 'Ed25519',
  operator_binding_hash text not null, operator_signature_path text not null,
  status text not null default 'valid' check (status in ('valid','revoked')),
  created_at timestamptz not null default now());

create table if not exists public.evidence_audit (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.test_sessions(id),
  user_id uuid not null default auth.uid(),
  event text not null check (event in ('capture','analysis','view','export','share','sign')),
  detail jsonb not null default '{}', server_time timestamptz not null default now());

create table if not exists public.report_shares (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.test_sessions(id),
  user_id uuid not null default auth.uid(),
  shared_with uuid references auth.users(id),
  expires_at timestamptz not null, created_at timestamptz not null default now());

alter table public.locations enable row level security;
alter table public.session_evidence enable row level security;
alter table public.report_signatures enable row level security;
alter table public.evidence_audit enable row level security;
alter table public.report_shares enable row level security;

create policy loc_own on public.locations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ev_own on public.session_evidence for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy sig_read on public.report_signatures for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.report_shares s where s.session_id = report_signatures.session_id and s.shared_with = auth.uid() and s.expires_at > now()));
create policy sig_insert on public.report_signatures for insert to authenticated with check (user_id = auth.uid());
create policy audit_read on public.evidence_audit for select to authenticated using (user_id = auth.uid());
create policy audit_insert on public.evidence_audit for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.test_sessions t where t.id = session_id and t.user_id = auth.uid()));
create policy share_own on public.report_shares for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and expires_at <= now() + interval '30 days');

-- Append-only: block UPDATE/DELETE for everyone (including owners) on audit + signatures.
create trigger audit_append_only before update or delete on public.evidence_audit for each row execute function public.block_mutation();
create trigger sig_no_delete before delete on public.report_signatures for each row execute function public.block_mutation();
revoke update, delete on public.evidence_audit from anon, authenticated;

-- Public verification: returns ONLY match flag, signer label and time. No images, no personal data.
create or replace function public.verify_report(p_session uuid, p_sha256 text)
returns table (result text, signer_label text, signed_at timestamptz, status text)
language sql security definer set search_path = public as $$
  select case when s.report_sha256 = lower(p_sha256) and s.status = 'valid' then 'MATCH' else 'NO MATCH' end,
         s.signer_label, s.signed_at, s.status
  from report_signatures s where s.session_id = p_session order by s.created_at desc limit 1;
$$;
revoke all on function public.verify_report(uuid, text) from public;
grant execute on function public.verify_report(uuid, text) to anon, authenticated;
