output "ecr_repository" { value = aws_ecr_repository.app.repository_url }
output "alb_dns" { value = aws_lb.app.dns_name }
output "url" { value = "http://${aws_lb.app.dns_name}" }
output "secret_arn" { value = aws_secretsmanager_secret.env.arn }
