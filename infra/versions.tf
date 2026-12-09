terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Default: local state (fine for dogfood). For shared envs, uncomment and
  # create the bucket/table out-of-band — never put credentials in this file.
  #
  # backend "s3" {
  #   bucket         = "naldify-tofu-state"
  #   key            = "mvp/terraform.tfstate"
  #   region         = "us-east-1"
  #   dynamodb_table = "naldify-tofu-locks"
  #   encrypt        = true
  # }
}
