/**
 * TRIVENA Developer Seed Script
 * 
 * Populates test data for local development:
 * Products, Sales records, Expenses, and Invoices.
 */

import {
  dynamoPutMasterDefaults,
  dynamoBatchPutProducts,
  dynamoTransactSale,
  dynamoPutExpenseRecord,
  dynamoPutInvoice,
} from '../src/services/dynamoService';
import { Product, SellingRecord, ExpenseRecord, Invoice } from '../src/types';

const USER_ID = '00000000-0000-0000-0000-000000000001';

async function seedData() {
  console.log('================================================================');
  console.log(' Seeding TRIVENA Database with Sample Catalog Data');
  console.log('================================================================');

  // 1. Seed Store Defaults
  console.log('1. Setting Master Defaults...');
  await dynamoPutMasterDefaults(USER_ID, {
    brandCode: 'TR',
    codePrefix: 'TRIS',
    defaultMargin: 95,
    defaultExpenses: 260,
    defaultDiscount: 10,
    lowStockAlert: 0,
  });

  // 2. Seed Sample Products
  console.log('2. Inserting Sample Saree Products...');
  const sampleProducts: Product[] = [
    {
      id: 'prod-seed-01',
      code: 'TRIS01',
      sku: 'TRSATIPEC01',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Peach',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
      is_sold: false,
    },
    {
      id: 'prod-seed-02',
      code: 'TRIS02',
      sku: 'TRSATIP102',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Pista',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
      is_sold: false,
    },
    {
      id: 'prod-seed-03',
      code: 'TRIS03',
      sku: 'TRSATIME03',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Mehandi',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
      is_sold: false,
    },
    {
      id: 'prod-seed-04',
      code: 'TRIS04',
      sku: 'TRSATIPK04',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Pink',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
      is_sold: false,
    },
  ];

  await dynamoBatchPutProducts(USER_ID, sampleProducts);
  console.log(`   Created ${sampleProducts.length} sample products.`);

  // 3. Transact a Sale for prod-seed-01
  console.log('3. Transacting Sample Retail Sale (Atomic Checkout)...');
  const saleRecord: SellingRecord = {
    id: 'sale-seed-01',
    product_id: 'prod-seed-01',
    code: 'TRIS01',
    product_type: 'Morani Sequence',
    pattern: 'Tissue',
    color: 'Peach',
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
    sale_date: new Date().toISOString().split('T')[0],
    customer_name: 'Anjali Deshmukh',
    customer_phone: '9822012345',
    payment_method: 'UPI',
    created_at: new Date().toISOString(),
  };

  await dynamoTransactSale(USER_ID, saleRecord);
  console.log('   Atomic sale transaction completed. TRIS01 marked as sold.');

  // 4. Record Expense
  console.log('4. Logging Sample Operating Expense...');
  const expenseRecord: ExpenseRecord = {
    id: 'exp-seed-01',
    expense_date: new Date().toISOString().split('T')[0],
    vendor: 'Arihant Plastics',
    description: 'Boutique Carry Bags & Tag Strings',
    quantity: 200,
    per_qty_cost: 4.5,
    discount_percent: 0,
    gst_percent: 18,
    subtotal: 900,
    discount_amount: 0,
    gst_amount: 162,
    total_expense: 1062,
    paid_by: 'UPI',
    created_at: new Date().toISOString(),
  };

  await dynamoPutExpenseRecord(USER_ID, expenseRecord);
  console.log('   Created expense record.');

  // 5. Create Supplier Invoice
  console.log('5. Logging Sample Supplier Invoice...');
  const invoiceRecord: Invoice = {
    id: 'inv-seed-01',
    invoice_number: 'BS-2026-081',
    invoice_date: new Date().toISOString().split('T')[0],
    vendor: 'Bharat Synthetics',
    product_type: 'Morani Sequence',
    buying_quantity: 4,
    per_qty_cost: 745,
    discount_percent: 0,
    gst_percent: 5,
    delivery_charges: 100,
    total_amount: 3229,
    payment_status: 'Paid',
    paid_by: 'Bank Transfer',
    created_at: new Date().toISOString(),
  };

  await dynamoPutInvoice(USER_ID, invoiceRecord);
  console.log('   Created supplier invoice record.');

  console.log('================================================================');
  console.log(' Database Seed Finished Successfully!');
  console.log('================================================================');
}

seedData().catch((err) => {
  console.error('Seed script error:', err);
  process.exit(1);
});
