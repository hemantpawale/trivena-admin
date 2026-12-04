# TRIVENA ECOSYSTEM — ENVIRONMENT CONFIGURATION GUIDE

**Scope**: Exhaustive Environment Variables & Secret Management Reference  
**Applications Covered**:
1. Trivena Website (`trivena_website`)
2. Trivena Admin Console (`trivena_admin_consol`)
3. Trivena Central Backend (`trivena_admin_console_backend`)

---

## 1. Security Principles for Secrets Management

> [!CAUTION]
> **Zero Secrets in Frontend Bundles**:
> Frontend client code (Vite React apps) runs directly inside end-user web browsers. Any variable prefixed with `VITE_` is statically injected into client JavaScript and is publicly discoverable via browser Developer Tools.
> - **NEVER** expose `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, or `JWT_ACCESS_SECRET` in frontend `.env` files.
> - All AWS operations and database queries MUST be mediated exclusively by the Centralized Backend API.

---

## 2. Application 1: Trivena Website (`trivena_website`)

### Location: `D:\Trivena\trivena_website\.env`
The website requires only the base URL of the centralized backend API to dynamically query published saree collections, hero banners, and category trees.

```ini
# ==============================================================================
# TRIVENA WEBSITE (CUSTOMER STOREFRONT) ENVIRONMENT CONFIGURATION
# ==============================================================================

# Centralized Backend REST API Base URL
# Local Development: http://localhost:3000
# Production:        https://api.trivena.in
VITE_API_BASE_URL=http://localhost:3000

# Optional Google Analytics / Meta Pixel Tracking (Production Only)
# VITE_GA_TRACKING_ID=G-XXXXXXXXXX
# VITE_META_PIXEL_ID=1234567890
```

### Fallback Behavior:
If `VITE_API_BASE_URL` is omitted or the backend is temporarily unreachable, the website automatically falls back to:
- Relative path `/api/v1/...` (proxied by Vite in dev or NGINX/CloudFront in production).
- Pre-cached local browser catalog in `localStorage`.
- Built-in static catalog data (`SAREES_DATA` in `sareesData.ts`).

---

## 3. Application 2: Trivena Admin Console (`trivena_admin_consol`)

### Location: `D:\Trivena\trivena_admin_consol\.env`
The boutique administrative dashboard manages catalog inwards, barcode tagging, POS checkout sales, and media library uploads through the centralized backend.

```ini
# ==============================================================================
# TRIVENA ADMIN CONSOLE ENVIRONMENT CONFIGURATION
# ==============================================================================

# Centralized Backend REST API Base URL
# Local Development: http://localhost:3000
# Production:        https://api.trivena.in
VITE_API_BASE_URL=http://localhost:3000

# Optional Supabase Client Credentials (Client Identity Only)
# DO NOT ADD SERVICE_ROLE_KEY HERE. Use backend for administrative auth.
VITE_SUPABASE_URL=https://placeholder-trivena.supabase.co
VITE_SUPABASE_ANON_KEY=placeholder-anon-key-replace-with-real-supabase-credentials
```

> [!NOTE]
> All historical AWS credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `DYNAMODB_TABLE_NAME`) have been permanently removed from this frontend file as part of the security audit.

---

## 4. Application 3: Trivena Central Backend (`trivena_admin_console_backend`)

### Location: `D:\Trivena\trivena_admin_console_backend\.env`
The backend service holds all server-side credentials and cloud configurations.

```ini
# ==============================================================================
# TRIVENA CENTRALIZED BACKEND API ENVIRONMENT CONFIGURATION
# ==============================================================================

# ------------------------------------------------------------------------------
# 1. Server Runtime Configuration
# ------------------------------------------------------------------------------
NODE_ENV=development
PORT=3000
API_BASE_URL=http://localhost:3000

# ------------------------------------------------------------------------------
# 2. AWS Credentials & Region (Least-Privilege IAM User / Role)
# When deploying to AWS App Runner or ECS Fargate, attach an IAM Task Role
# and leave AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY blank.
# ------------------------------------------------------------------------------
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY

# ------------------------------------------------------------------------------
# 3. Amazon DynamoDB Single-Table Storage
# ------------------------------------------------------------------------------
DYNAMODB_TABLE_NAME=trivena_master
DYNAMODB_TABLE_PREFIX=trivena_

# Optional: Set local endpoint when running DynamoDB Local on port 8000
# DYNAMODB_ENDPOINT=http://localhost:8000

# In-memory storage mock toggle (Set to 'true' for offline tests, 'false' for live AWS)
USE_MOCK_STORAGE=false

# ------------------------------------------------------------------------------
# 4. Amazon S3 Shared Media & CloudFront CDN
# ------------------------------------------------------------------------------
AWS_S3_BUCKET=trivena-media-production
AWS_S3_REGION=ap-south-1

# CloudFront CDN Domain for Global Edge Media Delivery
# When configured, image URLs returned to Website and Admin use this CDN domain.
CLOUDFRONT_DOMAIN=cdn.trivena.in

# ------------------------------------------------------------------------------
# 5. Centralized JWT Authentication & Security
# Generate secure 256-bit or 512-bit secrets using: openssl rand -base64 32
# ------------------------------------------------------------------------------
JWT_ACCESS_SECRET=trivena_access_secret_super_secure_key_2026_production
JWT_REFRESH_SECRET=trivena_refresh_secret_super_secure_key_2026_production
JWT_ACCESS_EXPIRY=1h
JWT_REFRESH_EXPIRY=7d

# ------------------------------------------------------------------------------
# 6. Supabase Decoupled Auth (Identity Provider)
# ------------------------------------------------------------------------------
SUPABASE_URL=https://xyzcompany.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
# SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# ------------------------------------------------------------------------------
# 7. Strict CORS Domain Allowlist
# Comma-separated list of allowed web origins
# ------------------------------------------------------------------------------
WEBSITE_URL=http://localhost:5173
ADMIN_URL=http://localhost:5175
CORS_ORIGIN=http://localhost:5173,http://localhost:5175,https://trivena.in,https://admin.trivena.in
```

---

## 5. Complete Environment Variable Matrix

| Variable Name | Application | Required in Prod | Sensitivity | Purpose & Description |
|---|---|---|---|---|
| `VITE_API_BASE_URL` | Website, Admin | Yes | Public | Base endpoint of centralized REST backend API. |
| `NODE_ENV` | Backend | Yes | Low | Controls error stack traces and Helmet CSP policies (`development` / `production`). |
| `PORT` | Backend | Yes | Low | TCP listening port (Default: `3000`). |
| `AWS_REGION` | Backend | Yes | Low | Primary AWS data center region (`ap-south-1` for Mumbai). |
| `AWS_ACCESS_KEY_ID` | Backend | Dev/CI only | **CRITICAL** | IAM user access key. Omit in ECS/AppRunner using IAM task roles. |
| `AWS_SECRET_ACCESS_KEY` | Backend | Dev/CI only | **CRITICAL** | IAM user secret key. Omit in ECS/AppRunner using IAM task roles. |
| `DYNAMODB_TABLE_NAME` | Backend | Yes | Low | Primary single-table ledger name (`trivena_master`). |
| `AWS_S3_BUCKET` | Backend | Yes | Low | Primary media storage bucket name (`trivena-media-production`). |
| `CLOUDFRONT_DOMAIN` | Backend | Optional | Low | Edge CDN distribution domain for fast global image streaming. |
| `JWT_ACCESS_SECRET` | Backend | Yes | **CRITICAL** | HMAC secret used to sign 1-hour access tokens. |
| `JWT_REFRESH_SECRET` | Backend | Yes | **CRITICAL** | HMAC secret used to sign 7-day refresh tokens. |
| `WEBSITE_URL` | Backend | Yes | Low | Primary customer storefront origin for CORS allowlist. |
| `ADMIN_URL` | Backend | Yes | Low | Primary boutique admin console origin for CORS allowlist. |
| `CORS_ORIGIN` | Backend | Optional | Low | Additional comma-separated trusted origins for API access. |

---

## 6. Production Secret Deployment Recommendations

1. **AWS Systems Manager Parameter Store or Secrets Manager**:
   - Store `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and database encryption keys as `SecureString` parameters under `/trivena/production/`.
   - In container definitions (ECS / App Runner), reference secrets directly using ARNs rather than committing text files.
2. **CI/CD Pipeline Isolation**:
   - In GitHub Actions or GitLab CI, inject frontend build variables as repository environment secrets (`VITE_API_BASE_URL=https://api.trivena.in`) during the `npm run build` step.
