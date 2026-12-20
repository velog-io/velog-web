mock_provider "aws" {}

variables {
  aws_region          = "ap-northeast-2"
  vpc_id              = "vpc-00000000000000001"
  private_subnet_ids  = ["subnet-00000000000000001", "subnet-00000000000000002"]
  public_subnet_ids   = ["subnet-00000000000000003", "subnet-00000000000000004"]
  acm_certificate_arn = "arn:aws:acm:ap-northeast-2:111122223333:certificate/00000000-0000-0000-0000-000000000001"
  redis_mode          = "none"
}

run "local_first_deploy" {
  command = plan
  variables {
    enable_github_oidc = false
  }
  assert {
    condition     = length(aws_iam_role.deploy) == 0 && length(aws_iam_role_policy.deploy) == 0 && length(data.aws_iam_openid_connect_provider.github) == 0
    error_message = "A local deployment must not require or grant GitHub access."
  }
}

run "cpu_only_defaults" {
  command = plan
  assert {
    condition = (
      aws_ecs_task_definition.app.cpu == "1024" && aws_ecs_task_definition.app.memory == "2048" &&
      aws_appautoscaling_target.app[0].min_capacity == 2 && aws_appautoscaling_target.app[0].max_capacity == 10 &&
      length(aws_appautoscaling_policy.app) == 1 &&
      aws_appautoscaling_policy.app["CPU"].target_tracking_scaling_policy_configuration[0].target_value == 60 &&
      aws_appautoscaling_policy.app["CPU"].target_tracking_scaling_policy_configuration[0].predefined_metric_specification[0].predefined_metric_type == "ECSServiceAverageCPUUtilization"
    )
    error_message = "Default to 1 vCPU, 2 GiB and 2–10 tasks tracking only 60% average CPU."
  }
  assert {
    condition = (
      aws_cloudwatch_metric_alarm.memory.threshold == 80 &&
      aws_cloudwatch_metric_alarm.memory.statistic == "Maximum" &&
      aws_cloudwatch_metric_alarm.latency.extended_statistic == "p95" &&
      aws_cloudwatch_metric_alarm.errors["ELB"].metric_name == "HTTPCode_ELB_5XX_Count" &&
      aws_cloudwatch_metric_alarm.errors["Target"].metric_name == "HTTPCode_Target_5XX_Count"
    )
    error_message = "Monitor memory, latency and both sources of 5xx responses separately."
  }
}

run "opt_in_scaling" {
  command = plan
  variables {
    memory_target          = 75
    enable_request_scaling = true
  }
  assert {
    condition     = toset(keys(aws_appautoscaling_policy.app)) == toset(["CPU", "Memory", "Requests"])
    error_message = "Explicit memory and throughput policies must remain available."
  }
}

run "only_immutable_main_subject" {
  command = plan
  variables {
    enable_github_oidc       = true
    github_oidc_provider_arn = "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com"
  }
  assert {
    condition = jsondecode(aws_iam_role.deploy[0].assume_role_policy).Statement == [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = var.github_oidc_provider_arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:velog-io@135806563/velog-web@1504262475:ref:refs/heads/main"
        }
      }
    }]
    error_message = "Trust must match the single immutable repository and main branch exactly."
  }
}

run "reject_other_branch" {
  command = plan
  variables {
    enable_github_oidc = true
    github_branch      = "develop"
  }
  expect_failures = [var.enable_github_oidc]
}

run "reject_other_repository" {
  command = plan
  variables {
    enable_github_oidc = true
    github_repository  = "another-owner/velog-web"
  }
  expect_failures = [var.enable_github_oidc]
}
