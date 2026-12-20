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
