-- Phase 1: GitHub App installations + dogfood demo site

CREATE TABLE github_installations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  installation_id BIGINT NOT NULL UNIQUE,
  account_login TEXT,
  account_type TEXT,
  suspended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_github_installations_account_id ON github_installations (account_id);

CREATE UNIQUE INDEX idx_sites_repo_full_name
  ON sites (repo_full_name)
  WHERE repo_full_name IS NOT NULL;

-- Demo site for local/dev (ops account from 001_init)
INSERT INTO sites (
  id,
  account_id,
  name,
  slug,
  repo_full_name,
  default_branch
) VALUES (
  '11111111-1111-4111-8111-111111111111',
  '00000000-0000-4000-8000-000000000001',
  'Demo Site',
  'demo',
  'bangrei/naldify-demo',
  'main'
) ON CONFLICT (account_id, slug) DO NOTHING;
