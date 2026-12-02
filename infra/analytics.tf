# Analytics of the site (the runner's request of 30 Nov 2026: "dodaj mi prosta analityke na stronie, ale nie
# taka ktora wymaga consent screena", then "Tylko CloudFront, bez skryptu"): no script, cookie or third party
# on the site, only CloudFront's access logs of its distribution (standard logging v2), without the
# visitor's IP address, in a private bucket. `npm run analytics` (infra/analytics.mjs) sums them up.
#
# The app's distribution is logged the same way, into app/ of the bucket (the runner's "chce ... liczyc kto kliknal
# app.isostride.com", then "tylko czytanie logow z claudfront"): who came into the app from the site, by the site's page.
#
# The delivery source of a CloudFront distribution lives in us-east-1, and so do its destination and the
# bucket.

locals {
  # What each request leaves behind: no c-ip, x-forwarded-for, cs(Cookie) or cs-uri-query, so the logs hold
  # no personal data. c-country is CloudFront's reading of the address, the address itself not kept.
  site_log_fields = [
    "timestamp",
    "cs-method",
    "cs(Host)",
    "cs-uri-stem",
    "sc-status",
    "sc-content-type",
    "cs(Referer)",
    "cs(User-Agent)",
    "c-country",
  ]
}

resource "aws_s3_bucket" "logs" {
  region = "us-east-1"
  bucket = "isostride-logs-${data.aws_caller_identity.me.account_id}"
}

resource "aws_s3_bucket_public_access_block" "logs" {
  region                  = "us-east-1"
  bucket                  = aws_s3_bucket.logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "logs" {
  region = "us-east-1"
  bucket = aws_s3_bucket.logs.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "logs" {
  region = "us-east-1"
  bucket = aws_s3_bucket.logs.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# A year and a month: this year beside the last one.
resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  region = "us-east-1"
  bucket = aws_s3_bucket.logs.id
  rule {
    id     = "expire"
    status = "Enabled"
    filter {}
    expiration { days = 400 }
  }
}

# Only CloudWatch Logs' delivery, on behalf of this account's delivery sources, writes into the bucket.
data "aws_iam_policy_document" "logs_delivery" {
  statement {
    sid       = "AWSLogDeliveryWrite"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.logs.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["delivery.logs.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "s3:x-amz-acl"
      values   = ["bucket-owner-full-control"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.me.account_id]
    }
    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:logs:us-east-1:${data.aws_caller_identity.me.account_id}:delivery-source:*"]
    }
  }
}

resource "aws_s3_bucket_policy" "logs" {
  region = "us-east-1"
  bucket = aws_s3_bucket.logs.id
  policy = data.aws_iam_policy_document.logs_delivery.json
}

resource "aws_cloudwatch_log_delivery_source" "site" {
  region       = "us-east-1"
  name         = "isostride-site"
  log_type     = "ACCESS_LOGS"
  resource_arn = module.site.distribution_arn
}

resource "aws_cloudwatch_log_delivery_destination" "logs" {
  region        = "us-east-1"
  name          = "isostride-logs"
  output_format = "json"
  delivery_destination_configuration {
    destination_resource_arn = aws_s3_bucket.logs.arn
  }
  depends_on = [aws_s3_bucket_policy.logs]
}

resource "aws_cloudwatch_log_delivery" "site" {
  region                   = "us-east-1"
  delivery_source_name     = aws_cloudwatch_log_delivery_source.site.name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.logs.arn
  record_fields            = local.site_log_fields
  s3_delivery_configuration = [{
    suffix_path                 = "site/{yyyy}/{MM}/{dd}"
    enable_hive_compatible_path = false
  }]
}

resource "aws_cloudwatch_log_delivery_source" "app" {
  region       = "us-east-1"
  name         = "isostride-app"
  log_type     = "ACCESS_LOGS"
  resource_arn = module.app.distribution_arn
}

# The same fields as the site's: nothing personal, no query (the app's links name runs).
resource "aws_cloudwatch_log_delivery" "app" {
  region                   = "us-east-1"
  delivery_source_name     = aws_cloudwatch_log_delivery_source.app.name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.logs.arn
  record_fields            = local.site_log_fields
  s3_delivery_configuration = [{
    suffix_path                 = "app/{yyyy}/{MM}/{dd}"
    enable_hive_compatible_path = false
  }]
  # One delivery at a time to the destination.
  depends_on = [aws_cloudwatch_log_delivery.site]
}
