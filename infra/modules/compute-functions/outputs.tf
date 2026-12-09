output "internal_nlb_dns_name" {
  description = "Point control-plane origin function proxy at this host:8080."
  value       = aws_lb.functions.dns_name
}

output "service_name" {
  value = aws_ecs_service.functions.name
}

output "task_definition_arn" {
  value = aws_ecs_task_definition.functions.arn
}
