output "service_name" {
  value = aws_ecs_service.worker.name
}

output "task_definition_arn" {
  value = aws_ecs_task_definition.worker.arn
}

output "docker_runtime_note" {
  value = "Fargate sketch only — use EC2/ASG or remote builder for real Docker builds."
}
