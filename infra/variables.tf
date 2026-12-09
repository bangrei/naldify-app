variable "project_name" {
  type        = string
  description = "Short name used in resource names and tags."
  default     = "naldify"
}

variable "environment" {
  type        = string
  description = "Environment label (mvp, staging, prod)."
  default     = "mvp"
}

variable "aws_region" {
  type        = string
  description = "Single-region AWS footprint for VPC, RDS, ElastiCache, ECS."
  default     = "us-east-1"
}

variable "vpc_cidr" {
  type        = string
  description = "VPC IPv4 CIDR."
  default     = "10.42.0.0/16"
}

variable "availability_zones" {
  type        = list(string)
  description = "AZs for public/private subnet pairs (min 2 for RDS/ElastiCache)."
  default     = ["us-east-1a", "us-east-1b"]
}

# --- Managed data stores ---

variable "postgres_instance_class" {
  type        = string
  description = "RDS instance class (~1 GB RAM class is fine for dogfood)."
  default     = "db.t4g.micro"
}

variable "postgres_db_name" {
  type        = string
  description = "Initial Postgres database name."
  default     = "naldify"
}

variable "postgres_username" {
  type        = string
  description = "Master username for RDS (password via Secrets Manager / tfvars — not committed)."
  default     = "naldify"
}

variable "postgres_password" {
  type        = string
  description = "Master password. Pass via TF_VAR_postgres_password or secrets.tfvars (gitignored)."
  sensitive   = true
  default     = null
}

variable "redis_node_type" {
  type        = string
  description = "ElastiCache node type."
  default     = "cache.t4g.micro"
}

# --- Object storage (R2 preferred; S3 optional) ---

variable "artifact_bucket_name" {
  type        = string
  description = "R2/S3 bucket for deploy artifacts and build logs."
  default     = "naldify-artifacts"
}

variable "use_cloudflare_r2" {
  type        = bool
  description = "If true, create Cloudflare R2 bucket; if false, create AWS S3 bucket."
  default     = true
}

# --- Cloudflare zone / API (tokens via env, not repo) ---

variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID (also settable via CLOUDFLARE_ACCOUNT_ID)."
  default     = ""
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Existing zone ID for *.naldify.app (create zone out-of-band)."
  default     = ""
}

variable "cloudflare_zone_name" {
  type        = string
  description = "Apex domain for default deploy URLs."
  default     = "naldify.app"
}

# --- Compute sketches (ECS Fargate) ---

variable "control_plane_desired_count" {
  type        = number
  description = "Control-plane API/dashboard tasks (plan: 2)."
  default     = 2
}

variable "control_plane_cpu" {
  type        = number
  description = "Fargate CPU units for control plane (1024 = 1 vCPU). Plan: 2 vCPU."
  default     = 2048
}

variable "control_plane_memory" {
  type        = number
  description = "Fargate memory (MiB) for control plane. Plan: 4–8 GB."
  default     = 4096
}

variable "worker_desired_count" {
  type        = number
  description = "Docker build workers (plan: 2–4)."
  default     = 2
}

variable "worker_cpu" {
  type        = number
  description = "Fargate CPU for build workers. Plan: 4–8 vCPU."
  default     = 4096
}

variable "worker_memory" {
  type        = number
  description = "Fargate memory (MiB) for build workers. Plan: 8–16 GB."
  default     = 8192
}

variable "functions_desired_count" {
  type        = number
  description = "Node function runtime nodes (plan: 1–2)."
  default     = 1
}

variable "functions_cpu" {
  type        = number
  description = "Fargate CPU for function runtime. Plan: 2–4 vCPU."
  default     = 2048
}

variable "functions_memory" {
  type        = number
  description = "Fargate memory (MiB) for function runtime. Plan: 4–8 GB."
  default     = 4096
}

variable "container_image_api" {
  type        = string
  description = "Placeholder image for control-plane tasks (replace after CI publishes)."
  default     = "public.ecr.aws/docker/library/node:20-bookworm"
}

variable "container_image_worker" {
  type        = string
  description = "Placeholder image for build workers."
  default     = "public.ecr.aws/docker/library/node:20-bookworm"
}

variable "container_image_functions" {
  type        = string
  description = "Placeholder image for function runtime."
  default     = "public.ecr.aws/docker/library/node:20-bookworm"
}

variable "enable_nat_gateway" {
  type        = bool
  description = "NAT for private-subnet egress (workers need git/npm). Disable to save cost in dry-run."
  default     = true
}

variable "create_compute" {
  type        = bool
  description = "When false, only networking + data stores + R2/S3 are planned (compute modules skipped)."
  default     = true
}
