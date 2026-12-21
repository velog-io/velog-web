locals {
  geoip_bucket = "${var.name_prefix}-geoip-${substr(sha256("${data.aws_caller_identity.current.account_id}:${var.aws_region}"), 0, 16)}"
  geoip_object = "arn:aws:s3:::${aws_s3_bucket.geoip.bucket}/GeoLite2-Country.mmdb"
  geoip_parameters = [
    "GEOIPUPDATE_ACCOUNT_ID",
    "GEOIPUPDATE_LICENSE_KEY",
  ]
}

resource "aws_s3_bucket" "geoip" {
  bucket = local.geoip_bucket
}

resource "aws_s3_bucket_public_access_block" "geoip" {
  bucket                  = aws_s3_bucket.geoip.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_iam_role_policy" "geoip_reader" {
  name = "${var.name_prefix}-geoip-reader"
  role = aws_iam_role.task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "s3:GetObject"
      Resource = local.geoip_object
    }]
  })
}

resource "aws_iam_role" "geoip_update" {
  count              = var.enable_github_oidc ? 1 : 0
  name               = "${var.name_prefix}-geoip-update"
  assume_role_policy = aws_iam_role.deploy[0].assume_role_policy
}

resource "aws_iam_role_policy" "geoip_update" {
  count = var.enable_github_oidc ? 1 : 0
  name  = "${var.name_prefix}-geoip-update"
  role  = aws_iam_role.geoip_update[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = local.geoip_object
      },
      {
        Effect = "Allow"
        Action = "ssm:GetParameter"
        Resource = [for name in local.geoip_parameters :
          "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/${name}"
        ]
      }
    ]
  })
}

output "geoip_bucket" {
  value = aws_s3_bucket.geoip.bucket
}

output "geoip_update_role_arn" {
  value = one(aws_iam_role.geoip_update[*].arn)
}
