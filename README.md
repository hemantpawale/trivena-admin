# TRIVENA Admin Console — Standalone Backend API

Enterprise Standalone Node.js/Express Backend API for the TRIVENA Boutique Business Management Platform, architected with AWS DynamoDB Single-Table Design (`trivena_master`) and decoupled Supabase Authentication.

---

## 1. Architecture Highlights

- **Single-Table Design**: Collocates Products, Sales, Expenses, Invoices, and Master Catalogs under `trivena_master` table with zero relational joins.
- **ACID Sale Locking**: Uses AWS DynamoDB `TransactWriteCommand` to atomically record a sale and set product `is_sold = true` with condition expressions, preventing race conditions or double-selling.
- **Sub-10ms Latency**: All lookups leverage primary keys or Global Secondary Indexes (`GSI1` for barcode code lookups, `GSI2` for reverse-chronological feeds).
- **Multi-Tenant Isolation**: Every entity is scoped by Partition Key `USER#<tenant_id>`.
- **Identity Decoupling**: Supabase provides JWT session tokens and passwordless OTP, while commercial data lives strictly in AWS DynamoDB.
- **Offline / Local Resilience**: Supports local in-memory/mock DynamoDB storage engine when deployed offline or without cloud credentials.

---

## 2. Directory Structure

```text
D:\Trivena\trivena_admin_console_backend
├── src/
│   ├── config/         # AWS DynamoDB & Supabase configurations
│   ├── middleware/     # Auth & error handling middlewares
│   ├── routes/         # Express router for /api/dynamo/*
│   ├── services/       # DynamoDB single-table operations & transactions
│   ├── types/          # TypeScript domain models
│   ├── app.ts          # Express application setup
│   └── server.ts       # HTTP server listener
├── tests/              # Comprehensive automated test suite
├── scripts/            # Migration & seed scripts
├── docs/               # Technical documentation & implementation reports
├── .env.example        # Environment variable template
├── package.json        # Dependencies and lifecycle scripts
├── tsconfig.json       # TypeScript configuration
├── Dockerfile          # Multi-stage production container
└── README.md           # Project documentation
```

---

## 3. Quickstart

### Prerequisites
- Node.js 20+ LTS
- npm or pnpm

### Installation
```bash
npm install
```

### Environment Configuration
```bash
cp .env.example .env
```
Update `.env` with your AWS credentials or test with default local fallback mode.

### Running in Development
```bash
npm run dev
```

### Running Automated Test Suite
```bash
npm test
```

### Building for Production
```bash
npm run build
npm start
```

### Database Migration & Seed
```bash
npm run migrate
npm run seed
```

---

## 4. API Endpoints Overview

All endpoints are hosted under `/api/dynamo/*`:

| Endpoint | Method | Description |
|---|---|---|
| `/api/dynamo/status` | `GET` | Health check and DynamoDB connectivity status |
| `/api/dynamo/init-data` | `GET` | Hydrates full boutique ledger in single indexed query |
| `/api/dynamo/product` | `POST` | Inward single saree record |
| `/api/dynamo/products-batch` | `POST` | Batch write sarees in chunks of 25 |
| `/api/dynamo/product` | `PUT` | Update saree details |
| `/api/dynamo/product` | `DELETE` | Delete single saree |
| `/api/dynamo/products-bulk-delete` | `POST` | Bulk delete sarees |
| `/api/dynamo/sale` | `POST` | Atomic ACID 2-item sale checkout transaction |
| `/api/dynamo/sale` | `PUT` | Update sales record |
| `/api/dynamo/sale` | `DELETE` | Delete sales record |
| `/api/dynamo/sales-bulk-delete` | `POST` | Bulk delete sales records |
| `/api/dynamo/expense` | `POST` | Create operational expense record |
| `/api/dynamo/expense` | `PUT` | Update expense record |
| `/api/dynamo/expense` | `DELETE` | Delete expense record |
| `/api/dynamo/expenses-bulk-delete` | `POST` | Bulk delete expenses |
| `/api/dynamo/invoice` | `POST` | Create supplier invoice |
| `/api/dynamo/invoices-batch` | `POST` | Batch write supplier invoices |
| `/api/dynamo/invoice` | `PUT` | Update invoice |
| `/api/dynamo/invoice` | `DELETE` | Delete invoice |
| `/api/dynamo/invoices-bulk-delete` | `POST` | Bulk delete invoices |
| `/api/dynamo/master-defaults` | `PUT`/`POST` | Save pricing & margin defaults |
| `/api/dynamo/master-item` | `POST` | Create saree type, pattern, or color |
| `/api/dynamo/master-item` | `PUT` | Update master catalog item |
| `/api/dynamo/master-item` | `DELETE` | Delete master catalog item |
| `/api/dynamo/vendor` | `POST` | Create textile supplier profile |
| `/api/dynamo/vendor` | `PUT` | Update supplier profile |
| `/api/dynamo/vendor` | `DELETE` | Delete supplier profile |
