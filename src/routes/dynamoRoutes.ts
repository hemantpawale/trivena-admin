/**
 * Express REST Router for AWS DynamoDB Operations
 * 
 * Implements all 24+ documented endpoints according to API_DOCUMENTATION.md.
 * Scoped by multi-tenant partition key (USER#<userId>).
 */

import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, authMiddleware } from '../middleware/authMiddleware';
import { isDynamoConfigured, dynamoConfig } from '../config/dynamodb';
import {
  fetchAllTenantData,
  dynamoPutProduct,
  dynamoBatchPutProducts,
  dynamoUpdateProduct,
  dynamoDeleteProduct,
  dynamoBatchDeleteProducts,
  dynamoTransactSale,
  dynamoUpdateSellingRecord,
  dynamoDeleteSellingRecord,
  dynamoBatchDeleteSellingRecords,
  dynamoPutExpenseRecord,
  dynamoUpdateExpenseRecord,
  dynamoDeleteExpenseRecord,
  dynamoBatchDeleteExpenseRecords,
  dynamoPutInvoice,
  dynamoBatchPutInvoices,
  dynamoUpdateInvoice,
  dynamoDeleteInvoice,
  dynamoBatchDeleteInvoices,
  dynamoPutMasterDefaults,
  dynamoPutMasterItem,
  dynamoUpdateMasterItem,
  dynamoDeleteMasterItem,
  dynamoPutVendor,
  dynamoUpdateVendor,
  dynamoDeleteVendor,
} from '../services/dynamoService';
import { Product, SellingRecord, ExpenseRecord, Invoice, MasterItem, MasterVendor, MasterDefaults } from '../types';

const router = Router();

// ============================================================================
// 1. SYSTEM HEALTH & TENANT HYDRATION
// ============================================================================

/**
 * GET /api/dynamo/status
 * Health check inspecting DynamoDB readiness and AWS region.
 */
router.get('/status', (req: AuthenticatedRequest, res: Response) => {
  const configured = isDynamoConfigured() || process.env.NODE_ENV === 'test' || process.env.USE_MOCK_STORAGE === 'true';

  if (!configured) {
    res.status(503).json({
      configured: false,
      error: 'AWS DynamoDB is not configured in this environment. Falling back to local offline storage.',
    });
    return;
  }

  res.status(200).json({
    configured: true,
    region: dynamoConfig.region,
    tableName: dynamoConfig.tableName,
    endpoint: dynamoConfig.endpoint || 'AWS Cloud Native',
    status: 'ONLINE',
  });
});

// All subsequent routes require authentication / tenant resolution
router.use(authMiddleware);

/**
 * GET /api/dynamo/init-data
 * Hydrates complete store data in a single partition query.
 */
router.get('/init-data', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const data = await fetchAllTenantData(userId);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. INVENTORY & PRODUCT ENDPOINTS
// ============================================================================

/**
 * POST /api/dynamo/product
 * Creates a new saree inventory item.
 */
router.post('/product', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const product: Product = req.body.product;

    if (!product || !product.code) {
      res.status(400).json({ error: 'Missing product or product code in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!product.id) {
      product.id = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }
    if (!product.created_at) {
      product.created_at = new Date().toISOString();
    }

    await dynamoPutProduct(userId, product);
    res.status(200).json({
      success: true,
      product: {
        id: product.id,
        code: product.code,
        created_at: product.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/products-batch
 * Batch writes up to 1,000 sarees in chunks of 25.
 */
router.post('/products-batch', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const products: Product[] = req.body.products;

    if (!Array.isArray(products)) {
      res.status(400).json({ error: 'Payload must contain a products array', code: 'BAD_REQUEST' });
      return;
    }

    // Ensure all products have IDs
    products.forEach((p, index) => {
      if (!p.id) {
        p.id = `prod-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 6)}`;
      }
      if (!p.created_at) {
        p.created_at = new Date().toISOString();
      }
    });

    const count = await dynamoBatchPutProducts(userId, products);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/product
 * Updates saree attributes.
 */
router.put('/product', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id, updates } = req.body;

    if (!id || !updates) {
      res.status(400).json({ error: 'Missing id or updates in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateProduct(userId, id, updates);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/product
 * Removes a saree from inventory.
 */
router.delete('/product', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Missing id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteProduct(userId, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/products-bulk-delete
 * Purges multiple sarees in a batch operation.
 */
router.post('/products-bulk-delete', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { ids } = req.body;

    if (!Array.isArray(ids)) {
      res.status(400).json({ error: 'Payload must contain an ids array', code: 'BAD_REQUEST' });
      return;
    }

    const count = await dynamoBatchDeleteProducts(userId, ids);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. SALES & POS CHECKOUT ENDPOINTS (WITH ACID TRANSACTION)
// ============================================================================

/**
 * POST /api/dynamo/sale
 * Executes an ACID 2-item transaction: writes sale record and sets product is_sold=true.
 */
router.post('/sale', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const record: SellingRecord = req.body.record;

    if (!record || !record.code) {
      res.status(400).json({ error: 'Missing sale record or code in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!record.id) {
      record.id = `sale-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }
    if (!record.created_at) {
      record.created_at = new Date().toISOString();
    }
    if (!record.sale_date) {
      record.sale_date = new Date().toISOString().split('T')[0];
    }

    await dynamoTransactSale(userId, record);
    res.status(200).json({ success: true });
  } catch (err: any) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/sale
 * Updates attributes of a sale record.
 */
router.put('/sale', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id, updates } = req.body;

    if (!id || !updates) {
      res.status(400).json({ error: 'Missing id or updates in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateSellingRecord(userId, id, updates);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/sale
 * Deletes a sale record.
 */
router.delete('/sale', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Missing id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteSellingRecord(userId, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/sales-bulk-delete
 * Bulk deletes sale records.
 */
router.post('/sales-bulk-delete', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { ids } = req.body;

    if (!Array.isArray(ids)) {
      res.status(400).json({ error: 'Payload must contain an ids array', code: 'BAD_REQUEST' });
      return;
    }

    const count = await dynamoBatchDeleteSellingRecords(userId, ids);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. OPERATIONAL EXPENSE ENDPOINTS
// ============================================================================

/**
 * POST /api/dynamo/expense
 * Records an operational business expense.
 */
router.post('/expense', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const record: ExpenseRecord = req.body.record;

    if (!record) {
      res.status(400).json({ error: 'Missing expense record in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!record.id) {
      record.id = `exp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }
    if (!record.created_at) {
      record.created_at = new Date().toISOString();
    }
    if (!record.expense_date) {
      record.expense_date = new Date().toISOString().split('T')[0];
    }

    await dynamoPutExpenseRecord(userId, record);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/expense
 * Updates an expense record.
 */
router.put('/expense', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id, updates } = req.body;

    if (!id || !updates) {
      res.status(400).json({ error: 'Missing id or updates in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateExpenseRecord(userId, id, updates);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/expense
 * Deletes an expense record.
 */
router.delete('/expense', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Missing id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteExpenseRecord(userId, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/expenses-bulk-delete
 * Bulk deletes expense records.
 */
router.post('/expenses-bulk-delete', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { ids } = req.body;

    if (!Array.isArray(ids)) {
      res.status(400).json({ error: 'Payload must contain an ids array', code: 'BAD_REQUEST' });
      return;
    }

    const count = await dynamoBatchDeleteExpenseRecords(userId, ids);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. SUPPLIER INVOICE ENDPOINTS
// ============================================================================

/**
 * POST /api/dynamo/invoice
 * Creates a supplier invoice.
 */
router.post('/invoice', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const invoice: Invoice = req.body.invoice;

    if (!invoice) {
      res.status(400).json({ error: 'Missing invoice in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!invoice.id) {
      invoice.id = `inv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }
    if (!invoice.created_at) {
      invoice.created_at = new Date().toISOString();
    }
    if (!invoice.invoice_date) {
      invoice.invoice_date = new Date().toISOString().split('T')[0];
    }

    await dynamoPutInvoice(userId, invoice);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/invoices-batch
 * Batch writes supplier invoices.
 */
router.post('/invoices-batch', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const invoices: Invoice[] = req.body.invoices;

    if (!Array.isArray(invoices)) {
      res.status(400).json({ error: 'Payload must contain an invoices array', code: 'BAD_REQUEST' });
      return;
    }

    invoices.forEach((inv, index) => {
      if (!inv.id) {
        inv.id = `inv-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 6)}`;
      }
      if (!inv.created_at) {
        inv.created_at = new Date().toISOString();
      }
    });

    const count = await dynamoBatchPutInvoices(userId, invoices);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/invoice
 * Updates a supplier invoice.
 */
router.put('/invoice', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id, updates } = req.body;

    if (!id || !updates) {
      res.status(400).json({ error: 'Missing id or updates in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateInvoice(userId, id, updates);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/invoice
 * Deletes a supplier invoice.
 */
router.delete('/invoice', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Missing id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteInvoice(userId, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/invoices-bulk-delete
 * Bulk deletes supplier invoices.
 */
router.post('/invoices-bulk-delete', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { ids } = req.body;

    if (!Array.isArray(ids)) {
      res.status(400).json({ error: 'Payload must contain an ids array', code: 'BAD_REQUEST' });
      return;
    }

    const count = await dynamoBatchDeleteInvoices(userId, ids);
    res.status(200).json({ success: true, count });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 6. MASTER CONFIGURATION & VENDOR ENDPOINTS
// ============================================================================

/**
 * PUT or POST /api/dynamo/master-defaults
 * Saves default store parameters (margin %, default expenses, etc.)
 */
const handleMasterDefaults = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const defaults: MasterDefaults = req.body.defaults || req.body;

    if (!defaults) {
      res.status(400).json({ error: 'Missing defaults in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoPutMasterDefaults(userId, defaults);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
};

router.put('/master-defaults', handleMasterDefaults);
router.post('/master-defaults', handleMasterDefaults);

/**
 * POST /api/dynamo/master-item
 * Adds pattern, color, or product_type.
 */
router.post('/master-item', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const category = req.body.category as 'pattern' | 'color' | 'product_type';
    const item: MasterItem = req.body.item || {
      id: req.body.id || `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: req.body.name,
      code: req.body.code,
      color_hex: req.body.color_hex,
      created_at: new Date().toISOString(),
    };

    if (!category || !item || !item.name) {
      res.status(400).json({ error: 'Missing category or item name in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!item.id) {
      item.id = `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    }

    await dynamoPutMasterItem(userId, category, item);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/master-item
 * Updates pattern, color, or product_type.
 */
router.put('/master-item', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const category = req.body.category as 'pattern' | 'color' | 'product_type';
    const { id, name, code, color_hex } = req.body;

    if (!category || !id || !name) {
      res.status(400).json({ error: 'Missing category, id, or name in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateMasterItem(userId, category, id, name, code, color_hex);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/master-item
 * Deletes pattern, color, or product_type.
 */
router.delete('/master-item', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const category = req.body.category as 'pattern' | 'color' | 'product_type';
    const { id } = req.body;

    if (!category || !id) {
      res.status(400).json({ error: 'Missing category or id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteMasterItem(userId, category, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/dynamo/vendor
 * Creates a supplier / vendor profile.
 */
router.post('/vendor', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const vendor: MasterVendor = req.body.vendor || {
      id: req.body.id || `ven-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: req.body.name,
      contact_number: req.body.contact_number,
      address: req.body.address,
      city: req.body.city,
      gst_number: req.body.gst_number,
      created_at: new Date().toISOString(),
    };

    if (!vendor || !vendor.name) {
      res.status(400).json({ error: 'Missing vendor or vendor name in request payload', code: 'BAD_REQUEST' });
      return;
    }

    if (!vendor.id) {
      vendor.id = `ven-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    }

    await dynamoPutVendor(userId, vendor);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/dynamo/vendor
 * Updates supplier / vendor profile.
 */
router.put('/vendor', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id, updates } = req.body;

    if (!id || !updates) {
      res.status(400).json({ error: 'Missing id or updates in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoUpdateVendor(userId, id, updates);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/dynamo/vendor
 * Deletes supplier / vendor profile.
 */
router.delete('/vendor', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || req.body.userId || '00000000-0000-0000-0000-000000000001';
    const { id } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Missing id in request payload', code: 'BAD_REQUEST' });
      return;
    }

    await dynamoDeleteVendor(userId, id);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
