variable "aws_region" {
  type = string
}

variable "name_prefix" {
  type    = string
  default = "velog-web"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,26}[a-z0-9]$", var.name_prefix))
    error_message = "Use 2–28 lowercase letters, digits or hyphens, starting with a letter and ending with a letter or digit."
  }
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = set(string)
}

variable "private_subnet_ids" {
  type = set(string)
}

variable "assign_public_ip" {
  type    = bool
  default = false
}

variable "acm_certificate_arn" {
  type = string
}

variable "route53_zone_id" {
  type    = string
  default = null
}

variable "domain_name" {
  type    = string
  default = null
}

variable "create_dns_record" {
  type    = bool
  default = false
  validation {
    condition     = !var.create_dns_record || (var.route53_zone_id != null && var.domain_name != null)
    error_message = "Set route53_zone_id and domain_name to create DNS records."
  }
}

variable "dualstack" {
  type    = bool
  default = false
}

variable "alb_ingress_cidrs" {
  type    = set(string)
  default = ["0.0.0.0/0"]
}

variable "cpu_architecture" {
  type    = string
  default = "ARM64"
  validation {
    condition     = contains(["ARM64", "X86_64"], var.cpu_architecture)
    error_message = "cpu_architecture must be ARM64 or X86_64."
  }
}

variable "fargate_base_count" {
  type    = number
  default = 1
  validation {
    condition     = var.fargate_base_count >= 0 && var.fargate_base_count <= 100000 && floor(var.fargate_base_count) == var.fargate_base_count
    error_message = "fargate_base_count must be an integer from 0 to 100000."
  }
}

variable "fargate_weight" {
  type    = number
  default = 1
  validation {
    condition     = var.fargate_weight >= 0 && var.fargate_weight <= 1000 && floor(var.fargate_weight) == var.fargate_weight
    error_message = "fargate_weight must be an integer from 0 to 1000."
  }
}

variable "fargate_spot_weight" {
  type    = number
  default = 3
  validation {
    condition     = var.fargate_spot_weight >= 0 && var.fargate_spot_weight <= 1000 && floor(var.fargate_spot_weight) == var.fargate_spot_weight
    error_message = "fargate_spot_weight must be an integer from 0 to 1000."
  }
  validation {
    condition     = var.fargate_weight > 0 || var.fargate_spot_weight > 0
    error_message = "At least one Fargate capacity provider weight must be positive."
  }
}

variable "cpu" {
  type    = number
  default = 512
}

variable "memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  description = "Initial service size. Defaults to min_capacity."
  type        = number
  default     = null
  validation {
    condition = var.desired_count == null ? true : (
      floor(var.desired_count) == var.desired_count && var.desired_count >= 0 &&
      (!var.enable_autoscaling || (var.desired_count >= var.min_capacity && var.desired_count <= var.max_capacity))
    )
    error_message = "Use a nonnegative integer within the scaling limits when autoscaling is enabled."
  }
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "container_insights" {
  type    = bool
  default = false
}

variable "enable_autoscaling" {
  type    = bool
  default = true
}

variable "min_capacity" {
  type    = number
  default = 2
  validation {
    condition     = var.min_capacity >= 1 && floor(var.min_capacity) == var.min_capacity
    error_message = "min_capacity must be a positive integer."
  }
}

variable "max_capacity" {
  type    = number
  default = 10
  validation {
    condition     = var.max_capacity >= var.min_capacity && floor(var.max_capacity) == var.max_capacity
    error_message = "max_capacity must be an integer at least as large as min_capacity."
  }
}

variable "cpu_target" {
  type    = number
  default = 65
}

variable "memory_target" {
  type    = number
  default = 75
}

variable "enable_request_scaling" {
  type    = bool
  default = true
}

variable "requests_per_target" {
  description = "ALB requests per target per minute."
  type        = number
  default     = 1000
  validation {
    condition     = var.requests_per_target > 0
    error_message = "requests_per_target must be positive."
  }
}

variable "environment" {
  type    = map(string)
  default = {}
}

variable "secrets" {
  description = "Environment names mapped to full SSM parameter or Secrets Manager secret ARNs."
  type        = map(string)
  default     = {}
  validation {
    condition = alltrue([for name, arn in var.secrets :
      can(regex("^arn:aws:(ssm:[^:]+:[0-9]+:parameter/.+|secretsmanager:[^:]+:[0-9]+:secret:[^:]+)$", arn)) &&
      !contains(concat(keys(var.environment), ["PORT", "NODE_ENV", "HOST"]), name)
    ])
    error_message = "Use full secret or parameter ARNs and distinct environment names."
  }
}

variable "github_repository" {
  type    = string
  default = null
}

variable "github_branch" {
  type    = string
  default = "main"
}

variable "enable_github_oidc" {
  type    = bool
  default = false
  validation {
    condition     = !var.enable_github_oidc || can(regex("^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$", var.github_repository))
    error_message = "Set github_repository to owner/repo for OIDC."
  }
}

variable "github_oidc_provider_arn" {
  type    = string
  default = null
}

variable "image_tag" {
  type    = string
  default = "latest"
}
