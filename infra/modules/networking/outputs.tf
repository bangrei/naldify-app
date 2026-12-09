output "vpc_id" {
  value = aws_vpc.this.id
}

output "vpc_cidr" {
  value = aws_vpc.this.cidr_block
}

output "public_subnet_ids" {
  value = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  value = aws_subnet.private[*].id
}

output "alb_security_group_id" {
  value = aws_security_group.alb.id
}

output "control_plane_security_group_id" {
  value = aws_security_group.control_plane.id
}

output "workers_security_group_id" {
  value = aws_security_group.workers.id
}

output "functions_security_group_id" {
  value = aws_security_group.functions.id
}

output "postgres_security_group_id" {
  value = aws_security_group.postgres.id
}

output "redis_security_group_id" {
  value = aws_security_group.redis.id
}

output "nat_gateway_enabled" {
  value = var.enable_nat_gateway
}
