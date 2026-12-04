# TRIVENA ECOSYSTEM — SHARED CENTRALIZED BACKEND ARCHITECTURE

## 1. Executive Architecture Overview

The **TRIVENA Boutique Ecosystem** is structured as three completely decoupled, independently deployable applications united by a single, high-performance backend, a shared AWS DynamoDB Single-Table database, and a shared AWS S3 image storage system.

```mermaid
graph TD
    subgraph ClientTier ["Frontend Tier (Independent Deployments)"]
        Website["Trivena Website\n(Public Customer Portal: Port 5173)\nReact 18 / Tailwind / Vite"]
        Admin["Trivena Admin\n(Private Store Management: Port 5175)\nReact 19 / Vite"]
    end

    subgraph APITier ["Centralized Common Backend (Node.js / Express 4 / TypeScript)"]
        Gateway["Express API Gateway & Security Layer\n(Helmet / Strict CORS / Rate Limiting)"]
        PublicRouter["Public Router (/api/v1/*)\nSanitized Read-Only APIs"]
        AdminRouter["Admin Router (/api/v1/*)\nJWT & RBAC Protected CRUD"]
        LegacyRouter["Legacy Router (/api/dynamo/*)\nBackward Compatibility"]
        MediaService["Media & S3 Presigned URL Service\nValidation & Reference Protection"]
        BizService["Business Logic & Transaction Engine\nACID 2-Item Atomic Locking"]
    end

    subgraph DataStorageTier ["AWS Cloud Storage Tier (Region: ap-south-1)"]
        DDB[("AWS DynamoDB Single-Table\n(trivena_master)\nPK: USER#<uid> | SK: <ENTITY>#<id>")]
        S3[("AWS S3 Bucket\n(trivena-media-production)\nImages & Product Photos")]
        CDN["Amazon CloudFront CDN\n(cdn.trivena.in)"]
    end

    Website -->|Public Read-Only HTTPS REST| Gateway
    Admin -->|Authenticated HTTPS REST| Gateway

    Gateway --> PublicRouter
    Gateway --> AdminRouter
    Gateway --> LegacyRouter

    PublicRouter --> BizService
    AdminRouter --> BizService
    AdminRouter --> MediaService
    LegacyRouter --> BizService

    BizService --> DDB
    MediaService --> S3
    MediaService --> DDB
    S3 --> CDN
    CDN -->|Global Low-Latency Images| Website
    CDN -->|Fast Thumbnail Rendering| Admin
```

---

## 2. Core Architectural Principles

1. **One Centralized Common Backend**:
   - Both Trivena Website and Trivena Admin connect to the SAME Backend API server.
   - Zero duplicated business logic, zero divergent schemas.
2. **One Primary DynamoDB Single-Table (`trivena_master`)**:
   - All domain entities (`products`, `sales`, `expenses`, `invoices`, `categories`, `media`, `banners`, `content`) reside in the single DynamoDB table.
   - Products entered by Admin are immediately present in the database.
3. **One Shared S3 Image Storage (`trivena-media-production`)**:
   - Photos uploaded through Trivena Admin are stored in S3 and registered in DynamoDB.
   - Trivena Website reads the exact same image references and renders them to customers.
4. **Decoupled Identity & Data**:
   - Authentication uses cryptographically signed JWT access & refresh tokens (with Supabase Auth and offline demo fallbacks).
   - Commercial inventory and sales records live natively in AWS DynamoDB.
5. **Strict Data Sanitation for Public Consumers**:
   - Public Website queries (`GET /api/v1/products`) return sanitized retail data. Wholesale mill purchase costs, supplier identities, and internal profit margins are never transmitted to the browser.
6. **Independent Deployability**:
   - Changing Website styles or checkout components never requires redeploying Admin.
   - Updating Admin stock tables never breaks the Website.

---

## 3. Directory Separation Across Applications

| Application | Path | Tech Stack | Role |
|---|---|---|---|
| **Trivena Website** | `D:\Trivena\trivena_website` | React 18, Vite, Tailwind CSS | Public storefront, customer catalog, cart, orders |
| **Trivena Admin** | `D:\Trivena\trivena_admin_consol` | React 19, Vite, Lucide | Boutique management, inwarding, sales POS, expenses |
| **Common Backend** | `D:\Trivena\trivena_admin_console_backend` | Node.js 20, Express, AWS SDK v3 | Common REST API, DynamoDB transactions, S3 presigned URLs |
| **Documentation Source** | `D:\Trivena\trivena_admin_consol\docs` | Markdown | Preserved source of truth |

---

## 4. Single-Table Partition Strategy

| Entity | PK | SK | GSI1 (Lookup) | GSI2 (Chronological) | Access Pattern |
|---|---|---|---|---|---|
| **Product** | `USER#<uid>` | `PROD#<id>` | `CODE#<CODE_UPPER>` | `USER#<uid>#PRODUCT` | Admin stock / POS barcode query |
| **Media / Image** | `USER#<uid>` | `MEDIA#<id>` | `CODE#<CODE_UPPER>` | `USER#<uid>#MEDIA` | Image gallery, product photo linkage |
| **Banner** | `USER#<uid>` | `BANNER#<id>` | — | `USER#<uid>#BANNER` | Website homepage marketing carousels |
| **Content** | `USER#<uid>` | `CONTENT#<slug>` | — | `USER#<uid>#CONTENT` | Static CMS pages (About, Craft, FAQ) |
| **Category** | `USER#<uid>` | `TYPE#<id>` / `PATTERN#<id>` | `NAME#<name>` | `USER#<uid>#MASTER` | Public filter dropdowns |
| **Sale** | `USER#<uid>` | `SALE#<id>` | `SALE#<CODE_UPPER>` | `USER#<uid>#SALE` | Boutique retail ledger |
| **Expense** | `USER#<uid>` | `EXP#<id>` | — | `USER#<uid>#EXPENSE` | Store operational cost tracking |
| **Invoice** | `USER#<uid>` | `INV#<id>` | — | `USER#<uid>#INVOICE` | B2B supplier purchase bills |
