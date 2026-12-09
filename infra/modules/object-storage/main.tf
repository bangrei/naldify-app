# Artifact store: prefer Cloudflare R2 (S3-compatible) when CDN is Cloudflare.
# Set use_cloudflare_r2 = false to provision AWS S3 instead.
#
# R2 access keys are created in the Cloudflare dashboard (or API) and injected
# as S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY — never commit them.

locals {
  name_prefix = "${var.project_name}-${var.environment}"
}

# --- Cloudflare R2 ---

resource "cloudflare_r2_bucket" "artifacts" {
  count = var.use_cloudflare_r2 ? 1 : 0

  account_id = var.cloudflare_account_id
  name       = var.bucket_name
  location   = "ENAM"
}

# --- AWS S3 fallback ---

resource "aws_s3_bucket" "artifacts" {
  count = var.use_cloudflare_r2 ? 0 : 1

  bucket = "${local.name_prefix}-${var.bucket_name}"

  tags = {
    Name = "${local.name_prefix}-artifacts"
  }
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  count = var.use_cloudflare_r2 ? 0 : 1

  bucket = aws_s3_bucket.artifacts[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "artifacts" {
  count = var.use_cloudflare_r2 ? 0 : 1

  bucket = aws_s3_bucket.artifacts[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "artifacts" {
  count = var.use_cloudflare_r2 ? 0 : 1

  bucket = aws_s3_bucket.artifacts[0].id

  versioning_configuration {
    status = "Enabled"
  }
}
