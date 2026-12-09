provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "opentofu"
    }
  }
}

# Cloudflare credentials come from env (never commit tokens):
#   CLOUDFLARE_API_TOKEN
# Optional account scoping:
#   CLOUDFLARE_ACCOUNT_ID
provider "cloudflare" {
  # api_token read from CLOUDFLARE_API_TOKEN when unset here
}
