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

variable "cpu" {
  type    = number
  default = 2048
}

variable "memory" {
  type    = number
  default = 4096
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
  default = 60
}

variable "memory_target" {
  description = "Optional memory scaling target. Leave unset unless memory scales with concurrency."
  type        = number
  default     = null
}

variable "enable_request_scaling" {
  type    = bool
  default = false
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
  validation {
    condition     = length(setintersection(keys(var.environment), concat(local.task_secret_names, local.geoip_parameters, ["TURNSTILE_GATE_MODE", "GEOIP_BUCKET", "GEOIP_COUNTRY_DB_PATH"]))) == 0
    error_message = "ECS enforces Turnstile. Use secret ARNs for GA4, Turnstile and traffic policy. GeoIP is managed separately."
  }
}

variable "secrets" {
  description = "Environment names mapped to full SSM parameter or Secrets Manager secret ARNs."
  type        = map(string)
  default     = {}
  validation {
    condition = alltrue([for name, arn in var.secrets :
      can(regex("^arn:aws:(ssm:[^:]+:[0-9]+:parameter/.+|secretsmanager:[^:]+:[0-9]+:secret:[^:]+)$", arn)) &&
      !contains(concat(keys(var.environment), local.geoip_parameters, ["GEOIP_BUCKET", "GEOIP_COUNTRY_DB_PATH", "PORT", "NODE_ENV", "HOST", "TURNSTILE_GATE_MODE"]), name)
    ])
    error_message = "Use full secret or parameter ARNs and distinct environment names."
  }
}

variable "github_repository" {
  type    = string
  default = "velog-io/velog-web"
}

variable "github_branch" {
  type    = string
  default = "main"
}

variable "enable_github_oidc" {
  type    = bool
  default = false
  validation {
    condition     = !var.enable_github_oidc || (var.github_repository == "velog-io/velog-web" && var.github_branch == "main")
    error_message = "Only velog-io/velog-web on main can deploy via GitHub OIDC."
  }
}

variable "github_oidc_provider_arn" {
  type    = string
  default = null
  validation {
    condition     = var.github_oidc_provider_arn == null || can(regex("^arn:aws:iam::[0-9]{12}:oidc-provider/token[.]actions[.]githubusercontent[.]com$", var.github_oidc_provider_arn))
    error_message = "The OIDC provider must be token.actions.githubusercontent.com."
  }
}

variable "image_tag" {
  type    = string
  default = "latest"
}

variable "redis_mode" {
  type    = string
  default = "elasticache"
  validation {
    condition     = contains(["elasticache", "ec2", "none"], var.redis_mode)
    error_message = "redis_mode must be elasticache, ec2 or none."
  }
}

variable "redis_engine" {
  type    = string
  default = "valkey"
  validation {
    condition     = contains(["valkey", "redis"], var.redis_engine)
    error_message = "redis_engine must be valkey or redis."
  }
}

variable "redis_engine_version" {
  type    = string
  default = "8.0"
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "redis_num_cache_clusters" {
  type    = number
  default = 1
  validation {
    condition     = var.redis_num_cache_clusters >= 1 && var.redis_num_cache_clusters <= 6 && floor(var.redis_num_cache_clusters) == var.redis_num_cache_clusters
    error_message = "Use 1 primary and up to 5 replicas (1–6 nodes total)."
  }
}

variable "redis_ec2_instance_type" {
  type    = string
  default = "t4g.micro"
}
