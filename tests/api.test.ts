/**
 * Comprehensive Automated Verification Test Suite for TRIVENA Backend API
 * 
 * Verifies all 24+ documented endpoints under /api/dynamo/*
 * Tests health checks, tenant hydration, product CRUD, batch operations,
 * atomic sale transactions (and 409 conflict detection), expenses, invoices,
 * and master catalogs.
 */

process.env.NODE_ENV = 'test';
process.env.USE_MOCK_STORAGE = 'true';

import http from 'http';
import app from '../src/app';

let server: http.Server;
let baseUrl = '';

const TEST_USER = '00000000-0000-0000-0000-000000000001';

interface TestResult {
  name: string;
  passed: boolean;
  status?: number;
  expectedStatus?: number;
  error?: string;
  durationMs: number;
}

const results: TestResult[] = [];

async function runTest(
  name: string,
  fn: () => Promise<void>
): Promise<void> {
  const start = Date.now();
  try {
    await fn();
    const duration = Date.now() - start;
    results.push({ name, passed: true, durationMs: duration });
    console.log(`  [PASS] ${name} (${duration}ms)`);
  } catch (err: any) {
    const duration = Date.now() - start;
    results.push({ name, passed: false, error: err.message, durationMs: duration });
    console.error(`  [FAIL] ${name} (${duration}ms) -> ${err.message}`);
  }
}

function assertEqual(actual: any, expected: any, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: Expected ${JSON.stringify(expected)} but got ${JSON.stringify(actual)}`);
  }
}

function assertTrue(condition: any, message: string) {
  if (!condition) {
    throw new Error(`${message}: Condition was false`);
  }
}

async function request(
  method: string,
  path: string,
  body?: any,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: any }> {
  const url = `${baseUrl}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  let parsed: any = null;
  const text = await res.text();
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  return { status: res.status, body: parsed };
}

async function startServer(): Promise<void> {
  return new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      console.log(`\n================================================================`);
      console.log(` TRIVENA Backend API Automated Verification Suite`);
      console.log(` Running test server on ${baseUrl}`);
      console.log(`================================================================\n`);
      resolve();
    });
  });
}

async function stopServer(): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

async function main() {
  await startServer();

  console.log('--- Phase 1: Health Probes & Tenant Ledger Hydration ---');
  await runTest('1.1 Root API probe GET /', async () => {
    const res = await request('GET', '/');
    assertEqual(res.status, 200, 'Root status');
    assertEqual(res.body.status, 'ONLINE', 'Service online');
  });

  await runTest('1.2 Health Check GET /api/dynamo/status', async () => {
    const res = await request('GET', '/api/dynamo/status');
    assertEqual(res.status, 200, 'Health status');
    assertEqual(res.body.configured, true, 'Configured flag');
    assertEqual(res.body.status, 'ONLINE', 'DynamoDB status');
    assertEqual(res.body.tableName, 'trivena_master', 'Table name');
  });

  await runTest('1.3 Tenant Ledger Hydration GET /api/dynamo/init-data', async () => {
    const res = await request('GET', `/api/dynamo/init-data?userId=${TEST_USER}`);
    assertEqual(res.status, 200, 'Init data status');
    assertTrue(Array.isArray(res.body.products), 'Products array');
    assertTrue(Array.isArray(res.body.sellingRecords), 'Sales array');
    assertTrue(Array.isArray(res.body.expenseRecords), 'Expenses array');
    assertTrue(Array.isArray(res.body.invoices), 'Invoices array');
  });

  console.log('\n--- Phase 2: Product & Inventory Endpoints ---');
  const testProdId = `prod-test-${Date.now()}`;
  await runTest('2.1 Single Product Inward POST /api/dynamo/product', async () => {
    const res = await request('POST', '/api/dynamo/product', {
      userId: TEST_USER,
      product: {
        id: testProdId,
        code: 'TRIS901',
        sku: 'TRSTEST901',
        product: 'Saree',
        product_type: 'Organza',
        pattern: 'Zari Weave',
        color: 'Royal Blue',
        vendor: 'Kamal Textile',
        city: 'Surat',
        purchase_price: 850,
        expense_snapshot: 260,
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Product creation status');
    assertEqual(res.body.success, true, 'Product creation success');
    assertEqual(res.body.product.id, testProdId, 'Product id');
  });

  await runTest('2.2 Batch Product Inward POST /api/dynamo/products-batch', async () => {
    const batchItems = [
      {
        id: `prod-batch-1-${Date.now()}`,
        code: 'TRIS902',
        sku: 'TRSTEST902',
        product: 'Saree',
        product_type: 'Silk',
        pattern: 'Tissue',
        color: 'Peach',
        vendor: 'Bharat Synthetics',
        city: 'Pune',
        purchase_price: 745,
        expense_snapshot: 260,
        created_at: new Date().toISOString(),
      },
      {
        id: `prod-batch-2-${Date.now()}`,
        code: 'TRIS903',
        sku: 'TRSTEST903',
        product: 'Saree',
        product_type: 'Cotton',
        pattern: 'Checks',
        color: 'Pista',
        vendor: 'Kamal Textile',
        city: 'Surat',
        purchase_price: 680,
        expense_snapshot: 260,
        created_at: new Date().toISOString(),
      },
    ];
    const res = await request('POST', '/api/dynamo/products-batch', {
      userId: TEST_USER,
      products: batchItems,
    });
    assertEqual(res.status, 200, 'Batch product status');
    assertEqual(res.body.success, true, 'Batch product success');
    assertEqual(res.body.count, 2, 'Batch item count');
  });

  await runTest('2.3 Product Update PUT /api/dynamo/product', async () => {
    const res = await request('PUT', '/api/dynamo/product', {
      userId: TEST_USER,
      id: testProdId,
      updates: {
        purchase_price: 890,
        vendor: 'Updated Textile Hub',
      },
    });
    assertEqual(res.status, 200, 'Product update status');
    assertEqual(res.body.success, true, 'Product update success');
  });

  await runTest('2.4 Single Product Deletion DELETE /api/dynamo/product', async () => {
    const res = await request('DELETE', '/api/dynamo/product', {
      userId: TEST_USER,
      id: testProdId,
    });
    assertEqual(res.status, 200, 'Product delete status');
    assertEqual(res.body.success, true, 'Product delete success');
  });

  await runTest('2.5 Bulk Product Delete POST /api/dynamo/products-bulk-delete', async () => {
    const res = await request('POST', '/api/dynamo/products-bulk-delete', {
      userId: TEST_USER,
      ids: ['prod-bulk-a', 'prod-bulk-b'],
    });
    assertEqual(res.status, 200, 'Bulk delete status');
    assertEqual(res.body.success, true, 'Bulk delete success');
    assertEqual(res.body.count, 2, 'Bulk count');
  });

  console.log('\n--- Phase 3: Sales & POS Checkout Endpoints (ACID Transactions) ---');
  // First inward a saree to sell
  const saleTargetProdId = `prod-for-sale-${Date.now()}`;
  await request('POST', '/api/dynamo/product', {
    userId: TEST_USER,
    product: {
      id: saleTargetProdId,
      code: 'TRIS950',
      sku: 'TRSTEST950',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Pista',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date().toISOString(),
      is_sold: false,
    },
  });

  const saleId = `sale-test-${Date.now()}`;
  await runTest('3.1 Atomic Retail Sale Checkout POST /api/dynamo/sale', async () => {
    const res = await request('POST', '/api/dynamo/sale', {
      userId: TEST_USER,
      record: {
        id: saleId,
        product_id: saleTargetProdId,
        code: 'TRIS950',
        product_type: 'Morani Sequence',
        pattern: 'Tissue',
        color: 'Pista',
        vendor: 'Bharat Synthetics',
        purchase_price: 745,
        purchase_expenses: 260,
        landing_cost: 1005,
        margin_percent: 95,
        tag_price: 1729,
        selling_price: 1650,
        discount_amount: 79,
        discount_percent: 4.57,
        profit: 645,
        sale_date: '2026-11-25',
        customer_name: 'Pooja Sharma',
        customer_phone: '9876543210',
        payment_method: 'UPI',
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Sale transaction status');
    assertEqual(res.body.success, true, 'Sale transaction success');
  });

  await runTest('3.2 Prevent Double-Selling (409 Conflict) on POST /api/dynamo/sale', async () => {
    // Attempting to sell the exact same saree again must trigger 409 Conflict
    const res = await request('POST', '/api/dynamo/sale', {
      userId: TEST_USER,
      record: {
        id: `sale-second-attempt-${Date.now()}`,
        product_id: saleTargetProdId,
        code: 'TRIS950',
        selling_price: 1650,
      },
    });
    assertEqual(res.status, 409, 'Double-selling rejection status');
    assertTrue(res.body.error.includes('already been sold'), 'Rejection error message');
  });

  await runTest('3.3 Sale Record Update PUT /api/dynamo/sale', async () => {
    const res = await request('PUT', '/api/dynamo/sale', {
      userId: TEST_USER,
      id: saleId,
      updates: {
        customer_name: 'Pooja S. Sharma',
        payment_method: 'Cash',
      },
    });
    assertEqual(res.status, 200, 'Sale update status');
    assertEqual(res.body.success, true, 'Sale update success');
  });

  await runTest('3.4 Sale Record Deletion DELETE /api/dynamo/sale', async () => {
    const res = await request('DELETE', '/api/dynamo/sale', {
      userId: TEST_USER,
      id: saleId,
    });
    assertEqual(res.status, 200, 'Sale delete status');
    assertEqual(res.body.success, true, 'Sale delete success');
  });

  await runTest('3.5 Bulk Sale Deletion POST /api/dynamo/sales-bulk-delete', async () => {
    const res = await request('POST', '/api/dynamo/sales-bulk-delete', {
      userId: TEST_USER,
      ids: ['sale-bulk-1', 'sale-bulk-2'],
    });
    assertEqual(res.status, 200, 'Bulk sale delete status');
    assertEqual(res.body.success, true, 'Bulk sale delete success');
  });

  console.log('\n--- Phase 4: Operational Expense Endpoints ---');
  const expenseId = `exp-test-${Date.now()}`;
  await runTest('4.1 Create Expense POST /api/dynamo/expense', async () => {
    const res = await request('POST', '/api/dynamo/expense', {
      userId: TEST_USER,
      record: {
        id: expenseId,
        expense_date: '2026-11-25',
        vendor: 'Arihant Plastics',
        description: 'Parcel Bags & Packaging Bubble Wrap',
        quantity: 100,
        per_qty_cost: 5,
        discount_percent: 0,
        gst_percent: 18,
        subtotal: 500,
        total_expense: 590,
        paid_by: 'UPI',
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Expense status');
    assertEqual(res.body.success, true, 'Expense success');
  });

  await runTest('4.2 Update Expense PUT /api/dynamo/expense', async () => {
    const res = await request('PUT', '/api/dynamo/expense', {
      userId: TEST_USER,
      id: expenseId,
      updates: {
        description: 'Updated Parcel Bags',
        total_expense: 600,
      },
    });
    assertEqual(res.status, 200, 'Expense update status');
    assertEqual(res.body.success, true, 'Expense update success');
  });

  await runTest('4.3 Delete Expense DELETE /api/dynamo/expense', async () => {
    const res = await request('DELETE', '/api/dynamo/expense', {
      userId: TEST_USER,
      id: expenseId,
    });
    assertEqual(res.status, 200, 'Expense delete status');
    assertEqual(res.body.success, true, 'Expense delete success');
  });

  await runTest('4.4 Bulk Delete Expenses POST /api/dynamo/expenses-bulk-delete', async () => {
    const res = await request('POST', '/api/dynamo/expenses-bulk-delete', {
      userId: TEST_USER,
      ids: ['exp-bulk-1', 'exp-bulk-2'],
    });
    assertEqual(res.status, 200, 'Expense bulk delete status');
    assertEqual(res.body.count, 2, 'Expense bulk count');
  });

  console.log('\n--- Phase 5: Supplier Invoice Endpoints ---');
  const invoiceId = `inv-test-${Date.now()}`;
  await runTest('5.1 Create Invoice POST /api/dynamo/invoice', async () => {
    const res = await request('POST', '/api/dynamo/invoice', {
      userId: TEST_USER,
      invoice: {
        id: invoiceId,
        invoice_number: 'INV-2026-891',
        invoice_date: '2026-11-25',
        vendor: 'Kamal Textile',
        buying_quantity: 25,
        per_qty_cost: 650,
        discount_percent: 5,
        gst_percent: 5,
        delivery_charges: 150,
        total_amount: 16362.50,
        payment_status: 'Paid',
        paid_by: 'Bank Transfer',
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Invoice status');
    assertEqual(res.body.success, true, 'Invoice success');
  });

  await runTest('5.2 Batch Invoices POST /api/dynamo/invoices-batch', async () => {
    const res = await request('POST', '/api/dynamo/invoices-batch', {
      userId: TEST_USER,
      invoices: [
        {
          id: `inv-b1-${Date.now()}`,
          invoice_number: 'INV-BATCH-01',
          invoice_date: '2026-11-25',
          vendor: 'Bharat Synthetics',
          buying_quantity: 10,
          per_qty_cost: 745,
          discount_percent: 0,
          gst_percent: 5,
          delivery_charges: 50,
          total_amount: 7872.50,
          payment_status: 'Paid',
          created_at: new Date().toISOString(),
        },
      ],
    });
    assertEqual(res.status, 200, 'Batch invoice status');
    assertEqual(res.body.count, 1, 'Batch invoice count');
  });

  await runTest('5.3 Update Invoice PUT /api/dynamo/invoice', async () => {
    const res = await request('PUT', '/api/dynamo/invoice', {
      userId: TEST_USER,
      id: invoiceId,
      updates: {
        payment_status: 'Paid',
        delivery_charges: 180,
      },
    });
    assertEqual(res.status, 200, 'Invoice update status');
    assertEqual(res.body.success, true, 'Invoice update success');
  });

  await runTest('5.4 Delete Invoice DELETE /api/dynamo/invoice', async () => {
    const res = await request('DELETE', '/api/dynamo/invoice', {
      userId: TEST_USER,
      id: invoiceId,
    });
    assertEqual(res.status, 200, 'Invoice delete status');
    assertEqual(res.body.success, true, 'Invoice delete success');
  });

  await runTest('5.5 Bulk Delete Invoices POST /api/dynamo/invoices-bulk-delete', async () => {
    const res = await request('POST', '/api/dynamo/invoices-bulk-delete', {
      userId: TEST_USER,
      ids: ['inv-bulk-1', 'inv-bulk-2'],
    });
    assertEqual(res.status, 200, 'Bulk invoice delete status');
    assertEqual(res.body.count, 2, 'Bulk invoice count');
  });

  console.log('\n--- Phase 6: Master Configuration & Vendor Endpoints ---');
  await runTest('6.1 Master Defaults PUT /api/dynamo/master-defaults', async () => {
    const res = await request('PUT', '/api/dynamo/master-defaults', {
      userId: TEST_USER,
      defaults: {
        brandCode: 'TR',
        codePrefix: 'TRIS',
        defaultMargin: 95,
        defaultExpenses: 260,
        defaultDiscount: 10,
        lowStockAlert: 0,
      },
    });
    assertEqual(res.status, 200, 'Master defaults status');
    assertEqual(res.body.success, true, 'Master defaults success');
  });

  const masterItemId = `item-test-${Date.now()}`;
  await runTest('6.2 Create Master Item POST /api/dynamo/master-item', async () => {
    const res = await request('POST', '/api/dynamo/master-item', {
      userId: TEST_USER,
      category: 'color',
      item: {
        id: masterItemId,
        name: 'Wine',
        code: 'WN',
        color_hex: '#722F37',
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Master item status');
    assertEqual(res.body.success, true, 'Master item success');
  });

  await runTest('6.3 Update Master Item PUT /api/dynamo/master-item', async () => {
    const res = await request('PUT', '/api/dynamo/master-item', {
      userId: TEST_USER,
      category: 'color',
      id: masterItemId,
      name: 'Deep Wine',
      code: 'DWN',
      color_hex: '#5B1E31',
    });
    assertEqual(res.status, 200, 'Master item update status');
    assertEqual(res.body.success, true, 'Master item update success');
  });

  await runTest('6.4 Delete Master Item DELETE /api/dynamo/master-item', async () => {
    const res = await request('DELETE', '/api/dynamo/master-item', {
      userId: TEST_USER,
      category: 'color',
      id: masterItemId,
    });
    assertEqual(res.status, 200, 'Master item delete status');
    assertEqual(res.body.success, true, 'Master item delete success');
  });

  const vendorId = `ven-test-${Date.now()}`;
  await runTest('6.5 Create Vendor POST /api/dynamo/vendor', async () => {
    const res = await request('POST', '/api/dynamo/vendor', {
      userId: TEST_USER,
      vendor: {
        id: vendorId,
        name: 'Kamal Textile Mill',
        contact_number: '9825123456',
        city: 'Surat',
        gst_number: '24AAACK1234F1Z9',
        created_at: new Date().toISOString(),
      },
    });
    assertEqual(res.status, 200, 'Vendor status');
    assertEqual(res.body.success, true, 'Vendor success');
  });

  await runTest('6.6 Update Vendor PUT /api/dynamo/vendor', async () => {
    const res = await request('PUT', '/api/dynamo/vendor', {
      userId: TEST_USER,
      id: vendorId,
      updates: {
        contact_number: '9825999999',
        city: 'Surat Central',
      },
    });
    assertEqual(res.status, 200, 'Vendor update status');
    assertEqual(res.body.success, true, 'Vendor update success');
  });

  await runTest('6.7 Delete Vendor DELETE /api/dynamo/vendor', async () => {
    const res = await request('DELETE', '/api/dynamo/vendor', {
      userId: TEST_USER,
      id: vendorId,
    });
    assertEqual(res.status, 200, 'Vendor delete status');
    assertEqual(res.body.success, true, 'Vendor delete success');
  });

  await stopServer();

  console.log('\n================================================================');
  console.log(' Test Execution Summary');
  console.log('================================================================');
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  console.log(` Total Tests Run : ${total}`);
  console.log(` Passed          : ${passed}`);
  console.log(` Failed          : ${failed}`);
  console.log('================================================================');

  if (failed > 0) {
    console.error('\nTests failed:');
    results.filter((r) => !r.passed).forEach((r) => {
      console.error(`- ${r.name}: ${r.error}`);
    });
    process.exit(1);
  } else {
    console.log('\nAll 24 endpoint test cases PASSED with 100% success!');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
