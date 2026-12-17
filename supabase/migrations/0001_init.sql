-- LeafAuth Multi-Tenant Auth-as-a-Service Schema
-- Applied to Supabase Postgres 17

create table if not exists public.internal_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.developers (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  plan text not null default 'free' check (plan in ('free', 'pro', 'enterprise')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.developer_sessions (
  id text primary key,
  developer_id text not null references public.developers(id) on delete cascade,
  token_hash text not null unique,
  ip_address text,
  user_agent text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists developer_sessions_developer_id_idx on public.developer_sessions (developer_id);
create index if not exists developer_sessions_expires_at_idx on public.developer_sessions (expires_at);

create table if not exists public.projects (
  id text primary key,
  developer_id text not null references public.developers(id) on delete cascade,
  name text not null,
  slug text not null,
  publishable_key text not null unique,
  secret_key_hash text not null,
  secret_key_prefix text not null,
  allowed_origins text[] not null default '{}',
  jwks_kid text not null,
  jwks_public_jwk jsonb not null,
  jwks_private_key_enc text not null,
  theme_config jsonb not null default '{}'::jsonb,
  auth_config jsonb not null default '{}'::jsonb,
  oauth_secrets_enc jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (developer_id, slug)
);
create index if not exists projects_developer_id_idx on public.projects (developer_id);

create table if not exists public.end_users (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  email text not null,
  display_name text,
  avatar_url text,
  password_hash text,
  email_verified boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  app_metadata jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'banned', 'disabled')),
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, email)
);
create index if not exists end_users_project_created_idx on public.end_users (project_id, created_at desc);

create table if not exists public.user_identities (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id text not null references public.end_users(id) on delete cascade,
  provider text not null check (provider in ('google', 'github')),
  provider_user_id text not null,
  provider_email text,
  profile_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (project_id, provider, provider_user_id)
);
create index if not exists user_identities_user_id_idx on public.user_identities (user_id);
create index if not exists user_identities_project_id_idx on public.user_identities (project_id);

create table if not exists public.user_sessions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id text not null references public.end_users(id) on delete cascade,
  family_id text not null,
  refresh_token_hash text not null unique,
  ip_address text,
  user_agent text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_sessions_project_user_idx on public.user_sessions (project_id, user_id);
create index if not exists user_sessions_family_id_idx on public.user_sessions (family_id);
create index if not exists user_sessions_expires_at_idx on public.user_sessions (expires_at);

create table if not exists public.verification_tokens (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id text references public.end_users(id) on delete cascade,
  email text not null,
  type text not null check (type in ('otp_signin', 'email_verify', 'password_reset', 'oauth_state', 'oauth_exchange')),
  token_hash text not null unique,
  payload jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists verification_tokens_lookup_idx on public.verification_tokens (project_id, email, type);
create index if not exists verification_tokens_user_id_idx on public.verification_tokens (user_id);
create index if not exists verification_tokens_expires_at_idx on public.verification_tokens (expires_at);

create table if not exists public.audit_logs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id text references public.end_users(id) on delete set null,
  event text not null,
  status text not null default 'success' check (status in ('success', 'failure')),
  ip_address text,
  user_agent text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_project_created_idx on public.audit_logs (project_id, created_at desc);
create index if not exists audit_logs_user_id_idx on public.audit_logs (user_id);

create table if not exists public.rate_limits (
  rate_key text primary key,
  count integer not null default 1,
  window_expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index if not exists rate_limits_expires_idx on public.rate_limits (window_expires_at);

alter table public.internal_config enable row level security;
alter table public.developers enable row level security;
alter table public.developer_sessions enable row level security;
alter table public.projects enable row level security;
alter table public.end_users enable row level security;
alter table public.user_identities enable row level security;
alter table public.user_sessions enable row level security;
alter table public.verification_tokens enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limits enable row level security;

revoke all on table public.internal_config from anon, authenticated, public;
revoke all on table public.developers from anon, authenticated, public;
revoke all on table public.developer_sessions from anon, authenticated, public;
revoke all on table public.projects from anon, authenticated, public;
revoke all on table public.end_users from anon, authenticated, public;
revoke all on table public.user_identities from anon, authenticated, public;
revoke all on table public.user_sessions from anon, authenticated, public;
revoke all on table public.verification_tokens from anon, authenticated, public;
revoke all on table public.audit_logs from anon, authenticated, public;
revoke all on table public.rate_limits from anon, authenticated, public;
