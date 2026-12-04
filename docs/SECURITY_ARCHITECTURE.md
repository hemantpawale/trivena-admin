# TRIVENA ECOSYSTEM — SECURITY ARCHITECTURE

## 1. Multi-Tier Security Overview

The TRIVENA platform enforces end-to-end security spanning authentication, authorization, perimeter network protection, and data segregation:

```mermaid
graph TD
    Client[Incoming Request] --> WAF[Cloudflare / AWS WAF]
    WAF --> Helmet[Helmet Security Headers]
    Helmet --> RateLimiter[Express Rate Limiter]
    RateLimiter --> CORSFilter[Strict Origin Allowlist]
    CORSFilter --> AuthGate[JWT & RBAC Gatekeeper]
    AuthGate --> BusinessLogic[Tenant-Scoped Business Logic]
    BusinessLogic --> DDB[(AWS DynamoDB)]
```

---

## 2. Role-Based Access Control (RBAC) Matrix

| Operation | Public Website | Admin: Viewer | Admin: Staff | Admin: Admin |
|---|:---:|:---:|:---:|:---:|
| **Browse Published Products** | Allowed | Allowed | Allowed | Allowed |
| **View Categories & Swatches** | Allowed | Allowed | Allowed | Allowed |
| **View Marketing Banners** | Allowed | Allowed | Allowed | Allowed |
| **Inward New Sarees** | Blocked (401) | Blocked (403) | Allowed | Allowed |
| **Update Saree Attributes** | Blocked (401) | Blocked (403) | Allowed | Allowed |
| **Delete Saree from Inventory** | Blocked (401) | Blocked (403) | Blocked (403) | **Allowed** |
| **Request S3 Presigned URL** | Blocked (401) | Blocked (403) | Allowed | Allowed |
| **Delete Media from S3** | Blocked (401) | Blocked (403) | Blocked (403) | **Allowed** |
| **Record POS Sale (Locking)** | Blocked (401) | Blocked (403) | Allowed | Allowed |
| **Manage Pricing Defaults** | Blocked (401) | Blocked (403) | Blocked (403) | **Allowed** |
| **Manage Admin Users** | Blocked (401) | Blocked (403) | Blocked (403) | **Allowed** |

---

## 3. Perimeter & Transport Hardening

1. **Helmet HTTP Security Headers**:
   - `X-Frame-Options: SAMEORIGIN` (prevents clickjacking)
   - `X-Content-Type-Options: nosniff` (prevents MIME type sniffing)
   - `Cross-Origin-Resource-Policy: cross-origin` (permits S3 asset rendering)
2. **Strict Origin CORS Protection**:
   - In production, wildcard `*` is strictly disabled.
   - Allowed origins are validated against `[WEBSITE_URL, ADMIN_URL, 'https://trivena.in', 'https://admin.trivena.in']`.
3. **Multi-Tier Rate Limiting**:
   - Public APIs: Max 1,000 requests per 15-minute window per IP.
   - Login Endpoint (`/api/v1/auth/login`): Max 50 attempts per 15-minute window (mitigates brute-force credential stuffing).
4. **Zero AWS Credential Exposure**:
   - Neither the Website nor the Admin frontend bundles AWS IAM keys.
   - Uploads run strictly via short-lived presigned URLs generated server-side.
