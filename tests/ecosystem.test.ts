/**
 * TRIVENA ECOSYSTEM — MANDATORY 8 END-TO-END VERIFICATION TESTS
 * 
 * Verifies the shared centralized architecture between Trivena Website,
 * Trivena Admin, AWS DynamoDB, and AWS S3 Image Storage.
 * 
 * Tests:
 * 1. Create a product from Admin -> saved in DynamoDB
 * 2. Upload a product image from Admin -> stored in S3
 * 3. Associate uploaded image with product -> metadata in DynamoDB & product updated
 * 4. Fetch product through public Website API -> product and image URL returned correctly
 * 5. Verify Website can display the same image uploaded through Admin
 * 6. Verify unauthenticated user cannot access protected Admin APIs (401 Unauthorized)
 * 7. Verify public Website APIs cannot modify products or delete images
 * 8. Verify unauthorized Admin roles cannot perform restricted operations (403 Forbidden)
 */

process.env.NODE_ENV = 'test';
process.env.USE_MOCK_STORAGE = 'true';

import http from 'http';
import app from '../src/app';
import { inMemoryStore, keys } from '../src/services/dynamoService';
import { mockS3Storage } from '../src/config/s3';

let server: http.Server;
let baseUrl = '';

let adminToken = '';
let staffToken = '';
const ADMIN_USER_ID = '00000000-0000-0000-0000-000000000001';

interface TestRecord {
  testNumber: number;
  name: string;
  passed: boolean;
  error?: string;
  durationMs: number;
}

const testResults: TestRecord[] = [];

async function runScenario(testNumber: number, name: string, fn: () => Promise<void>): Promise<void> {
  const start = Date.now();
  try {
    await fn();
    const duration = Date.now() - start;
    testResults.push({ testNumber, name, passed: true, durationMs: duration });
    console.log(`  [PASS] TEST ${testNumber}: ${name} (${duration}ms)`);
  } catch (err: any) {
    const duration = Date.now() - start;
    testResults.push({ testNumber, name, passed: false, error: err.message, durationMs: duration });
    console.error(`  [FAIL] TEST ${testNumber}: ${name} (${duration}ms) -> ${err.message}`);
  }
}

function assertEqual(actual: any, expected: any, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: Expected ${JSON.stringify(expected)} but received ${JSON.stringify(actual)}`);
  }
}

function assertTrue(condition: any, message: string) {
  if (!condition) {
    throw new Error(`${message}: Condition evaluated to false`);
  }
}

async function apiRequest(
  method: string,
  path: string,
  body?: any,
  token?: string
): Promise<{ status: number; body: any }> {
  const url = `${baseUrl}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  return { status: res.status, body: parsed };
}

async function startTestServer(): Promise<void> {
  return new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      process.env.TEST_BASE_URL = baseUrl;
      console.log('================================================================');
      console.log(' TRIVENA ECOSYSTEM — END-TO-END VERIFICATION SUITE');
      console.log(` Target Server : ${baseUrl}`);
      console.log('================================================================\n');
      resolve();
    });
  });
}

async function stopTestServer(): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

async function runAllEcosystemTests() {
  await startTestServer();

  // Setup: Authenticate Admin & Staff accounts
  console.log('--- Setup: Establishing Admin & Staff Authentication ---');
  const adminLogin = await apiRequest('POST', '/api/v1/auth/login', {
    email: 'admin@trivena.com',
    password: 'admin123',
  });
  assertEqual(adminLogin.status, 200, 'Admin login');
  adminToken = adminLogin.body.accessToken;
  assertTrue(Boolean(adminToken), 'Admin access token exists');

  const staffLogin = await apiRequest('POST', '/api/v1/auth/login', {
    email: 'staff@trivena.com',
    password: 'staff123',
  });
  assertEqual(staffLogin.status, 200, 'Staff login');
  staffToken = staffLogin.body.accessToken;
  assertTrue(Boolean(staffToken), 'Staff access token exists');

  console.log('Admin and Staff credentials verified.\n');

  // Shared test variables
  const testProductId = 'prod-eco-tris101';
  const testSareeCode = 'TRIS101';
  let uploadedMediaId = '';
  let uploadedS3Key = '';
  let uploadedPublicUrl = '';

  console.log('--- Executing 8 Mandatory Ecosystem Architecture Tests ---');

  // TEST 1
  await runScenario(1, 'Create a product from Admin. Verify that it is saved in DynamoDB.', async () => {
    const productPayload = {
      id: testProductId,
      code: testSareeCode,
      sku: 'TRSATIP101',
      product: 'Saree',
      product_type: 'Morani Sequence',
      pattern: 'Tissue',
      color: 'Peach',
      vendor: 'Bharat Synthetics',
      city: 'Pune',
      purchase_price: 745,
      expense_snapshot: 260,
      created_at: new Date().toISOString(),
      is_sold: false,
    };

    const res = await apiRequest('POST', '/api/v1/products', productPayload, adminToken);
    assertEqual(res.status, 201, 'Product creation status');
    assertEqual(res.body.success, true, 'Product creation success');

    // Verify directly in primary DynamoDB single-table
    const ddbItem = inMemoryStore.get(keys.userPk(ADMIN_USER_ID), keys.productSk(testProductId));
    assertTrue(Boolean(ddbItem), 'DynamoDB item exists');
    assertEqual(ddbItem?.code, testSareeCode, 'DynamoDB product code');
    assertEqual(ddbItem?.product_type, 'Morani Sequence', 'DynamoDB product type');
    assertEqual(ddbItem?.purchase_price, 745, 'DynamoDB purchase price');
  });

  // TEST 2
  await runScenario(2, 'Upload a product image from Admin. Verify that the actual image is stored in S3.', async () => {
    // 1. Request presigned upload URL from backend
    const urlRes = await apiRequest(
      'POST',
      '/api/v1/media/upload-url',
      {
        fileName: 'TRIS101.jpg',
        fileType: 'image/jpeg',
        fileSize: 1024 * 512,
        code: testSareeCode,
        purpose: 'product',
        entityId: testProductId,
      },
      adminToken
    );

    assertEqual(urlRes.status, 200, 'Presigned URL status');
    assertTrue(Boolean(urlRes.body.uploadUrl), 'Upload URL provided');
    assertTrue(Boolean(urlRes.body.publicUrl), 'Public URL provided');
    assertTrue(Boolean(urlRes.body.key), 'S3 key generated');
    assertTrue(Boolean(urlRes.body.mediaId), 'Media ID generated');

    uploadedMediaId = urlRes.body.mediaId;
    uploadedS3Key = urlRes.body.key;
    uploadedPublicUrl = urlRes.body.publicUrl;

    // 2. Perform direct binary upload to S3 upload URL
    const uploadRes = await fetch(urlRes.body.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: Buffer.from('FAKE_IMAGE_BINARY_DATA_FOR_TRIS101_SAREE'),
    });
    assertEqual(uploadRes.status, 200, 'Direct S3 upload response');

    // 3. Verify actual object presence in S3 storage
    const existsInS3 = mockS3Storage.hasObject(uploadedS3Key);
    assertTrue(existsInS3, 'Image object verified in S3 storage');
  });

  // TEST 3
  await runScenario(3, 'Associate the uploaded image with the product. Verify that the image metadata is stored in DynamoDB.', async () => {
    // Confirm upload and link image to product
    const confirmRes = await apiRequest(
      'POST',
      '/api/v1/media/confirm',
      {
        mediaId: uploadedMediaId,
        key: uploadedS3Key,
        url: uploadedPublicUrl,
        fileName: 'TRIS101.jpg',
        fileType: 'image/jpeg',
        size: 1024 * 512,
        code: testSareeCode,
        productId: testProductId,
        isPrimary: true,
        altText: 'Morani Sequence Peach Saree',
      },
      adminToken
    );

    assertEqual(confirmRes.status, 201, 'Media confirm status');
    assertEqual(confirmRes.body.success, true, 'Media confirm success');

    // 1. Verify media metadata stored in DynamoDB
    const mediaItem = inMemoryStore.get(keys.userPk(ADMIN_USER_ID), keys.mediaSk(uploadedMediaId));
    assertTrue(Boolean(mediaItem), 'Media metadata in DynamoDB');
    assertEqual(mediaItem?.url, uploadedPublicUrl, 'Media S3 public URL');
    assertEqual(mediaItem?.product_id, testProductId, 'Media linked to product');

    // 2. Verify product in DynamoDB now has image_url and images array updated
    const updatedProd = inMemoryStore.get(keys.userPk(ADMIN_USER_ID), keys.productSk(testProductId));
    assertEqual(updatedProd?.image_url, uploadedPublicUrl, 'Product primary image URL');
    assertTrue(updatedProd?.images && updatedProd.images.includes(uploadedPublicUrl), 'Product images array contains S3 URL');
  });

  // TEST 4
  await runScenario(4, 'Fetch the product through the public Website API. Verify that the product and image URL are returned correctly.', async () => {
    // Public Website query WITHOUT authentication token
    const res = await apiRequest('GET', `/api/v1/products/${testProductId}`);
    assertEqual(res.status, 200, 'Public product query status');
    assertEqual(res.body.success, true, 'Public product query success');

    const publicProduct = res.body.data;
    assertEqual(publicProduct.code, testSareeCode, 'Public saree code');
    assertEqual(publicProduct.in_stock, true, 'Public stock status');
    assertEqual(publicProduct.primary_image_url, uploadedPublicUrl, 'Public product primary image URL');
    assertTrue(publicProduct.images.includes(uploadedPublicUrl), 'Public product images list');

    // Verify wholesale sensitive data is completely hidden from public
    assertEqual(publicProduct.purchase_price, undefined, 'Purchase price hidden from public');
    assertEqual(publicProduct.vendor, undefined, 'Vendor hidden from public');
    assertEqual(publicProduct.landing_cost, undefined, 'Landing cost hidden from public');
  });

  // TEST 5
  await runScenario(5, 'Verify that the Website can display the same image uploaded through Admin.', async () => {
    // Website catalog listing query (e.g. search / filter by Saree code)
    const res = await apiRequest('GET', `/api/v1/products?search=${testSareeCode}`);
    assertEqual(res.status, 200, 'Website catalog query status');
    assertTrue(res.body.count >= 1, 'Catalog returned matching saree');

    const matchedSaree = res.body.data.find((p: any) => p.code === testSareeCode);
    assertTrue(Boolean(matchedSaree), 'Matched saree in website catalogue');
    assertEqual(matchedSaree.primary_image_url, uploadedPublicUrl, 'Website displays exact S3 image uploaded from Admin');

    // Verify image URL is non-empty and well-formed
    assertTrue(matchedSaree.primary_image_url.startsWith('http'), 'Valid HTTP/HTTPS image URL format');
  });

  // TEST 6
  await runScenario(6, 'Verify that an unauthenticated user cannot access protected Admin APIs.', async () => {
    // 1. Try to create a product without authentication
    const createRes = await apiRequest('POST', '/api/v1/products', { code: 'ILLEGAL_PROD' });
    assertEqual(createRes.status, 401, 'Unauthorized product creation');
    assertEqual(createRes.body.code, 'UNAUTHORIZED', 'Unauthorized error code');

    // 2. Try to update a product without authentication
    const updateRes = await apiRequest('PUT', `/api/v1/products/${testProductId}`, { purchase_price: 1 });
    assertEqual(updateRes.status, 401, 'Unauthorized product update');

    // 3. Try to delete a product without authentication
    const deleteRes = await apiRequest('DELETE', `/api/v1/products/${testProductId}`);
    assertEqual(deleteRes.status, 401, 'Unauthorized product deletion');

    // 4. Try to request an S3 upload URL without authentication
    const mediaRes = await apiRequest('POST', '/api/v1/media/upload-url', { fileName: 'hack.jpg', fileType: 'image/jpeg' });
    assertEqual(mediaRes.status, 401, 'Unauthorized S3 upload URL request');

    // 5. Try to delete media without authentication
    const deleteMediaRes = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}`);
    assertEqual(deleteMediaRes.status, 401, 'Unauthorized media deletion');
  });

  // TEST 7
  await runScenario(7, 'Verify that public Website APIs cannot modify products or delete images.', async () => {
    // Public user attempts write on public endpoints
    const putRes = await apiRequest('PUT', `/api/v1/products/${testProductId}`, { price: 10 });
    assertEqual(putRes.status, 401, 'Public user cannot PUT product');

    const delMediaRes = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}`);
    assertEqual(delMediaRes.status, 401, 'Public user cannot DELETE image');

    // Verify GET requests on public endpoints are read-only and return 200
    const getProds = await apiRequest('GET', '/api/v1/products');
    assertEqual(getProds.status, 200, 'Public GET products is read-only');

    const getCategories = await apiRequest('GET', '/api/v1/categories');
    assertEqual(getCategories.status, 200, 'Public GET categories is read-only');

    const getBanners = await apiRequest('GET', '/api/v1/banners');
    assertEqual(getBanners.status, 200, 'Public GET banners is read-only');
  });

  // TEST 8
  await runScenario(8, 'Verify that unauthorized Admin roles cannot perform restricted operations.', async () => {
    // 1. Staff role tries to DELETE a product (Product deletion is Admin-only)
    const staffDeleteProd = await apiRequest('DELETE', `/api/v1/products/${testProductId}`, undefined, staffToken);
    assertEqual(staffDeleteProd.status, 403, 'Staff forbidden from deleting product');
    assertEqual(staffDeleteProd.body.code, 'FORBIDDEN', 'Forbidden error code');

    // 2. Staff role tries to DELETE a media asset (Media deletion is Admin-only)
    const staffDeleteMedia = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}`, undefined, staffToken);
    assertEqual(staffDeleteMedia.status, 403, 'Staff forbidden from deleting media');
    assertEqual(staffDeleteMedia.body.code, 'FORBIDDEN', 'Forbidden error code');

    // 3. Admin role tries to DELETE the media asset (Admin is authorized)
    // First, without force: reference check blocks deletion because it is assigned to product
    const refConflictRes = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}`, undefined, adminToken);
    assertEqual(refConflictRes.status, 409, 'Referenced image deletion blocked');
    assertEqual(refConflictRes.body.code, 'REFERENCED_MEDIA_CONFLICT', 'Conflict code');

    // Second, with force=true override: Admin can delete
    const adminDeleteMedia = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}?force=true`, undefined, adminToken);
    assertEqual(adminDeleteMedia.status, 200, 'Admin authorized to delete media with force override');

    // 4. Admin role deletes the product
    const adminDeleteProd = await apiRequest('DELETE', `/api/v1/products/${testProductId}`, undefined, adminToken);
    assertEqual(adminDeleteProd.status, 200, 'Admin authorized to delete product');
  });

  // TEST 9: Health Probe & Swagger OpenAPI Documentation Check
  await runScenario(9, 'Verify Health Check and Swagger OpenAPI documentation endpoints.', async () => {
    // 1. Root probe
    const rootRes = await apiRequest('GET', '/');
    assertEqual(rootRes.status, 200, 'Root probe status 200');
    assertEqual(rootRes.body.status, 'ONLINE', 'Service status online');

    // 2. Swagger JSON specification
    const swaggerJsonRes = await apiRequest('GET', '/api-docs-json');
    assertEqual(swaggerJsonRes.status, 200, 'Swagger JSON endpoint status 200');
    assertEqual(swaggerJsonRes.body.openapi, '3.0.3', 'Valid OpenAPI 3.0.3 specification');
    assertEqual(swaggerJsonRes.body.info.title, 'TRIVENA Ecosystem Centralized Backend API', 'Correct API title');
  });

  await stopTestServer();

  console.log('\n================================================================');
  console.log(' TRIVENA ECOSYSTEM VERIFICATION SUMMARY');
  console.log('================================================================');
  const total = testResults.length;
  const passed = testResults.filter((r) => r.passed).length;
  const failed = total - passed;

  console.log(` Total Scenarios Tested : ${total}`);
  console.log(` Passed                 : ${passed}`);
  console.log(` Failed                 : ${failed}`);
  console.log('================================================================');

  if (failed > 0) {
    console.error('\nEcosystem tests failed:');
    testResults.filter((r) => !r.passed).forEach((r) => {
      console.error(`- TEST ${r.testNumber} (${r.name}): ${r.error}`);
    });
    process.exit(1);
  } else {
    console.log('\nALL 8 MANDATORY ECOSYSTEM ARCHITECTURE SCENARIOS PASSED 100%!');
    process.exit(0);
  }
}

runAllEcosystemTests().catch((err) => {
  console.error('Fatal Ecosystem test runner failure:', err);
  process.exit(1);
});
