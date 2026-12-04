# TRIVENA ECOSYSTEM — ADMIN API INTEGRATION GUIDE

## 1. Overview for Admin Developers

**Trivena Admin** (`trivena_admin_consol`) is the private management platform for boutique operators. It performs authenticated catalog inwarding, image uploads, sales checkout, and financial logging.

---

## 2. Authentication Workflow

Admin operations require a valid JWT token issued by the Common Backend:

```mermaid
sequenceDiagram
    participant Admin as Store Operator
    participant Client as Admin Console (Browser)
    participant API as Common Backend (/api/v1/auth)
    
    Admin->>Client: Enters admin@trivena.com + password
    Client->>API: POST /api/v1/auth/login { email, password }
    API-->>Client: Returns { accessToken, refreshToken, user }
    Client->>Client: Stores accessToken in localStorage
    Client->>API: All requests: Authorization: Bearer <accessToken>
```

### Refreshing Tokens
When the 1-hour access token expires, send `POST /api/v1/auth/refresh` with `{ refreshToken }` to obtain a fresh token without logging out the operator.

---

## 3. Protected Endpoints Summary

### 3.1 Product Management
- `POST /api/v1/products`: Inwards a new saree record.
  ```json
  {
    "code": "TRIS152",
    "sku": "TRSIOR152",
    "product": "Saree",
    "product_type": "Organza",
    "pattern": "Zari Weave",
    "color": "Royal Blue",
    "vendor": "Kamal Textile",
    "city": "Surat",
    "purchase_price": 850,
    "expense_snapshot": 260
  }
  ```
- `PUT /api/v1/products/:id`: Updates saree details.
- `DELETE /api/v1/products/:id`: Deletes saree from inventory (Admin role strictly required; Staff receives 403 Forbidden).
- `POST /api/v1/products/batch`: Bulk imports up to 1,000 sarees from Excel spreadsheets.

---

### 3.2 Media & S3 Image Management
- `POST /api/v1/media/upload-url`: Obtains S3 Presigned URL.
- `POST /api/v1/media/confirm`: Confirms S3 upload and registers metadata in DynamoDB.
- `GET /api/v1/media`: Lists all media files with reference indicators.
- `DELETE /api/v1/media/:id`: Deletes media from S3 and DynamoDB (blocks deletion if currently active on a product, unless `?force=true`).
- `POST /api/v1/media/assign`: Links an image to a saree by code or ID.

---

### 3.3 Marketing & CMS Management
- `POST /api/v1/banners`: Creates homepage marketing banners.
- `PUT /api/v1/banners/:id`: Modifies banners or toggles `is_active`.
- `DELETE /api/v1/banners/:id`: Deletes banner (Admin role required).
- `PUT /api/v1/content/:slug`: Updates static content pages (About Us, Drape Guide, Policies).

---

## 4. Legacy Backend Router Parity (`/api/dynamo/*`)

To ensure 100% backward compatibility with existing components in `trivena_admin_consol`, the backend concurrently exposes all original `/api/dynamo/*` routes:
- `GET /api/dynamo/status`
- `GET /api/dynamo/init-data`
- `POST /api/dynamo/product`
- `POST /api/dynamo/sale` (Atomic 2-item transaction with double-sell prevention)
- `POST /api/dynamo/expense`
- `POST /api/dynamo/invoice`

Existing frontend components continue functioning without any mandatory changes.
