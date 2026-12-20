locals {
  redis_name        = "${var.name_prefix}-redis"
  redis_elasticache = var.redis_mode == "elasticache"
  redis_ec2         = var.redis_mode == "ec2"
  redis_port        = 6379
  redis_endpoint = one(concat(
    aws_elasticache_replication_group.redis[*].primary_endpoint_address,
    aws_instance.redis[*].private_ip
  ))
  redis_scheme = local.redis_elasticache ? "rediss" : "redis"
  redis_url    = var.redis_mode == "none" ? null : "${local.redis_scheme}://${local.redis_endpoint}:${local.redis_port}"
}

resource "aws_security_group" "redis" {
  count  = var.redis_mode == "none" ? 0 : 1
  name   = local.redis_name
  vpc_id = var.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "redis" {
  count                        = var.redis_mode == "none" ? 0 : 1
  security_group_id            = aws_security_group.redis[0].id
  referenced_security_group_id = aws_security_group.task.id
  ip_protocol                  = "tcp"
  from_port                    = local.redis_port
  to_port                      = local.redis_port
}

resource "aws_elasticache_subnet_group" "redis" {
  count      = local.redis_elasticache ? 1 : 0
  name       = local.redis_name
  subnet_ids = var.private_subnet_ids
}

resource "aws_elasticache_replication_group" "redis" {
  count                      = local.redis_elasticache ? 1 : 0
  replication_group_id       = local.redis_name
  description                = "SSR cache and rate limiting for ${var.name_prefix}"
  subnet_group_name          = aws_elasticache_subnet_group.redis[0].name
  security_group_ids         = [aws_security_group.redis[0].id]
  engine                     = var.redis_engine
  engine_version             = var.redis_engine_version
  node_type                  = var.redis_node_type
  port                       = local.redis_port
  num_cache_clusters         = var.redis_num_cache_clusters
  automatic_failover_enabled = var.redis_num_cache_clusters >= 2
  multi_az_enabled           = var.redis_num_cache_clusters >= 2
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  snapshot_retention_limit   = 0
}

resource "aws_vpc_security_group_egress_rule" "redis" {
  count             = local.redis_ec2 ? 1 : 0
  security_group_id = aws_security_group.redis[0].id
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

data "aws_ami" "redis" {
  count       = local.redis_ec2 ? 1 : 0
  owners      = ["amazon"]
  most_recent = true

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-kernel-*-arm64"]
  }
  filter {
    name   = "architecture"
    values = ["arm64"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_iam_role" "redis" {
  count = local.redis_ec2 ? 1 : 0
  name  = local.redis_name
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "redis" {
  count      = local.redis_ec2 ? 1 : 0
  role       = aws_iam_role.redis[0].name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "redis" {
  count = local.redis_ec2 ? 1 : 0
  name  = local.redis_name
  role  = aws_iam_role.redis[0].name
}

resource "aws_instance" "redis" {
  count                       = local.redis_ec2 ? 1 : 0
  ami                         = data.aws_ami.redis[0].id
  instance_type               = var.redis_ec2_instance_type
  subnet_id                   = sort(var.private_subnet_ids)[0]
  associate_public_ip_address = false
  vpc_security_group_ids      = [aws_security_group.redis[0].id]
  iam_instance_profile        = aws_iam_instance_profile.redis[0].name
  tags                        = { Name = local.redis_name }

  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 8
    encrypted   = true
  }

  user_data_replace_on_change = true
  user_data                   = <<-BASH
    #!/bin/bash
    set -euo pipefail

    dnf install -y valkey
    private_ip=$(ip -4 route get 169.254.169.254 | awk '{for (i=1; i<NF; i++) if ($i=="src") print $(i+1)}')
    test -n "$private_ip"

    config=/etc/valkey/valkey.conf
    sed -i -E '/^[[:space:]]*(bind|protected-mode|port|maxmemory|maxmemory-policy|save|appendonly)[[:space:]]/d' "$config"
    cat >> "$config" <<EOF
    bind 127.0.0.1 $private_ip
    protected-mode no
    port ${local.redis_port}
    maxmemory 700mb
    maxmemory-policy allkeys-lru
    save ""
    appendonly no
EOF

    systemctl enable valkey
    systemctl restart valkey
    valkey-cli -h "$private_ip" ping | grep -qx PONG
  BASH

  depends_on = [aws_vpc_security_group_egress_rule.redis, aws_iam_role_policy_attachment.redis]
}
