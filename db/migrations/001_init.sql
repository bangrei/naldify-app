-- Naldify MVP schema (Phase 0)
-- accounts, sites, deploys, domains, build_jobs (+ deploy_aliases)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  github_login TEXT,
  github_user_id BIGINT UNIQUE,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  repo_full_name TEXT,
  default_branch TEXT NOT NULL DEFAULT 'main',
  github_installation_id BIGINT,
  current_deploy_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, slug)
);

CREATE TYPE deploy_status AS ENUM (
  'queued',
  'building',
  'uploading',
  'ready',
  'failed',
  'purged'
);

CREATE TABLE deploys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  commit_sha TEXT,
  branch TEXT,
  status deploy_status NOT NULL DEFAULT 'queued',
  publish_path TEXT,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  preview_pr INTEGER,
  artifact_key TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

ALTER TABLE sites
  ADD CONSTRAINT sites_current_deploy_id_fkey
  FOREIGN KEY (current_deploy_id) REFERENCES deploys (id) ON DELETE SET NULL;

CREATE TYPE domain_status AS ENUM (
  'pending',
  'verifying',
  'active',
  'failed'
);

CREATE TABLE domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  hostname TEXT NOT NULL,
  status domain_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hostname)
);

CREATE TYPE build_job_status AS ENUM (
  'pending',
  'claimed',
  'running',
  'succeeded',
  'failed',
  'cancelled'
);

CREATE TABLE build_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deploy_id UUID NOT NULL REFERENCES deploys (id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  status build_job_status NOT NULL DEFAULT 'pending',
  worker_id TEXT,
  log_object_key TEXT,
  stream_message_id TEXT,
  attempt INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

CREATE TYPE deploy_alias_kind AS ENUM (
  'production',
  'branch',
  'pr'
);

CREATE TABLE deploy_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  kind deploy_alias_kind NOT NULL,
  name TEXT NOT NULL,
  deploy_id UUID REFERENCES deploys (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, kind, name)
);

CREATE INDEX idx_sites_account_id ON sites (account_id);
CREATE INDEX idx_deploys_site_id ON deploys (site_id);
CREATE INDEX idx_deploys_status ON deploys (status);
CREATE INDEX idx_domains_site_id ON domains (site_id);
CREATE INDEX idx_build_jobs_status ON build_jobs (status);
CREATE INDEX idx_build_jobs_deploy_id ON build_jobs (deploy_id);

-- Dogfood seed account (ops)
INSERT INTO accounts (id, github_login, display_name)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'ops',
  'Naldify Ops'
);
