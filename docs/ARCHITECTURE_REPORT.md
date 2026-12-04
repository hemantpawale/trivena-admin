# TRIVENA Admin Console — Backend Architecture Report

## 1. Executive Architecture Summary

The TRIVENA Admin Console Standalone Backend is engineered to provide sub-10ms transactional performance, strict multi-tenant isolation, and resilient retail point-of-sale operations.

```mermaid
flowchart TD
    Client["Client UI (SPA)"] --> Router["Express Router (/api/dynamo/*)"]
    Router --> AuthMiddleware["Auth / Tenant Scoping Middleware"]
    AuthMiddleware --> Service["DynamoService (AWS SDK v3 DocumentClient)"]
    Service --> DDB[("AWS DynamoDB Table: trivena_master\nPK: USER#<userId>\nSK: <ENTITY>#<id>")]
    
    subgraph IdentityProvider ["Decoupled Identity"]
        AuthMiddleware -.->|Validate JWT| SupabaseAuth["Supabase Auth"]
    end
    
    subgraph FallbackEngine ["Resilience Engine"]
        Service -.->|Offline / Dev Mode| InMemoryStore["Single-Table In-Memory Store"]
    end
```

---

## 2. Key Architectural Decisions

### 2.1 Single-Table Design (`trivena_master`)
Traditional relational systems suffer from join overhead and connection limits in retail checkout environments. TRIVENA consolidates all business domains (Products, Sales, Expenses, Invoices, Master Defaults, and Suppliers) into one physical table:
- **Partition Key (`PK`)**: `USER#<user_id>` guarantees complete multi-tenant boundaries.
- **Sort Key (`SK`)**: `<ENTITY_PREFIX>#<id>` distinguishes entities (`PROD#`, `SALE#`, `EXP#`, `INV#`, `DEFAULTS`, `TYPE#`, `PATTERN#`, `COLOR#`, `VENDOR#`).
- **GSI1 (Barcode & Natural Key Lookup)**: `GSI1PK = USER#<userId>`, `GSI1SK = CODE#<CODE_UPPER>` enables sub-5ms barcode queries.
- **GSI2 (Reverse-Chronological Feeds)**: `GSI2PK = USER#<userId>#<ENTITY>`, `GSI2SK = <created_at_or_event_date>` enables date sorting without full table scans.

### 2.2 ACID Two-Item Transactions
To prevent inventory discrepancies and physical counter double-selling race conditions, sales checkout uses AWS DynamoDB's `TransactWriteCommand`:
1. **Item 1**: Writes `SALE#<sale_id>` record.
2. **Item 2**: Atomically updates `PROD#<product_id>` with:
   ```text
   ConditionExpression: attribute_exists(PK) AND (is_sold = :false OR attribute_not_exists(is_sold))
   ```
   If the saree is already sold, the transaction is rejected atomically with HTTP 409 Conflict.

### 2.3 Decoupled Identity & Commercial Storage
Supabase PostgreSQL is retired from commercial ledger operations. Supabase is retained strictly as an identity provider (issuing JWTs and OTP codes). Commercial data is housed exclusively in AWS DynamoDB.
