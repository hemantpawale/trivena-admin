# TRIVENA ECOSYSTEM — AWS S3 SETUP GUIDE

## 1. AWS S3 Bucket Provisioning

Run the following AWS CLI command to provision the dedicated image bucket in the Mumbai region (`ap-south-1`):

```bash
aws s3api create-bucket \
    --bucket trivena-media-production \
    --region ap-south-1 \
    --create-bucket-configuration LocationConstraint=ap-south-1
```

---

## 2. Cross-Origin Resource Sharing (CORS) Configuration

The S3 bucket must permit HTTP `PUT` from the Admin console for presigned uploads, and HTTP `GET` from Website browsers:

Create `cors-policy.json`:
```json
{
  "CORSRules": [
    {
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedOrigins": [
        "https://trivena.in",
        "https://admin.trivena.in",
        "http://localhost:5173",
        "http://localhost:5175"
      ],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3600
    }
  ]
}
```

Apply the policy:
```bash
aws s3api put-bucket-cors \
    --bucket trivena-media-production \
    --cors-configuration file://cors-policy.json
```

---

## 3. Least-Privilege IAM Policy for Common Backend

Attach this policy to the backend's IAM user or EC2 Instance Profile:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "TrivenaS3Access",
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::trivena-media-production",
        "arn:aws:s3:::trivena-media-production/*"
      ]
    }
  ]
}
```

---

## 4. Amazon CloudFront CDN Distribution (Recommended)

To accelerate image delivery globally with sub-20ms latency:

1. **Origin**: Point origin to S3 bucket `trivena-media-production.s3.ap-south-1.amazonaws.com`.
2. **Origin Access Control (OAC)**: Enable OAC so S3 remains completely private and only CloudFront can read files.
3. **Caching Policy**: `Cache-Control: public, max-age=31536000, immutable`.
4. **Custom Domain**: Map `cdn.trivena.in` with an AWS Certificate Manager (ACM) SSL certificate.
5. **Backend Setting**: Set `CLOUDFRONT_DOMAIN=cdn.trivena.in` in `.env`.
