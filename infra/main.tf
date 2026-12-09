# Naldify Phase 0 — single-region MVP infra (OpenTofu / Terraform)
#
# Provider choice (opinionated default):
#   AWS  — VPC, RDS Postgres 16, ElastiCache Redis 7, ECS Fargate compute sketches
#   Cloudflare — R2 artifacts (preferred), zone/API token vars for CDN/TLS/purge
#
# App stack remains TypeScript (Hono/Next/workers). This directory is HCL only.
# Applying live cloud resources is optional; local docker-compose covers day-to-day.

locals {
  name_prefix = "${var.project_name}-${var.environment}"
}

module "networking" {
  source = "./modules/networking"

  project_name       = var.project_name
  environment        = var.environment
  vpc_cidr           = var.vpc_cidr
  availability_zones = var.availability_zones
  enable_nat_gateway = var.enable_nat_gateway
}

module "postgres" {
  source = "./modules/postgres"

  project_name      = var.project_name
  environment       = var.environment
  vpc_id            = module.networking.vpc_id
  subnet_ids        = module.networking.private_subnet_ids
  security_group_id = module.networking.postgres_security_group_id
  instance_class    = var.postgres_instance_class
  db_name           = var.postgres_db_name
  username          = var.postgres_username
  password          = var.postgres_password
}

module "redis" {
  source = "./modules/redis"

  project_name      = var.project_name
  environment       = var.environment
  vpc_id            = module.networking.vpc_id
  subnet_ids        = module.networking.private_subnet_ids
  security_group_id = module.networking.redis_security_group_id
  node_type         = var.redis_node_type
}

module "object_storage" {
  source = "./modules/object-storage"

  project_name          = var.project_name
  environment           = var.environment
  bucket_name           = var.artifact_bucket_name
  use_cloudflare_r2     = var.use_cloudflare_r2
  cloudflare_account_id = var.cloudflare_account_id
  aws_region            = var.aws_region
}

module "cloudflare" {
  source = "./modules/cloudflare"

  project_name = var.project_name
  environment  = var.environment
  account_id   = var.cloudflare_account_id
  zone_id      = var.cloudflare_zone_id
  zone_name    = var.cloudflare_zone_name
}

# Shared ECS cluster + IAM roles for compute sketches
resource "aws_ecs_cluster" "mvp" {
  count = var.create_compute ? 1 : 0

  name = "${local.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_iam_role" "ecs_execution" {
  count = var.create_compute ? 1 : 0

  name = "${local.name_prefix}-ecs-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_execution" {
  count = var.create_compute ? 1 : 0

  role       = aws_iam_role.ecs_execution[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "ecs_task" {
  count = var.create_compute ? 1 : 0

  name = "${local.name_prefix}-ecs-task"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

module "compute_control_plane" {
  count  = var.create_compute ? 1 : 0
  source = "./modules/compute-control-plane"

  project_name           = var.project_name
  environment            = var.environment
  vpc_id                 = module.networking.vpc_id
  private_subnet_ids     = module.networking.private_subnet_ids
  public_subnet_ids      = module.networking.public_subnet_ids
  alb_security_group_id  = module.networking.alb_security_group_id
  task_security_group_id = module.networking.control_plane_security_group_id
  desired_count          = var.control_plane_desired_count
  cpu                    = var.control_plane_cpu
  memory                 = var.control_plane_memory
  container_image        = var.container_image_api
  cluster_arn            = aws_ecs_cluster.mvp[0].arn
  execution_role_arn     = aws_iam_role.ecs_execution[0].arn
  task_role_arn          = aws_iam_role.ecs_task[0].arn
}

module "compute_workers" {
  count  = var.create_compute ? 1 : 0
  source = "./modules/compute-workers"

  project_name           = var.project_name
  environment            = var.environment
  private_subnet_ids     = module.networking.private_subnet_ids
  task_security_group_id = module.networking.workers_security_group_id
  desired_count          = var.worker_desired_count
  cpu                    = var.worker_cpu
  memory                 = var.worker_memory
  container_image        = var.container_image_worker
  cluster_arn            = aws_ecs_cluster.mvp[0].arn
  execution_role_arn     = aws_iam_role.ecs_execution[0].arn
  task_role_arn          = aws_iam_role.ecs_task[0].arn
}

module "compute_functions" {
  count  = var.create_compute ? 1 : 0
  source = "./modules/compute-functions"

  project_name                    = var.project_name
  environment                     = var.environment
  vpc_id                          = module.networking.vpc_id
  private_subnet_ids              = module.networking.private_subnet_ids
  task_security_group_id          = module.networking.functions_security_group_id
  control_plane_security_group_id = module.networking.control_plane_security_group_id
  desired_count                   = var.functions_desired_count
  cpu                             = var.functions_cpu
  memory                          = var.functions_memory
  container_image                 = var.container_image_functions
  cluster_arn                     = aws_ecs_cluster.mvp[0].arn
  execution_role_arn              = aws_iam_role.ecs_execution[0].arn
  task_role_arn                   = aws_iam_role.ecs_task[0].arn
}
