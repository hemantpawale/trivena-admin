# TRIVENA Admin Console — Backend API Reference

## 1. System Protocol & Base Configuration

- **Base URL**: `/api/dynamo`
- **Wire Format**: `application/json`
- **Default Headers**:
  - `Content-Type: application/json`
  - `Accept: application/json`
  - `Authorization: Bearer <token>` *(optional in offline mode)*
  - `X-User-Id: <uuid>` *(optional tenant override)*

---

## 2. System Health & Tenant Hydration Endpoints

### 2.1 GET `/api/dynamo/status`
Checks backend configuration, table status, and AWS region.

- **Request**: `GET /api/dynamo/status`
- **Success Response (200 OK)**:
  ```json
  {
    "configured": true,
    "region": "ap-south-1",
    "tableName": "trivena_master",
    "endpoint": "AWS Cloud Native",
    "status": "ONLINE"
  }
  ```
- **Unconfigured Response (503 Service Unavailable)**:
  ```json
  {
    "configured": false,
    "error": "AWS DynamoDB is not configured in this environment. Falling back to local offline storage."
  }
  ```

---

### 2.2 GET `/api/dynamo/init-data`
Hydrates all domain entities (`products`, `sales`, `expenses`, `invoices`, `defaults`, `master catalog`, `vendors`) for a tenant in a single indexed query (`PK = USER#<userId>`).

- **Request**: `GET /api/dynamo/init-data?userId=00000000-0000-0000-0000-000000000001`
- **Success Response (200 OK)**:
  ```json
  {
    "products": [...],
    "sellingRecords": [...],
    "expenseRecords": [...],
    "invoices": [...],
    "masterDefaults": {
      "brandCode": "TR",
      "codePrefix": "TRIS",
      "defaultMargin": 95,
      "defaultExpenses": 260,
      "defaultDiscount": 10,
      "lowStockAlert": 0
    },
    "patterns": [...],
    "colors": [...],
    "productTypes": [...],
    "vendors": [...]
  }
  ```

---

## 3. Inventory & Product Endpoints

### 3.1 POST `/api/dynamo/product`
Creates an inward saree inventory record.

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "product": {
      "id": "prod-001",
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
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "product": {
      "id": "prod-001",
      "code": "TRIS152",
      "created_at": "2026-11-25T10:00:00.000Z"
    }
  }
  ```

### 3.2 POST `/api/dynamo/products-batch`
Batch inserts sarees in chunks of 25 using DynamoDB `BatchWriteCommand`.

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "products": [
      { "code": "TRIS01", "purchase_price": 650, "product_type": "Silk" },
      { "code": "TRIS02", "purchase_price": 745, "product_type": "Tissue" }
    ]
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "count": 2
  }
  ```

### 3.3 PUT `/api/dynamo/product`
Updates saree attributes.

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "id": "prod-001",
    "updates": {
      "purchase_price": 790,
      "vendor": "Bharat Synthetics"
    }
  }
  ```
- **Response (200 OK)**:
  ```json
  { "success": true }
  ```

### 3.4 DELETE `/api/dynamo/product`
Deletes a saree from inventory.

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "id": "prod-001"
  }
  ```
- **Response (200 OK)**:
  ```json
  { "success": true }
  ```

### 3.5 POST `/api/dynamo/products-bulk-delete`
Bulk deletes sarees.

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "ids": ["prod-001", "prod-002", "prod-003"]
  }
  ```
- **Response (200 OK)**:
  ```json
  { "success": true, "count": 3 }
  ```

---

## 4. Sales & POS Checkout Endpoints

### 4.1 POST `/api/dynamo/sale`
**ACID 2-Item Transaction (`TransactWriteCommand`)**.
1. Puts `SALE#<sale_id>` record.
2. Updates `PROD#<product_id>` setting `is_sold = true` with ConditionExpression:
   `attribute_exists(PK) AND (is_sold = :false OR attribute_not_exists(is_sold))`

- **Request Body**:
  ```json
  {
    "userId": "00000000-0000-0000-0000-000000000001",
    "record": {
      "product_id": "prod-002",
      "code": "TRIS02",
      "product_type": "Morani Sequence",
      "pattern": "Tissue",
      "color": "Pista",
      "vendor": "Bharat Synthetics",
      "purchase_price": 745,
      "purchase_expenses": 260,
      "landing_cost": 1005,
      "margin_percent": 95,
      "tag_price": 1499,
      "selling_price": 1399,
      "discount_amount": 100,
      "discount_percent": 6.67,
      "profit": 394,
      "sale_date": "2026-11-25",
      "customer_name": "Pooja Sharma",
      "customer_phone": "9876543210",
      "payment_method": "UPI"
    }
  }
  ```
- **Success Response (200 OK)**:
  ```json
  { "success": true }
  ```
- **Conflict Response (409 Conflict)**:
  *Triggered if item is already sold.*
  ```json
  {
    "error": "This saree has already been sold or the transaction could not be verified.",
    "code": "CONDITIONAL_CHECK_FAILED"
  }
  ```

### 4.2 PUT `/api/dynamo/sale`
- **Request Body**: `{ "userId": "...", "id": "sale-001", "updates": { ... } }`
- **Response (200 OK)**: `{ "success": true }`

### 4.3 DELETE `/api/dynamo/sale`
- **Request Body**: `{ "userId": "...", "id": "sale-001" }`
- **Response (200 OK)**: `{ "success": true }`

### 4.4 POST `/api/dynamo/sales-bulk-delete`
- **Request Body**: `{ "userId": "...", "ids": ["sale-001", "sale-002"] }`
- **Response (200 OK)**: `{ "success": true, "count": 2 }`

---

## 5. Operational Expense Endpoints

- `POST /api/dynamo/expense`: Creates an expense record.
- `PUT /api/dynamo/expense`: Updates an expense record.
- `DELETE /api/dynamo/expense`: Deletes an expense record.
- `POST /api/dynamo/expenses-bulk-delete`: Bulk deletes expenses.

---

## 6. Supplier Invoice Endpoints

- `POST /api/dynamo/invoice`: Creates an invoice record.
- `POST /api/dynamo/invoices-batch`: Batch inserts invoices in chunks of 25.
- `PUT /api/dynamo/invoice`: Updates an invoice record.
- `DELETE /api/dynamo/invoice`: Deletes an invoice record.
- `POST /api/dynamo/invoices-bulk-delete`: Bulk deletes invoices.

---

## 7. Master Configuration & Vendor Endpoints

- `PUT /api/dynamo/master-defaults` & `POST /api/dynamo/master-defaults`: Updates store pricing and markup defaults.
- `POST /api/dynamo/master-item`: Creates category attribute (`pattern`, `color`, `product_type`).
- `PUT /api/dynamo/master-item`: Updates catalog attribute.
- `DELETE /api/dynamo/master-item`: Deletes catalog attribute.
- `POST /api/dynamo/vendor`: Registers a supplier profile.
- `PUT /api/dynamo/vendor`: Updates supplier profile.
- `DELETE /api/dynamo/vendor`: Deletes supplier profile.
