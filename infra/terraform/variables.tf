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

variable "cpu" {
  type    = number
  default = 512
}

variable "memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  type    = number
  default = 2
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
  default = false
}

variable "min_capacity" {
  type    = number
  default = 2
}

variable "max_capacity" {
  type    = number
  default = 8
}

variable "cpu_target" {
  type    = number
  default = 60
}

variable "memory_target" {
  type    = number
  default = 75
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
