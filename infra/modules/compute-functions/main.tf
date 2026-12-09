# Node function runtime sketch: internal NLB → ECS Fargate.
# Plan: 1–2× nodes, 2–4 vCPU / 4–8 GB. Origin routes /.naldify/functions/* here.
# Cgroup limits / concurrency caps remain app-level (FUNCTIONS_* env).

locals {
  name_prefix = "${var.project_name}-${var.environment}"
  container   = "functions"
  port        = 8080
}

resource "aws_lb" "functions" {
  name               = "${local.name_prefix}-fn"
  internal           = true
  load_balancer_type = "network"
  subnets            = var.private_subnet_ids

  tags = {
    Name = "${local.name_prefix}-functions-nlb"
  }
}

resource "aws_lb_target_group" "functions" {
  name        = "${local.name_prefix}-fn"
  port        = local.port
  protocol    = "TCP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    protocol = "TCP"
  }
}

resource "aws_lb_listener" "functions" {
  load_balancer_arn = aws_lb.functions.arn
  port              = local.port
  protocol          = "TCP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.functions.arn
  }
}

resource "aws_cloudwatch_log_group" "functions" {
  name              = "/ecs/${local.name_prefix}-functions"
  retention_in_days = 14
}

resource "aws_ecs_task_definition" "functions" {
  family                   = "${local.name_prefix}-functions"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  container_definitions = jsonencode([
    {
      name      = local.container
      image     = var.container_image
      essential = true
      command   = ["node", "--version"] # replace with function runtime entrypoint
      portMappings = [
        {
          containerPort = local.port
          hostPort      = local.port
          protocol      = "tcp"
        }
      ]
      environment = [
        { name = "FUNCTIONS_TIMEOUT_MS", value = "10000" },
        { name = "FUNCTIONS_MAX_CONCURRENCY", value = "10" },
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.functions.name
          awslogs-region        = data.aws_region.current.name
          awslogs-stream-prefix = "functions"
        }
      }
    }
  ])
}

data "aws_region" "current" {}

resource "aws_ecs_service" "functions" {
  name            = "${local.name_prefix}-functions"
  cluster         = var.cluster_arn
  task_definition = aws_ecs_task_definition.functions.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.task_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.functions.arn
    container_name   = local.container
    container_port   = local.port
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }
}
