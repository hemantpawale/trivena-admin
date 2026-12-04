# TRIVENA ECOSYSTEM — DEPLOYMENT & OPERATIONS GUIDE

## 1. Independent Deployment Architecture

The TRIVENA ecosystem consists of three decoupled applications designed for independent CI/CD pipelines and zero-downtime rolling updates:

```text
D:\Trivena
├── trivena_website               --> Deployed to AWS S3 + CloudFront / Vercel
├── trivena_admin_consol          --> Deployed to AWS Amplify / EC2 / S3
└── trivena_admin_console_backend --> Deployed to AWS ECS / Docker / EC2 + PM2
```

---

## 2. Application Deployment Procedures

### 2.1 Common Backend API (`trivena_admin_console_backend`)

#### Option A: Docker Containerization
```bash
# Build multi-stage hardened image
docker build -t trivena-backend:latest .

# Run container in production
docker run -d \
  --name trivena-api \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  trivena-backend:latest
```

#### Option B: PM2 on Ubuntu / EC2
```bash
# Install dependencies and build TypeScript bundle
npm ci
npm run build

# Start with cluster mode
pm2 start dist/server.js --name trivena-api -i max
pm2 save
pm2 startup
```

---

### 2.2 Trivena Website (`trivena_website`)
```bash
cd D:\Trivena\trivena_website
npm ci
npm run build
# Deploy compiled dist/ directory to S3 Bucket / CDN / Vercel
aws s3 sync dist/ s3://trivena-website-production --delete
aws cloudfront create-invalidation --distribution-id E123EXAMPLE --paths "/*"
```

---

### 2.3 Trivena Admin (`trivena_admin_consol`)
```bash
cd D:\Trivena\trivena_admin_consol
npm ci
npm run build
# Deploy compiled dist/ directory to Admin hosting bucket
aws s3 sync dist/ s3://trivena-admin-production --delete
aws cloudfront create-invalidation --distribution-id E456EXAMPLE --paths "/*"
```

---

## 3. Production Environment Checklist (`.env`)

```env
NODE_ENV=production
PORT=3000
API_BASE_URL=https://api.trivena.in

# AWS Credentials
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI...

# Primary DynamoDB Table
DYNAMODB_TABLE_NAME=trivena_master
DYNAMODB_TABLE_PREFIX=trivena_

# Shared AWS S3 Image Storage
AWS_S3_BUCKET=trivena-media-production
AWS_S3_REGION=ap-south-1
CLOUDFRONT_DOMAIN=cdn.trivena.in

# Centralized JWT Secrets
JWT_ACCESS_SECRET=your-256-bit-access-secret-key-here
JWT_REFRESH_SECRET=your-256-bit-refresh-secret-key-here
JWT_ACCESS_EXPIRY=1h
JWT_REFRESH_EXPIRY=7d

# Frontend URLs
WEBSITE_URL=https://trivena.in
ADMIN_URL=https://admin.trivena.in
CORS_ORIGIN=https://trivena.in,https://admin.trivena.in,https://api.trivena.in
```

---

## 4. Production Nginx Reverse Proxy Configuration

```nginx
# Public / Admin API Gateway (api.trivena.in)
server {
    listen 80;
    server_name api.trivena.in;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.trivena.in;

    ssl_certificate /etc/letsencrypt/live/api.trivena.in/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.trivena.in/privkey.pem;

    # Gzip Compression
    gzip on;
    gzip_types text/plain application/json application/javascript text/css;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 90;
    }
}
```

---

## 5. System Health Monitoring & Disaster Recovery

- **Health Checks**: Ping `GET /api/dynamo/status` or `GET /` every 30 seconds.
- **Automated Backup (PITR)**: Amazon DynamoDB Point-in-Time Recovery provides continuous 35-day protection against accidental data modification.
- **S3 Versioning**: Enable S3 Versioning on `trivena-media-production` to safeguard against unintended photo overwrites or deletions.
