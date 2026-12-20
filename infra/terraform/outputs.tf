output "ecr_repository_url" {
  value = aws_ecr_repository.app.repository_url
}

output "ecr_repository" {
  value = aws_ecr_repository.app.name
}

output "alb_dns_name" {
  value = aws_lb.app.dns_name
}

output "alb_zone_id" {
  value = aws_lb.app.zone_id
}

output "cluster_name" {
  value = aws_ecs_cluster.app.name
}

output "service_name" {
  value = aws_ecs_service.app.name
}

output "task_family" {
  value = aws_ecs_task_definition.app.family
}

output "container_name" {
  value = var.name_prefix
}

output "log_group" {
  value = aws_cloudwatch_log_group.app.name
}

output "deploy_role_arn" {
  value = one(aws_iam_role.deploy[*].arn)
}

output "task_role_arn" {
  value = aws_iam_role.task.arn
}

output "execution_role_arn" {
  value = aws_iam_role.execution.arn
}


output "redis_mode" {
  value = var.redis_mode
}

output "redis_endpoint" {
  value = local.redis_endpoint
}

output "redis_port" {
  value = var.redis_mode == "none" ? null : local.redis_port
}

output "redis_url" {
  value = local.redis_url
}
