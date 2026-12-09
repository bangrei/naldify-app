output "endpoint" {
  value = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "db_name" {
  value = aws_db_instance.this.db_name
}

output "username" {
  value = aws_db_instance.this.username
}

output "password" {
  value     = var.password != null ? var.password : random_password.master[0].result
  sensitive = true
}

output "database_url" {
  description = "Inject as DATABASE_URL (prefer Secrets Manager in real deploys)."
  value       = "postgres://${aws_db_instance.this.username}:${var.password != null ? var.password : random_password.master[0].result}@${aws_db_instance.this.address}:${aws_db_instance.this.port}/${aws_db_instance.this.db_name}"
  sensitive   = true
}
