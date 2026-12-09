output "provider" {
  value = var.use_cloudflare_r2 ? "cloudflare_r2" : "aws_s3"
}

output "bucket_name" {
  value = var.use_cloudflare_r2 ? cloudflare_r2_bucket.artifacts[0].name : aws_s3_bucket.artifacts[0].id
}

output "s3_endpoint" {
  description = "S3-compatible endpoint for the app (R2 account endpoint or regional S3)."
  value = var.use_cloudflare_r2 ? (
    var.cloudflare_account_id != "" ? "https://${var.cloudflare_account_id}.r2.cloudflarestorage.com" : "https://<account_id>.r2.cloudflarestorage.com"
  ) : "https://s3.${var.aws_region}.amazonaws.com"
}

output "s3_region" {
  value = var.use_cloudflare_r2 ? "auto" : var.aws_region
}

output "s3_force_path_style" {
  # R2 and MinIO-style endpoints typically want path-style; AWS virtual-host is fine.
  value = var.use_cloudflare_r2
}
