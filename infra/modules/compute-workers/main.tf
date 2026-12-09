# Build worker compute sketch: ECS Fargate (or later EC2 for Docker-in-Docker).
# Plan: 2–4× workers, 4–8 vCPU / 8–16 GB, 50–100 GB ephemeral SSD.
# Needs private-subnet egress (NAT) for git clone + npm.
#
# Note: Fargate does not expose a Docker socket. For MVP Docker builds, either:
#   (1) use privileged EC2/ASG workers (swap launch_type later), or
#   (2) run WORKER_BUILD_MODE=stub / remote builder.
# This module sketches the ECS service shape; adjust launch type when ready.

locals {
  name_prefix = "${var.project_name}-${var.environment}"
  container   = "worker"
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/ecs/${local.name_prefix}-worker"
  retention_in_days = 14
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "${local.name_prefix}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  # Ephemeral storage for clones/artifacts (GiB). Fargate max 200.
  ephemeral_storage {
    size_in_gib = 100
  }

  container_definitions = jsonencode([
    {
      name      = local.container
      image     = var.container_image
      essential = true
      command   = ["node", "--version"] # replace with worker entrypoint
      environment = [
        { name = "WORKER_SLOTS", value = "1" },
        { name = "BUILD_JOBS_STREAM", value = "build.jobs" },
        { name = "BUILD_JOBS_GROUP", value = "build-workers" },
        { name = "WORKER_BUILD_MODE", value = "auto" },
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.worker.name
          awslogs-region        = data.aws_region.current.name
          awslogs-stream-prefix = "worker"
        }
      }
    }
  ])
}

data "aws_region" "current" {}

resource "aws_ecs_service" "worker" {
  name            = "${local.name_prefix}-worker"
  cluster         = var.cluster_arn
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.task_security_group_id]
    assign_public_ip = false
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }
}
