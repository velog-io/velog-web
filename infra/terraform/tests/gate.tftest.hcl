mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
  mock_resource "aws_ecr_repository" {
    override_during = plan
    defaults        = { repository_url = "111122223333.dkr.ecr.ap-northeast-2.amazonaws.com/velog-web" }
  }
  mock_resource "aws_elasticache_replication_group" {
    override_during = plan
    defaults        = { primary_endpoint_address = "velog-web-redis.example.com" }
  }
}

variables {
  aws_region          = "ap-northeast-2"
  vpc_id              = "vpc-00000000000000001"
  private_subnet_ids  = ["subnet-00000000000000001", "subnet-00000000000000002"]
  public_subnet_ids   = ["subnet-00000000000000003", "subnet-00000000000000004"]
  acm_certificate_arn = "arn:aws:acm:ap-northeast-2:111122223333:certificate/00000000-0000-0000-0000-000000000001"
  redis_mode          = "none"
}

run "ecs_enforces_with_ssm_references" {
  command = plan
  variables {
    redis_mode = "elasticache"
  }
  assert {
    condition = aws_elasticache_replication_group.redis[0].transit_encryption_enabled && one([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].environment :
      item.value if item.name == "REDIS_URL"
    ]) == "rediss://velog-web-redis.example.com:6379"
    error_message = "ECS must use TLS with the new ElastiCache primary endpoint."
  }
  assert {
    condition = one([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].environment :
      item.value if item.name == "TURNSTILE_GATE_MODE"
    ]) == "enforce"
    error_message = "The first ECS revision must enforce Turnstile."
  }
  assert {
    condition = one([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].environment :
      item.value if item.name == "GEOIP_BUCKET"
    ]) == aws_s3_bucket.geoip.bucket && jsondecode(aws_iam_role_policy.geoip_reader.policy).Statement[0].Action == "s3:GetObject"
    error_message = "ECS must read GeoIP from the private bucket."
  }
  assert {
    condition = {
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets :
      item.name => item.valueFrom
      } == {
      for name in ["GA_CLIENT_EMAIL", "GA_PRIVATE_KEY", "GA_PROPERTY_ID", "TRAFFIC_POLICY", "TURNSTILE_GATE_SECRET", "TURNSTILE_GATE_SITE_KEY", "TURNSTILE_GATE_SECRET_KEY"] :
      name => "arn:aws:ssm:ap-northeast-2:111122223333:parameter/velog-web/${name}"
    }
    error_message = "ECS must resolve GA4, traffic policy and Turnstile parameters at task startup."
  }
  assert {
    condition = toset(jsondecode(aws_iam_role_policy.secrets[0].policy).Statement[0].Resource) == toset([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets : item.valueFrom
    ])
    error_message = "Execution-role access must match the task's SSM references."
  }
}

run "preserve_existing_secret_arns" {
  command = plan
  variables {
    name_prefix = "velog-stage"
    secrets = {
      TURNSTILE_GATE_SECRET_KEY = "arn:aws:secretsmanager:ap-northeast-2:111122223333:secret:turnstile-abcdef"
      CACHE_PURGE_API_KEY       = "arn:aws:ssm:ap-northeast-2:111122223333:parameter/cache-purge"
    }
  }
  assert {
    condition = alltrue([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets :
      item.valueFrom == lookup(var.secrets, item.name, "arn:aws:ssm:ap-northeast-2:111122223333:parameter/velog-stage/${item.name}")
    ]) && length(jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets) == 8
    error_message = "Custom ARNs must override defaults without dropping other secrets."
  }
  assert {
    condition = toset(flatten([
      for statement in jsondecode(aws_iam_role_policy.secrets[0].policy).Statement : statement.Resource
      ])) == toset([
      for item in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets : item.valueFrom
    ])
    error_message = "Execution-role access must match SSM and Secrets Manager overrides."
  }
}

run "reject_plaintext_gate_secret_key" {
  command = plan
  variables {
    environment = { TURNSTILE_GATE_SECRET_KEY = "example" }
  }
  expect_failures = [var.environment]
}

run "reject_plaintext_geoip_credentials" {
  command = plan
  variables {
    environment = { GEOIPUPDATE_LICENSE_KEY = "example" }
  }
  expect_failures = [var.environment]
}

run "reject_plaintext_ga_private_key" {
  command = plan
  variables {
    environment = { GA_PRIVATE_KEY = "example" }
  }
  expect_failures = [var.environment]
}

run "reject_plaintext_traffic_policy" {
  command = plan
  variables {
    environment = { TRAFFIC_POLICY = "example" }
  }
  expect_failures = [var.environment]
}
