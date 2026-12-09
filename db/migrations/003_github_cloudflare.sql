-- Phase: production GitHub App + Cloudflare metadata
-- Check/comment ids stored as TEXT so stub ids (stub-check-*) work locally.

ALTER TABLE deploys
  ADD COLUMN IF NOT EXISTS github_check_run_id TEXT,
  ADD COLUMN IF NOT EXISTS github_pr_comment_id TEXT;

ALTER TABLE domains
  ADD COLUMN IF NOT EXISTS cloudflare_hostname_id TEXT,
  ADD COLUMN IF NOT EXISTS ssl_status TEXT;
