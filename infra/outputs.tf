output "provider_choice" {
  description = "Documented default for this scaffold."
  value       = "AWS (VPC/RDS/ElastiCache/ECS) + Cloudflare (R2/CDN/TLS)"
}

output "vpc_id" {
  value = module.networking.vpc_id
}

output "private_subnet_ids" {
  value = module.networking.private_subnet_ids
}

output "public_subnet_ids" {
  value = module.networking.public_subnet_ids
}

output "postgres_endpoint" {
  value = module.postgres.endpoint
}

output "redis_url" {
  value = module.redis.redis_url
}

output "artifact_bucket" {
  value = {
    provider            = module.object_storage.provider
    bucket_name         = module.object_storage.bucket_name
    s3_endpoint         = module.object_storage.s3_endpoint
    s3_region           = module.object_storage.s3_region
    s3_force_path_style = module.object_storage.s3_force_path_style
  }
}

output "cloudflare" {
  value = {
    zone_id           = module.cloudflare.zone_id
    zone_name         = module.cloudflare.zone_name
    account_id        = module.cloudflare.account_id
    api_token_env_var = module.cloudflare.api_token_env_var
  }
}

output "control_plane_alb_dns" {
  value = var.create_compute ? module.compute_control_plane[0].alb_dns_name : null
}

output "functions_internal_dns" {
  value = var.create_compute ? module.compute_functions[0].internal_nlb_dns_name : null
}

output "ecs_cluster_name" {
  value = var.create_compute ? aws_ecs_cluster.mvp[0].name : null
}

output "app_env_mapping" {
  description = "How OpenTofu outputs map onto app .env keys (secrets still from secret store)."
  value = {
    DATABASE_URL            = "(sensitive) module.postgres.database_url — use Secrets Manager"
    REDIS_URL               = "output.redis_url"
    S3_BUCKET               = "artifact_bucket.bucket_name"
    S3_ENDPOINT             = "artifact_bucket.s3_endpoint"
    S3_REGION               = "artifact_bucket.s3_region"
    S3_FORCE_PATH_STYLE     = "artifact_bucket.s3_force_path_style"
    S3_ACCESS_KEY_ID        = "(secret) R2 API token access key — never in repo"
    S3_SECRET_ACCESS_KEY    = "(secret) R2 API token secret — never in repo"
    CLOUDFLARE_API_TOKEN    = "(secret) env CLOUDFLARE_API_TOKEN"
    CLOUDFLARE_ZONE_ID      = "cloudflare.zone_id"
    CLOUDFLARE_ACCOUNT_ID   = "cloudflare.account_id"
    GITHUB_APP_PRIVATE_KEY  = "(secret) inject at runtime"
  }
}
