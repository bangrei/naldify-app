# Cloudflare zone + API token wiring for custom hostnames, SSL, cache purge.
#
# Tokens are NEVER stored in state via this module — set CLOUDFLARE_API_TOKEN
# in the environment (or a secret store) when running OpenTofu and when
# deploying the control plane.
#
# Required token permissions (create in CF dashboard → My Profile → API Tokens):
#   Zone: Zone:Read, SSL and Certificates:Edit, Cache Purge:Purge
#   Account: Cloudflare R2 as needed for object storage module
#
# This module documents + optionally looks up an existing zone. DNS records
# for *.naldify.app / custom hostnames are owned by the app (Phase 3).

locals {
  name_prefix   = "${var.project_name}-${var.environment}"
  zone_lookup   = var.zone_id == "" && var.zone_name != ""
  resolved_zone = var.zone_id != "" ? var.zone_id : (
    length(data.cloudflare_zone.apex) > 0 ? data.cloudflare_zone.apex[0].id : ""
  )
}

# cloudflare/cloudflare ~> 4.x: lookup by name
data "cloudflare_zone" "apex" {
  count = local.zone_lookup ? 1 : 0
  name  = var.zone_name
}

# Placeholder notes for ops — no live Cloudflare mutation required for Phase 0.
# Dry-run scripts can read outputs.zone_id + env token.
resource "terraform_data" "cloudflare_ops_notes" {
  input = {
    zone_id       = local.resolved_zone
    zone_name     = var.zone_name
    account_id    = var.account_id
    api_token_env = "CLOUDFLARE_API_TOKEN"
    app_env_vars = [
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_ZONE_ID",
      "CLOUDFLARE_ACCOUNT_ID",
    ]
    token_scopes = [
      "Zone.Zone:Read",
      "Zone.SSL and Certificates:Edit",
      "Zone.Cache Purge:Purge",
    ]
  }
}
