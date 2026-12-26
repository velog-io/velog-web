locals {
  # Only ARNs enter Terraform state. ECS fetches the values on each task start.
  task_secret_names = [
    "GA_CLIENT_EMAIL",
    "GA_PRIVATE_KEY",
    "GA_PROPERTY_ID",
    "TRAFFIC_POLICY",
    "TURNSTILE_GATE_SECRET",
    "TURNSTILE_GATE_SITE_KEY",
    "TURNSTILE_GATE_SECRET_KEY",
  ]
  task_secrets = merge({
    for name in local.task_secret_names :
    name => "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/${name}"
  }, var.secrets)
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${var.name_prefix}"
  retention_in_days = var.log_retention_days
}

resource "aws_ecs_cluster" "app" {
  name = var.name_prefix
  setting {
    name  = "containerInsights"
    value = var.container_insights ? "enabled" : "disabled"
  }
}

resource "aws_ecs_task_definition" "app" {
  family                   = var.name_prefix
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn
  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = var.cpu_architecture
  }
  container_definitions = jsonencode([{
    name         = var.name_prefix
    image        = "${aws_ecr_repository.app.repository_url}:${var.image_tag}"
    essential    = true
    stopTimeout  = 30
    portMappings = [{ containerPort = 3000, protocol = "tcp" }]
    environment = [for name, value in merge(
      var.redis_mode != "none" && !contains(keys(var.secrets), "REDIS_URL") ? { REDIS_URL = local.redis_url } : {},
      var.environment,
      { NODE_ENV = "production", PORT = "3000", HOST = "0.0.0.0", TURNSTILE_GATE_MODE = "enforce", GEOIP_BUCKET = aws_s3_bucket.geoip.bucket }
    ) : { name = name, value = value }]
    secrets = [for name, arn in local.task_secrets : { name = name, valueFrom = arn }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.app.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = var.name_prefix
      }
    }
  }])
}

resource "aws_ecs_service" "app" {
  name                               = var.name_prefix
  cluster                            = aws_ecs_cluster.app.id
  task_definition                    = aws_ecs_task_definition.app.arn
  launch_type                        = "FARGATE"
  desired_count                      = coalesce(var.desired_count, var.min_capacity)
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  health_check_grace_period_seconds  = 60
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.task.id]
    assign_public_ip = var.assign_public_ip
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.app.arn
    container_name   = var.name_prefix
    container_port   = 3000
  }
  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
  depends_on = [
    aws_lb_listener.https, aws_iam_role_policy_attachment.execution,
    aws_iam_role_policy.secrets, aws_iam_role_policy.geoip_reader, aws_vpc_security_group_ingress_rule.task,
    aws_vpc_security_group_egress_rule.task, aws_vpc_security_group_egress_rule.alb
  ]
}

resource "aws_appautoscaling_target" "app" {
  count              = var.enable_autoscaling ? 1 : 0
  min_capacity       = var.min_capacity
  max_capacity       = var.max_capacity
  resource_id        = "service/${aws_ecs_cluster.app.name}/${aws_ecs_service.app.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "app" {
  for_each = var.enable_autoscaling ? merge(
    { CPU = var.cpu_target },
    var.memory_target != null ? { Memory = var.memory_target } : {},
    var.enable_request_scaling ? { Requests = var.requests_per_target } : {}
  ) : {}
  name               = "${var.name_prefix}-${lower(each.key)}"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.app[0].resource_id
  scalable_dimension = aws_appautoscaling_target.app[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.app[0].service_namespace
  target_tracking_scaling_policy_configuration {
    target_value       = each.value
    scale_out_cooldown = 60
    scale_in_cooldown  = 300
    predefined_metric_specification {
      predefined_metric_type = each.key == "Requests" ? "ALBRequestCountPerTarget" : "ECSServiceAverage${each.key}Utilization"
      resource_label         = each.key == "Requests" ? "${aws_lb.app.arn_suffix}/${aws_lb_target_group.app.arn_suffix}" : null
    }
  }
}
