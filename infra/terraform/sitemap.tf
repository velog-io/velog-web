variable "moderator_instance_id" {
  description = "Existing moderator EC2 instance retained for rollback after moving /sitemap/* to the web service."
  type        = string
  default     = null
}

locals {
  moderator_enabled = var.moderator_instance_id != null
}

data "aws_network_interface" "moderator" {
  count = local.moderator_enabled ? 1 : 0
  filter {
    name   = "attachment.instance-id"
    values = [var.moderator_instance_id]
  }
  filter {
    name   = "attachment.device-index"
    values = ["0"]
  }
  filter {
    name   = "vpc-id"
    values = [var.vpc_id]
  }
}

# Keep the existing instance's shared security groups unchanged.
resource "aws_security_group" "moderator" {
  count  = local.moderator_enabled ? 1 : 0
  name   = "${var.name_prefix}-moderator"
  vpc_id = var.vpc_id
}

resource "aws_network_interface_sg_attachment" "moderator" {
  count                = local.moderator_enabled ? 1 : 0
  network_interface_id = data.aws_network_interface.moderator[0].id
  security_group_id    = aws_security_group.moderator[0].id
}

resource "aws_vpc_security_group_ingress_rule" "moderator" {
  count                        = local.moderator_enabled ? 1 : 0
  security_group_id            = aws_security_group.moderator[0].id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
}

resource "aws_vpc_security_group_egress_rule" "moderator" {
  count                        = local.moderator_enabled ? 1 : 0
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.moderator[0].id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
}

# Mirror velog-moderator, including the registered instance's port override.
resource "aws_lb_target_group" "moderator" {
  count       = local.moderator_enabled ? 1 : 0
  name        = "${trimsuffix(substr(var.name_prefix, 0, 22), "-")}-moderator"
  vpc_id      = var.vpc_id
  target_type = "instance"
  port        = 80
  protocol    = "HTTP"
  health_check {
    path                = "/sitemap/sitemap.xml"
    port                = "traffic-port"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 5
    unhealthy_threshold = 2
  }
}

resource "aws_lb_target_group_attachment" "moderator" {
  count            = local.moderator_enabled ? 1 : 0
  target_group_arn = aws_lb_target_group.moderator[0].arn
  target_id        = var.moderator_instance_id
  port             = 3000
}

# Keep the existing rule address and priority. Only switch its target after the web rollout.
resource "aws_lb_listener_rule" "sitemap" {
  count        = local.moderator_enabled ? 1 : 0
  listener_arn = aws_lb_listener.https.arn
  priority     = 100
  condition {
    path_pattern {
      values = ["/sitemap/*"]
    }
  }
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }
  depends_on = [
    aws_lb_target_group_attachment.moderator,
    aws_network_interface_sg_attachment.moderator,
    aws_vpc_security_group_ingress_rule.moderator,
    aws_vpc_security_group_egress_rule.moderator,
  ]
}
