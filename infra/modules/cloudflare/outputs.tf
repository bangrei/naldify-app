output "zone_id" {
  description = "Inject as CLOUDFLARE_ZONE_ID."
  value       = local.resolved_zone
}

output "zone_name" {
  value = var.zone_name
}

output "account_id" {
  description = "Inject as CLOUDFLARE_ACCOUNT_ID."
  value       = var.account_id
}

output "api_token_env_var" {
  description = "Env var name for the API token (value never in repo)."
  value       = "CLOUDFLARE_API_TOKEN"
}

output "ops_notes" {
  value = terraform_data.cloudflare_ops_notes.output
}
