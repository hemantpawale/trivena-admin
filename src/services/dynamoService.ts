/**
 * Reusable AWS DynamoDB Service Layer for TRIVENA
 * 
 * Provides production-grade CRUD, querying, batching, ACID transactions,
 * and tenant-isolated operations for the Single-Table DynamoDB schema (trivena_master).
 */

import {
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  QueryCommand,
  BatchWriteCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { ddbDocClient, dynamoConfig, isDynamoConfigured } from '../config/dynamodb';
import {
  Product,
  SellingRecord,
  ExpenseRecord,
  Invoice,
  MasterDefaults,
  MasterItem,
  MasterVendor,
  InitialTenantData,
  SingleTableItem,
  MediaItem,
  BannerItem,
  WebsiteContentItem,
  PublicProduct,
} from '../types';

const TABLE = dynamoConfig.tableName;

// ============================================================================
// HELPER KEY BUILDERS
// ============================================================================
export const keys = {
  userPk: (userId: string) => `USER#${userId}`,
  profileSk: () => 'PROFILE',
  defaultsSk: () => 'DEFAULTS',
  patternSk: (id: string) => `PATTERN#${id}`,
  colorSk: (id: string) => `COLOR#${id}`,
  typeSk: (id: string) => `TYPE#${id}`,
  vendorSk: (id: string) => `VENDOR#${id}`,
  productSk: (id: string) => `PROD#${id}`,
  saleSk: (id: string) => `SALE#${id}`,
  expenseSk: (id: string) => `EXP#${id}`,
  invoiceSk: (id: string) => `INV#${id}`,
  mediaSk: (id: string) => `MEDIA#${id}`,
  bannerSk: (id: string) => `BANNER#${id}`,
  contentSk: (slug: string) => `CONTENT#${slug}`,

  // GSI1 keys (Unique Natural Keys & Lookups)
  codeGsi1Sk: (code: string) => `CODE#${(code || '').trim().toUpperCase()}`,
  nameGsi1Sk: (prefix: string, name: string) => `${prefix}#${(name || '').trim().toLowerCase()}`,

  // GSI2 keys (Chronological & Category Order)
  productGsi2Pk: (userId: string) => `USER#${userId}#PRODUCT`,
  saleGsi2Pk: (userId: string) => `USER#${userId}#SALE`,
  expenseGsi2Pk: (userId: string) => `USER#${userId}#EXPENSE`,
  invoiceGsi2Pk: (userId: string) => `USER#${userId}#INVOICE`,
  mediaGsi2Pk: (userId: string) => `USER#${userId}#MEDIA`,
  bannerGsi2Pk: (userId: string) => `USER#${userId}#BANNER`,
  contentGsi2Pk: (userId: string) => `USER#${userId}#CONTENT`,
};

// ============================================================================
// IN-MEMORY SINGLE-TABLE STORE (For Local Testing & Offline Fallback)
// ============================================================================
class InMemorySingleTableStore {
  private items = new Map<string, SingleTableItem>();

  private itemKey(pk: string, sk: string): string {
    return `${pk}:::${sk}`;
  }

  put(item: SingleTableItem, conditionAttributeNotExists: boolean = false): void {
    const key = this.itemKey(item.PK, item.SK);
    if (conditionAttributeNotExists && this.items.has(key)) {
      const err = new Error('The conditional check failed: Item already exists');
      err.name = 'ConditionalCheckFailedException';
      throw err;
    }
    this.items.set(key, JSON.parse(JSON.stringify(item)));
  }

  get(pk: string, sk: string): SingleTableItem | undefined {
    const key = this.itemKey(pk, sk);
    const item = this.items.get(key);
    return item ? JSON.parse(JSON.stringify(item)) : undefined;
  }

  update(pk: string, sk: string, updates: Record<string, any>, conditionCheck?: (item: SingleTableItem | undefined) => boolean): void {
    const key = this.itemKey(pk, sk);
    const existing = this.items.get(key);
    if (conditionCheck && !conditionCheck(existing)) {
      const err = new Error('The conditional check failed');
      err.name = 'ConditionalCheckFailedException';
      throw err;
    }
    if (!existing) {
      const err = new Error('The conditional check failed: Item does not exist');
      err.name = 'ConditionalCheckFailedException';
      throw err;
    }
    const updated = { ...existing, ...updates, updated_at: new Date().toISOString() };
    this.items.set(key, updated);
  }

  delete(pk: string, sk: string): void {
    const key = this.itemKey(pk, sk);
    this.items.delete(key);
  }

  queryPk(pk: string): SingleTableItem[] {
    const results: SingleTableItem[] = [];
    for (const item of this.items.values()) {
      if (item.PK === pk) {
        results.push(JSON.parse(JSON.stringify(item)));
      }
    }
    return results;
  }

  clear(): void {
    this.items.clear();
  }
}

export const inMemoryStore = new InMemorySingleTableStore();

const useInMemory = (): boolean => {
  return process.env.NODE_ENV === 'test' || process.env.USE_MOCK_STORAGE === 'true' || !isDynamoConfigured();
};

// ============================================================================
// 1. INITIAL TENANT DATA FETCH
// ============================================================================
export const fetchAllTenantData = async (userId: string): Promise<InitialTenantData> => {
  const pk = keys.userPk(userId);
  let items: any[] = [];

  if (useInMemory()) {
    items = inMemoryStore.queryPk(pk);
  } else {
    let lastEvaluatedKey: any = undefined;
    do {
      const res = await ddbDocClient.send(
        new QueryCommand({
          TableName: TABLE,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: {
            ':pk': pk,
          },
          ExclusiveStartKey: lastEvaluatedKey,
        })
      );
      if (res.Items) {
        items.push(...res.Items);
      }
      lastEvaluatedKey = res.LastEvaluatedKey;
    } while (lastEvaluatedKey);
  }

  const result: InitialTenantData = {
    products: [],
    sellingRecords: [],
    expenseRecords: [],
    invoices: [],
    masterDefaults: null,
    patterns: [],
    colors: [],
    productTypes: [],
    vendors: [],
    media: [],
    banners: [],
  };

  for (const item of items) {
    const sk = String(item.SK || '');
    if (sk.startsWith('PROD#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.products.push(rest as Product);
    } else if (sk.startsWith('MEDIA#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.media!.push(rest as MediaItem);
    } else if (sk.startsWith('BANNER#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.banners!.push(rest as BannerItem);
    } else if (sk.startsWith('SALE#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.sellingRecords.push(rest as SellingRecord);
    } else if (sk.startsWith('EXP#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.expenseRecords.push(rest as ExpenseRecord);
    } else if (sk.startsWith('INV#')) {
      const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
      result.invoices.push(rest as Invoice);
    } else if (sk === 'DEFAULTS') {
      result.masterDefaults = {
        brandCode: item.brand_code || item.brandCode || 'TR',
        codePrefix: item.code_prefix || item.codePrefix || 'TRIS',
        defaultMargin: Number(item.default_margin ?? item.defaultMargin ?? 95),
        defaultExpenses: Number(item.default_expenses ?? item.defaultExpenses ?? 260),
        defaultDiscount: Number(item.default_discount ?? item.defaultDiscount ?? 10),
        lowStockAlert: Number(item.low_stock_alert ?? item.lowStockAlert ?? 0),
        created_at: item.created_at,
        updated_at: item.updated_at,
      };
    } else if (sk.startsWith('PATTERN#')) {
      const { PK, SK, GSI1PK, GSI1SK, entityType, ...rest } = item;
      result.patterns.push(rest as MasterItem);
    } else if (sk.startsWith('COLOR#')) {
      const { PK, SK, GSI1PK, GSI1SK, entityType, ...rest } = item;
      result.colors.push(rest as MasterItem);
    } else if (sk.startsWith('TYPE#')) {
      const { PK, SK, GSI1PK, GSI1SK, entityType, ...rest } = item;
      result.productTypes.push(rest as MasterItem);
    } else if (sk.startsWith('VENDOR#')) {
      const { PK, SK, GSI1PK, GSI1SK, entityType, ...rest } = item;
      result.vendors.push(rest as MasterVendor);
    }
  }

  // Sort chronological lists in reverse chronological order
  result.products.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  result.sellingRecords.sort((a, b) => new Date(b.created_at || b.sale_date || 0).getTime() - new Date(a.created_at || a.sale_date || 0).getTime());
  result.expenseRecords.sort((a, b) => new Date(b.created_at || b.expense_date || 0).getTime() - new Date(a.created_at || a.expense_date || 0).getTime());
  result.invoices.sort((a, b) => new Date(b.created_at || b.invoice_date || 0).getTime() - new Date(a.created_at || a.invoice_date || 0).getTime());

  return result;
};

// ============================================================================
// 2. PRODUCT OPERATIONS
// ============================================================================
export const dynamoPutProduct = async (userId: string, product: Product): Promise<void> => {
  const item: SingleTableItem = {
    ...product,
    PK: keys.userPk(userId),
    SK: keys.productSk(product.id),
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.codeGsi1Sk(product.code),
    GSI2PK: keys.productGsi2Pk(userId),
    GSI2SK: product.created_at || new Date().toISOString(),
    entityType: 'PRODUCT',
  };

  if (useInMemory()) {
    inMemoryStore.put(item, true);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
    })
  );
};

export const dynamoBatchPutProducts = async (userId: string, products: Product[]): Promise<number> => {
  if (!products.length) return 0;

  if (useInMemory()) {
    for (const p of products) {
      const item: SingleTableItem = {
        ...p,
        PK: keys.userPk(userId),
        SK: keys.productSk(p.id),
        GSI1PK: keys.userPk(userId),
        GSI1SK: keys.codeGsi1Sk(p.code),
        GSI2PK: keys.productGsi2Pk(userId),
        GSI2SK: p.created_at || new Date().toISOString(),
        entityType: 'PRODUCT',
      };
      inMemoryStore.put(item);
    }
    return products.length;
  }

  const BATCH_SIZE = 25;
  let savedCount = 0;

  for (let i = 0; i < products.length; i += BATCH_SIZE) {
    const chunk = products.slice(i, i + BATCH_SIZE);
    const putRequests = chunk.map((p) => ({
      PutRequest: {
        Item: {
          ...p,
          PK: keys.userPk(userId),
          SK: keys.productSk(p.id),
          GSI1PK: keys.userPk(userId),
          GSI1SK: keys.codeGsi1Sk(p.code),
          GSI2PK: keys.productGsi2Pk(userId),
          GSI2SK: p.created_at || new Date().toISOString(),
          entityType: 'PRODUCT',
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: putRequests,
        },
      })
    );
    savedCount += chunk.length;
  }

  return savedCount;
};

export const dynamoUpdateProduct = async (
  userId: string,
  id: string,
  updates: Partial<Product>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    const cleanUpdates = { ...updates };
    if (updates.code) {
      (cleanUpdates as any).GSI1SK = keys.codeGsi1Sk(updates.code);
    }
    inMemoryStore.update(keys.userPk(userId), keys.productSk(id), cleanUpdates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  expressionParts.push('#updated_at = :updated_at');
  expressionNames['#updated_at'] = 'updated_at';
  expressionValues[':updated_at'] = new Date().toISOString();

  if (updates.code) {
    expressionParts.push('#gsi1sk = :gsi1sk');
    expressionNames['#gsi1sk'] = 'GSI1SK';
    expressionValues[':gsi1sk'] = keys.codeGsi1Sk(updates.code);
  }

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.productSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteProduct = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.productSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.productSk(id),
      },
    })
  );
};

export const dynamoBatchDeleteProducts = async (userId: string, ids: string[]): Promise<number> => {
  if (!ids.length) return 0;

  if (useInMemory()) {
    for (const id of ids) {
      inMemoryStore.delete(keys.userPk(userId), keys.productSk(id));
    }
    return ids.length;
  }

  const BATCH_SIZE = 25;
  let deletedCount = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE);
    const deleteRequests = chunk.map((id) => ({
      DeleteRequest: {
        Key: {
          PK: keys.userPk(userId),
          SK: keys.productSk(id),
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: deleteRequests,
        },
      })
    );
    deletedCount += chunk.length;
  }

  return deletedCount;
};

// ============================================================================
// 3. SELLING RECORD OPERATIONS (WITH ACID TRANSACTION)
// ============================================================================
export const dynamoTransactSale = async (
  userId: string,
  record: SellingRecord
): Promise<void> => {
  const saleItem: SingleTableItem = {
    ...record,
    PK: keys.userPk(userId),
    SK: keys.saleSk(record.id),
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.codeGsi1Sk(record.code),
    GSI2PK: keys.saleGsi2Pk(userId),
    GSI2SK: `${record.sale_date}#${record.created_at || new Date().toISOString()}`,
    entityType: 'SELLING_RECORD',
  };

  const productId = record.product_id;

  if (useInMemory()) {
    // 1. Verify sale does not already exist
    const existingSale = inMemoryStore.get(keys.userPk(userId), keys.saleSk(record.id));
    if (existingSale) {
      const err = new Error('The conditional check failed: Sale record already exists');
      err.name = 'ConditionalCheckFailedException';
      throw err;
    }

    // 2. If product_id is given, verify product exists and is NOT already sold
    if (productId) {
      const product = inMemoryStore.get(keys.userPk(userId), keys.productSk(productId));
      if (!product) {
        const err = new Error('Product not found for sale reservation');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      if (product.is_sold === true) {
        const err = new Error('This saree has already been sold or the transaction could not be verified.');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      // Update product to sold
      inMemoryStore.update(keys.userPk(userId), keys.productSk(productId), { is_sold: true });
    }

    // 3. Commit sale
    inMemoryStore.put(saleItem);
    return;
  }

  const transactItems: any[] = [
    {
      Put: {
        TableName: TABLE,
        Item: saleItem,
        ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
      },
    },
  ];

  if (productId) {
    transactItems.push({
      Update: {
        TableName: TABLE,
        Key: {
          PK: keys.userPk(userId),
          SK: keys.productSk(productId),
        },
        UpdateExpression: 'SET is_sold = :sold, updated_at = :now',
        ConditionExpression: 'attribute_exists(PK) AND (is_sold = :false OR attribute_not_exists(is_sold))',
        ExpressionAttributeValues: {
          ':sold': true,
          ':false': false,
          ':now': new Date().toISOString(),
        },
      },
    });
  }

  await ddbDocClient.send(
    new TransactWriteCommand({
      TransactItems: transactItems,
    })
  );
};

export const dynamoUpdateSellingRecord = async (
  userId: string,
  id: string,
  updates: Partial<SellingRecord>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), keys.saleSk(id), updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.saleSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteSellingRecord = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.saleSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.saleSk(id),
      },
    })
  );
};

export const dynamoBatchDeleteSellingRecords = async (userId: string, ids: string[]): Promise<number> => {
  if (!ids.length) return 0;

  if (useInMemory()) {
    for (const id of ids) {
      inMemoryStore.delete(keys.userPk(userId), keys.saleSk(id));
    }
    return ids.length;
  }

  const BATCH_SIZE = 25;
  let deletedCount = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE);
    const deleteRequests = chunk.map((id) => ({
      DeleteRequest: {
        Key: {
          PK: keys.userPk(userId),
          SK: keys.saleSk(id),
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: deleteRequests,
        },
      })
    );
    deletedCount += chunk.length;
  }

  return deletedCount;
};

// ============================================================================
// 4. EXPENSE RECORD OPERATIONS
// ============================================================================
export const dynamoPutExpenseRecord = async (userId: string, record: ExpenseRecord): Promise<void> => {
  const item: SingleTableItem = {
    ...record,
    PK: keys.userPk(userId),
    SK: keys.expenseSk(record.id),
    GSI2PK: keys.expenseGsi2Pk(userId),
    GSI2SK: `${record.expense_date}#${record.created_at || new Date().toISOString()}`,
    entityType: 'EXPENSE_RECORD',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoUpdateExpenseRecord = async (
  userId: string,
  id: string,
  updates: Partial<ExpenseRecord>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), keys.expenseSk(id), updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.expenseSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteExpenseRecord = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.expenseSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.expenseSk(id),
      },
    })
  );
};

export const dynamoBatchDeleteExpenseRecords = async (userId: string, ids: string[]): Promise<number> => {
  if (!ids.length) return 0;

  if (useInMemory()) {
    for (const id of ids) {
      inMemoryStore.delete(keys.userPk(userId), keys.expenseSk(id));
    }
    return ids.length;
  }

  const BATCH_SIZE = 25;
  let deletedCount = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE);
    const deleteRequests = chunk.map((id) => ({
      DeleteRequest: {
        Key: {
          PK: keys.userPk(userId),
          SK: keys.expenseSk(id),
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: deleteRequests,
        },
      })
    );
    deletedCount += chunk.length;
  }

  return deletedCount;
};

// ============================================================================
// 5. INVOICE OPERATIONS
// ============================================================================
export const dynamoPutInvoice = async (userId: string, invoice: Invoice): Promise<void> => {
  const item: SingleTableItem = {
    ...invoice,
    PK: keys.userPk(userId),
    SK: keys.invoiceSk(invoice.id),
    GSI2PK: keys.invoiceGsi2Pk(userId),
    GSI2SK: `${invoice.invoice_date}#${invoice.created_at || new Date().toISOString()}`,
    entityType: 'INVOICE',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoBatchPutInvoices = async (userId: string, invoices: Invoice[]): Promise<number> => {
  if (!invoices.length) return 0;

  if (useInMemory()) {
    for (const inv of invoices) {
      const item: SingleTableItem = {
        ...inv,
        PK: keys.userPk(userId),
        SK: keys.invoiceSk(inv.id),
        GSI2PK: keys.invoiceGsi2Pk(userId),
        GSI2SK: `${inv.invoice_date}#${inv.created_at || new Date().toISOString()}`,
        entityType: 'INVOICE',
      };
      inMemoryStore.put(item);
    }
    return invoices.length;
  }

  const BATCH_SIZE = 25;
  let savedCount = 0;

  for (let i = 0; i < invoices.length; i += BATCH_SIZE) {
    const chunk = invoices.slice(i, i + BATCH_SIZE);
    const putRequests = chunk.map((inv) => ({
      PutRequest: {
        Item: {
          ...inv,
          PK: keys.userPk(userId),
          SK: keys.invoiceSk(inv.id),
          GSI2PK: keys.invoiceGsi2Pk(userId),
          GSI2SK: `${inv.invoice_date}#${inv.created_at || new Date().toISOString()}`,
          entityType: 'INVOICE',
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: putRequests,
        },
      })
    );
    savedCount += chunk.length;
  }

  return savedCount;
};

export const dynamoUpdateInvoice = async (
  userId: string,
  id: string,
  updates: Partial<Invoice>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), keys.invoiceSk(id), updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.invoiceSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteInvoice = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.invoiceSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.invoiceSk(id),
      },
    })
  );
};

export const dynamoBatchDeleteInvoices = async (userId: string, ids: string[]): Promise<number> => {
  if (!ids.length) return 0;

  if (useInMemory()) {
    for (const id of ids) {
      inMemoryStore.delete(keys.userPk(userId), keys.invoiceSk(id));
    }
    return ids.length;
  }

  const BATCH_SIZE = 25;
  let deletedCount = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE);
    const deleteRequests = chunk.map((id) => ({
      DeleteRequest: {
        Key: {
          PK: keys.userPk(userId),
          SK: keys.invoiceSk(id),
        },
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: deleteRequests,
        },
      })
    );
    deletedCount += chunk.length;
  }

  return deletedCount;
};

// ============================================================================
// 6. MASTER DEFAULTS & MASTER ITEMS
// ============================================================================
export const dynamoPutMasterDefaults = async (userId: string, defaults: MasterDefaults): Promise<void> => {
  const item: SingleTableItem = {
    PK: keys.userPk(userId),
    SK: keys.defaultsSk(),
    brandCode: defaults.brandCode || 'TR',
    codePrefix: defaults.codePrefix || 'TRIS',
    defaultMargin: Number(defaults.defaultMargin ?? 95),
    defaultExpenses: Number(defaults.defaultExpenses ?? 260),
    defaultDiscount: Number(defaults.defaultDiscount ?? 10),
    lowStockAlert: Number(defaults.lowStockAlert ?? 0),
    updated_at: new Date().toISOString(),
    entityType: 'MASTER_DEFAULTS',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoPutMasterItem = async (
  userId: string,
  category: 'pattern' | 'color' | 'product_type',
  item: MasterItem
): Promise<void> => {
  const sk = category === 'pattern' ? keys.patternSk(item.id) : category === 'color' ? keys.colorSk(item.id) : keys.typeSk(item.id);
  const prefix = category === 'pattern' ? 'PATTERN' : category === 'color' ? 'COLOR' : 'TYPE';

  const ddbItem: SingleTableItem = {
    ...item,
    PK: keys.userPk(userId),
    SK: sk,
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.nameGsi1Sk(prefix, item.name),
    entityType: `MASTER_${prefix}`,
  };

  if (useInMemory()) {
    inMemoryStore.put(ddbItem);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: ddbItem,
    })
  );
};

export const dynamoUpdateMasterItem = async (
  userId: string,
  category: 'pattern' | 'color' | 'product_type',
  id: string,
  name: string,
  code?: string,
  color_hex?: string
): Promise<void> => {
  const sk = category === 'pattern' ? keys.patternSk(id) : category === 'color' ? keys.colorSk(id) : keys.typeSk(id);
  const prefix = category === 'pattern' ? 'PATTERN' : category === 'color' ? 'COLOR' : 'TYPE';

  const updates: Record<string, any> = {
    name,
    code: code || '',
    GSI1SK: keys.nameGsi1Sk(prefix, name),
  };
  if (color_hex !== undefined) updates.color_hex = color_hex;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), sk, updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  Object.entries(updates).forEach(([k, v], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = k;
    expressionValues[attrVal] = v;
  });

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: sk,
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteMasterItem = async (
  userId: string,
  category: 'pattern' | 'color' | 'product_type',
  id: string
): Promise<void> => {
  const sk = category === 'pattern' ? keys.patternSk(id) : category === 'color' ? keys.colorSk(id) : keys.typeSk(id);

  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), sk);
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: sk,
      },
    })
  );
};

export const dynamoPutVendor = async (userId: string, vendor: MasterVendor): Promise<void> => {
  const ddbItem: SingleTableItem = {
    ...vendor,
    PK: keys.userPk(userId),
    SK: keys.vendorSk(vendor.id),
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.nameGsi1Sk('VENDOR', vendor.name),
    entityType: 'MASTER_VENDOR',
  };

  if (useInMemory()) {
    inMemoryStore.put(ddbItem);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: ddbItem,
    })
  );
};

export const dynamoUpdateVendor = async (
  userId: string,
  id: string,
  updates: Partial<MasterVendor>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    const cleanUpdates = { ...updates };
    if (updates.name) {
      (cleanUpdates as any).GSI1SK = keys.nameGsi1Sk('VENDOR', updates.name);
    }
    inMemoryStore.update(keys.userPk(userId), keys.vendorSk(id), cleanUpdates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  if (updates.name) {
    expressionParts.push('#gsi1sk = :gsi1sk');
    expressionNames['#gsi1sk'] = 'GSI1SK';
    expressionValues[':gsi1sk'] = keys.nameGsi1Sk('VENDOR', updates.name);
  }

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.vendorSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteVendor = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.vendorSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.vendorSk(id),
      },
    })
  );
};

// ============================================================================
// 7. SHARED MEDIA MANAGEMENT OPERATIONS
// ============================================================================

export const dynamoPutMedia = async (userId: string, media: MediaItem): Promise<void> => {
  const item: SingleTableItem = {
    ...media,
    PK: keys.userPk(userId),
    SK: keys.mediaSk(media.id),
    GSI1PK: keys.userPk(userId),
    GSI1SK: keys.codeGsi1Sk(media.code || media.id),
    GSI2PK: keys.mediaGsi2Pk(userId),
    GSI2SK: media.created_at || new Date().toISOString(),
    entityType: 'MEDIA',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoGetMedia = async (userId: string, id: string): Promise<MediaItem | null> => {
  if (useInMemory()) {
    const item = inMemoryStore.get(keys.userPk(userId), keys.mediaSk(id));
    if (!item) return null;
    const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
    return rest as MediaItem;
  }

  const res = await ddbDocClient.send(
    new GetCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.mediaSk(id),
      },
    })
  );

  if (!res.Item) return null;
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = res.Item;
  return rest as MediaItem;
};

export const dynamoListMedia = async (
  userId: string,
  filter?: { code?: string; productId?: string; category?: string }
): Promise<MediaItem[]> => {
  let items: any[] = [];

  if (useInMemory()) {
    items = inMemoryStore.queryPk(keys.userPk(userId)).filter((i) => String(i.SK).startsWith('MEDIA#'));
  } else {
    const res = await ddbDocClient.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': keys.userPk(userId),
          ':skPrefix': 'MEDIA#',
        },
      })
    );
    items = res.Items || [];
  }

  let mediaItems: MediaItem[] = items.map((i) => {
    const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = i;
    return rest as MediaItem;
  });

  if (filter?.code) {
    const targetCode = filter.code.trim().toUpperCase();
    mediaItems = mediaItems.filter((m) => m.code?.toUpperCase() === targetCode);
  }
  if (filter?.productId) {
    mediaItems = mediaItems.filter((m) => m.product_id === filter.productId);
  }
  if (filter?.category) {
    mediaItems = mediaItems.filter((m) => m.category === filter.category);
  }

  return mediaItems.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
};

export const dynamoUpdateMedia = async (
  userId: string,
  id: string,
  updates: Partial<MediaItem>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), keys.mediaSk(id), updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  expressionParts.push('#updated_at = :updated_at');
  expressionNames['#updated_at'] = 'updated_at';
  expressionValues[':updated_at'] = new Date().toISOString();

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.mediaSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const isMediaReferenced = async (
  userId: string,
  mediaId: string
): Promise<{ referenced: boolean; details?: string }> => {
  const media = await dynamoGetMedia(userId, mediaId);
  if (!media) return { referenced: false };

  // Check if assigned to a product or banner
  if (media.product_id) {
    return { referenced: true, details: `Assigned to Product ID ${media.product_id}` };
  }
  if (media.banner_id) {
    return { referenced: true, details: `Assigned to Banner ID ${media.banner_id}` };
  }

  // Scan products in store to check if media.url is present in product.images or product.image_url
  const tenantData = await fetchAllTenantData(userId);
  const matchingProduct = tenantData.products.find(
    (p) => p.image_url === media.url || (p.images && p.images.includes(media.url))
  );
  if (matchingProduct) {
    return { referenced: true, details: `Referenced by Product ${matchingProduct.code} (${matchingProduct.product_type})` };
  }

  const matchingBanner = (tenantData.banners || []).find((b) => b.image_url === media.url);
  if (matchingBanner) {
    return { referenced: true, details: `Referenced by Banner "${matchingBanner.title}"` };
  }

  return { referenced: false };
};

export const dynamoDeleteMedia = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.mediaSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.mediaSk(id),
      },
    })
  );
};

// ============================================================================
// 8. BANNERS & WEBSITE CONTENT OPERATIONS
// ============================================================================

export const dynamoPutBanner = async (userId: string, banner: BannerItem): Promise<void> => {
  const item: SingleTableItem = {
    ...banner,
    PK: keys.userPk(userId),
    SK: keys.bannerSk(banner.id),
    GSI2PK: keys.bannerGsi2Pk(userId),
    GSI2SK: `${banner.display_order ?? 0}#${banner.created_at || new Date().toISOString()}`,
    entityType: 'BANNER',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoListBanners = async (userId: string, activeOnly: boolean = false): Promise<BannerItem[]> => {
  let items: any[] = [];

  if (useInMemory()) {
    items = inMemoryStore.queryPk(keys.userPk(userId)).filter((i) => String(i.SK).startsWith('BANNER#'));
  } else {
    const res = await ddbDocClient.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': keys.userPk(userId),
          ':skPrefix': 'BANNER#',
        },
      })
    );
    items = res.Items || [];
  }

  let banners: BannerItem[] = items.map((i) => {
    const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = i;
    return rest as BannerItem;
  });

  if (activeOnly) {
    banners = banners.filter((b) => b.is_active === true);
  }

  return banners.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
};

export const dynamoUpdateBanner = async (
  userId: string,
  id: string,
  updates: Partial<BannerItem>
): Promise<void> => {
  const updateEntries = Object.entries(updates).filter(([k]) => k !== 'id' && k !== 'PK' && k !== 'SK');
  if (!updateEntries.length) return;

  if (useInMemory()) {
    inMemoryStore.update(keys.userPk(userId), keys.bannerSk(id), updates);
    return;
  }

  const expressionParts: string[] = [];
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, any> = {};

  updateEntries.forEach(([key, val], idx) => {
    const attrName = `#attr_${idx}`;
    const attrVal = `:val_${idx}`;
    expressionParts.push(`${attrName} = ${attrVal}`);
    expressionNames[attrName] = key;
    expressionValues[attrVal] = val;
  });

  await ddbDocClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.bannerSk(id),
      },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
    })
  );
};

export const dynamoDeleteBanner = async (userId: string, id: string): Promise<void> => {
  if (useInMemory()) {
    inMemoryStore.delete(keys.userPk(userId), keys.bannerSk(id));
    return;
  }

  await ddbDocClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.bannerSk(id),
      },
    })
  );
};

export const dynamoPutContent = async (userId: string, content: WebsiteContentItem): Promise<void> => {
  const item: SingleTableItem = {
    ...content,
    PK: keys.userPk(userId),
    SK: keys.contentSk(content.slug),
    GSI2PK: keys.contentGsi2Pk(userId),
    GSI2SK: content.updated_at || new Date().toISOString(),
    entityType: 'CONTENT',
  };

  if (useInMemory()) {
    inMemoryStore.put(item);
    return;
  }

  await ddbDocClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: item,
    })
  );
};

export const dynamoGetContent = async (userId: string, slug: string): Promise<WebsiteContentItem | null> => {
  if (useInMemory()) {
    const item = inMemoryStore.get(keys.userPk(userId), keys.contentSk(slug));
    if (!item) return null;
    const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = item;
    return rest as WebsiteContentItem;
  }

  const res = await ddbDocClient.send(
    new GetCommand({
      TableName: TABLE,
      Key: {
        PK: keys.userPk(userId),
        SK: keys.contentSk(slug),
      },
    })
  );

  if (!res.Item) return null;
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = res.Item;
  return rest as WebsiteContentItem;
};

export const dynamoListContent = async (userId: string): Promise<WebsiteContentItem[]> => {
  let items: any[] = [];

  if (useInMemory()) {
    items = inMemoryStore.queryPk(keys.userPk(userId)).filter((i) => String(i.SK).startsWith('CONTENT#'));
  } else {
    const res = await ddbDocClient.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': keys.userPk(userId),
          ':skPrefix': 'CONTENT#',
        },
      })
    );
    items = res.Items || [];
  }

  return items.map((i) => {
    const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...rest } = i;
    return rest as WebsiteContentItem;
  });
};

// ============================================================================
// 9. PUBLIC SANITIZED PRODUCT QUERIES (FOR TRIVENA WEBSITE)
// ============================================================================

export const fetchAllPublicProducts = async (
  userId: string,
  filters?: { category?: string; inStockOnly?: boolean; search?: string }
): Promise<PublicProduct[]> => {
  const tenantData = await fetchAllTenantData(userId);
  const mediaList = await dynamoListMedia(userId);

  // Group images by saree code or product_id
  const mediaByCode = new Map<string, string[]>();
  const mediaByProdId = new Map<string, string[]>();

  for (const m of mediaList) {
    if (m.code) {
      const codeKey = m.code.toUpperCase();
      if (!mediaByCode.has(codeKey)) mediaByCode.set(codeKey, []);
      mediaByCode.get(codeKey)!.push(m.url);
    }
    if (m.product_id) {
      if (!mediaByProdId.has(m.product_id)) mediaByProdId.set(m.product_id, []);
      mediaByProdId.get(m.product_id)!.push(m.url);
    }
  }

  let products = tenantData.products;

  // Filter: In stock only
  if (filters?.inStockOnly) {
    products = products.filter((p) => p.is_sold !== true);
  }

  // Filter: Category / Type
  if (filters?.category && filters.category !== 'all') {
    const cat = filters.category.toLowerCase();
    products = products.filter(
      (p) =>
        (p.product_type && p.product_type.toLowerCase().includes(cat)) ||
        (p.pattern && p.pattern.toLowerCase().includes(cat))
    );
  }

  // Filter: Search query
  if (filters?.search) {
    const query = filters.search.toLowerCase();
    products = products.filter(
      (p) =>
        p.code.toLowerCase().includes(query) ||
        p.product_type.toLowerCase().includes(query) ||
        p.pattern.toLowerCase().includes(query) ||
        p.color.toLowerCase().includes(query)
    );
  }

  const defaultDefaults = tenantData.masterDefaults || {
    brandCode: 'TR',
    codePrefix: 'TRIS',
    defaultMargin: 95,
    defaultExpenses: 260,
    defaultDiscount: 10,
    lowStockAlert: 0,
  };

  // Map to public sanitized format (Zero wholesale purchase cost, zero mill info exposed)
  const publicProducts: PublicProduct[] = products.map((p) => {
    // Collect images from direct product.images or media table
    const associatedMedia = [
      ...(mediaByProdId.get(p.id) || []),
      ...(mediaByCode.get(p.code.toUpperCase()) || []),
      ...(p.images || []),
      ...(p.image_url ? [p.image_url] : []),
    ];
    // Deduplicate images
    const uniqueImages = Array.from(new Set(associatedMedia.filter(Boolean)));
    const primaryImg = uniqueImages[0] || 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&q=80&w=1000';

    // Calculate public retail price if not explicitly set
    let retailPrice = p.selling_price || p.tag_price;
    if (!retailPrice) {
      const landingCost = (p.purchase_price || 0) + (p.expense_snapshot || defaultDefaults.defaultExpenses || 260);
      retailPrice = Math.round(landingCost * (1 + (defaultDefaults.defaultMargin || 95) / 100));
    }

    return {
      id: p.id,
      code: p.code,
      sku: p.sku || `${defaultDefaults.codePrefix || 'TRIS'}-${p.code}`,
      name: `${p.product_type} Saree - ${p.pattern}`,
      product_type: p.product_type,
      pattern: p.pattern,
      color: p.color,
      price: retailPrice,
      tag_price: p.tag_price || Math.round(retailPrice * 1.15),
      in_stock: p.is_sold !== true,
      images: uniqueImages.length > 0 ? uniqueImages : [primaryImg],
      primary_image_url: primaryImg,
      description: p.description || `Handcrafted ${p.product_type} featuring exquisite ${p.pattern} in shade of ${p.color}.`,
      is_featured: p.is_featured ?? false,
      created_at: p.created_at || new Date().toISOString(),
    };
  });

  return publicProducts;
};

export const fetchPublicProductById = async (
  userId: string,
  idOrCode: string
): Promise<PublicProduct | null> => {
  const all = await fetchAllPublicProducts(userId);
  const target = idOrCode.trim().toUpperCase();
  const found = all.find((p) => p.id === idOrCode || p.code.toUpperCase() === target);
  return found || null;
};

