# Managed Postgres 16 (RDS) in private subnets — plan target ~1 GB class for dogfood.

locals {
  name_prefix = "${var.project_name}-${var.environment}"
}

resource "random_password" "master" {
  count = var.password == null ? 1 : 0

  length  = 32
  special = false
}

resource "aws_db_subnet_group" "this" {
  name       = "${local.name_prefix}-pg"
  subnet_ids = var.subnet_ids

  tags = {
    Name = "${local.name_prefix}-pg-subnets"
  }
}

resource "aws_db_parameter_group" "this" {
  name   = "${local.name_prefix}-pg16"
  family = "postgres16"

  tags = {
    Name = "${local.name_prefix}-pg16-params"
  }
}

resource "aws_db_instance" "this" {
  identifier = "${local.name_prefix}-postgres"

  engine               = "postgres"
  engine_version       = "16"
  instance_class       = var.instance_class
  allocated_storage    = 20
  max_allocated_storage = 100
  storage_type         = "gp3"
  storage_encrypted    = true

  db_name  = var.db_name
  username = var.username
  password = var.password != null ? var.password : random_password.master[0].result

  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [var.security_group_id]
  parameter_group_name   = aws_db_parameter_group.this.name
  publicly_accessible    = false
  multi_az               = false

  backup_retention_period = 7
  skip_final_snapshot     = true
  deletion_protection     = false
  apply_immediately       = true

  tags = {
    Name = "${local.name_prefix}-postgres"
  }
}
