-- 002_sessions.sql: sessions, images, strip types, env context, analysis results, thresholds.
-- Does NOT touch devices / readings. Run after schema.sql.
create table if not exists public.strip_types (
  id text primary key, label text not null, analysis_supported boolean not null default false,
  notes text, created_at timestamptz not null default now());
insert into public.strip_types (id, label, analysis_supported, notes) values
  ('ph', 'pH strip (1-14)', false, 'Enabled only after a calibrated reference chart is loaded in the pipeline')
on conflict (id) do nothing;

create table if not exists public.test_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  strip_type text not null references public.strip_types(id),
  device_id text,
  lot_number text, item_description text,
  status text not null default 'open' check (status in ('open','captured','analysed','reported')),
  server_created_at timestamptz not null default now());

create table if not exists public.test_images (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.test_sessions(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('original','roi','screenshot')),
  step text, storage_path text not null unique, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  captured_at_device timestamptz, server_created_at timestamptz not null default now());

create table if not exists public.session_env_context (
  session_id uuid primary key references public.test_sessions(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id),
  sync_status text not null check (sync_status in ('fresh','stale','missing')),
  reading_time timestamptz, capture_time timestamptz, delta_s numeric,
  temperature_c numeric, humidity_pct numeric, lux numeric, lux_source text check (lux_source in ('REAL','SIM','HOLD')),
  max_interval_s numeric not null, warnings jsonb not null default '[]');

create table if not exists public.analysis_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.test_sessions(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id),
  status text not null, model_version text, result jsonb not null, quality jsonb, features jsonb,
  pipeline_version text, server_created_at timestamptz not null default now());

create table if not exists public.quality_thresholds (
  key text primary key, value numeric not null, status text not null default 'uncalibrated defaults');
insert into public.quality_thresholds (key, value) values
  ('min_sharpness',100),('min_exposure',60),('max_exposure',200),('max_glare_ratio',0.02),
  ('min_coverage',0.05),('max_coverage',0.9),('min_roi_visible',0.85),('sync_max_interval_s',10),('stale_after_s',30)
on conflict (key) do nothing;

alter table public.strip_types enable row level security;
alter table public.test_sessions enable row level security;
alter table public.test_images enable row level security;
alter table public.session_env_context enable row level security;
alter table public.analysis_results enable row level security;
alter table public.quality_thresholds enable row level security;

create policy strip_types_read on public.strip_types for select to authenticated using (true);
create policy thresholds_read on public.quality_thresholds for select to authenticated using (true);
create policy sessions_own on public.test_sessions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy images_own on public.test_images for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy env_own on public.session_env_context for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy results_own on public.analysis_results for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Evidence images are immutable once stored.
create or replace function public.block_mutation() returns trigger language plpgsql as $$
begin raise exception '% on % is not allowed (append-only)', tg_op, tg_table_name; end $$;
create trigger test_images_immutable before update or delete on public.test_images for each row execute function public.block_mutation();

-- Private bucket; path convention: <user_id>/<session_id>/<file>
insert into storage.buckets (id, name, public) values ('evidence','evidence', false) on conflict (id) do update set public = false;
create policy evidence_rw_own on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text);
create policy evidence_read_own on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text);
-- No update/delete policies on storage.objects: evidence files cannot be overwritten or removed by users.
