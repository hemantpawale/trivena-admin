/**
 * Product & Saree Inventory Routes (/api/v1/products/*)
 * 
 * Supports public sanitized browsing for Trivena Website
 * and protected inventory management for Trivena Admin.
 */

import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../../middleware/authMiddleware';
import {
  fetchAllPublicProducts,
  fetchPublicProductById,
  dynamoPutProduct,
  dynamoUpdateProduct,
  dynamoDeleteProduct,
  dynamoBatchPutProducts,
} from '../../services/dynamoService';
import { Product } from '../../types';

const router = Router();

// ============================================================================
// PUBLIC WEBSITE ROUTES
// ============================================================================

/**
 * GET /api/v1/products
 * Public catalogue browsing endpoint for Trivena Website.
 * Returns only sanitized public data (Zero wholesale costs or vendor secrets).
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const { category, in_stock, search } = req.query as Record<string, string>;

    const products = await fetchAllPublicProducts(userId, {
      category,
      inStockOnly: in_stock === 'true',
      search,
    });

    res.status(200).json({
      success: true,
      count: products.length,
      data: products,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/products/:id
 * Public single saree details query.
 */
router.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const product = await fetchPublicProductById(userId, req.params.id);

    if (!product) {
      res.status(404).json({
        error: `Product not found: ${req.params.id}`,
        code: 'NOT_FOUND',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: product,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// PROTECTED ADMIN ROUTES
// ============================================================================

/**
 * POST /api/v1/products
 * Creates a new saree product (Admin & Staff authorized).
 */
router.post(
  '/',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const product: Product = (typeof req.body.product === 'object' && req.body.product !== null)
        ? req.body.product
        : req.body;

      if (!product || !product.code) {
        res.status(400).json({
          error: 'Missing product or saree code in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      if (!product.id) {
        product.id = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      }
      if (!product.created_at) {
        product.created_at = new Date().toISOString();
      }

      await dynamoPutProduct(userId, product);

      res.status(201).json({
        success: true,
        data: product,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/products/:id
 * Updates saree attributes (Admin & Staff authorized).
 */
router.put(
  '/:id',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;
      const updates = req.body.updates || req.body;

      if (!updates || Object.keys(updates).length === 0) {
        res.status(400).json({
          error: 'Missing update attributes in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      await dynamoUpdateProduct(userId, id, updates);

      res.status(200).json({
        success: true,
        message: `Product ${id} updated successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/products/:id
 * Deletes a saree from inventory (Strictly Admin only).
 */
router.delete(
  '/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;

      await dynamoDeleteProduct(userId, id);

      res.status(200).json({
        success: true,
        message: `Product ${id} deleted successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/products/batch
 * Batch inserts sarees in chunks of 25 (Admin & Staff authorized).
 */
router.post(
  '/batch',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const products: Product[] = req.body.products || req.body;

      if (!Array.isArray(products) || products.length === 0) {
        res.status(400).json({
          error: 'Payload must contain a non-empty products array',
          code: 'BAD_REQUEST',
        });
        return;
      }

      products.forEach((p, index) => {
        if (!p.id) {
          p.id = `prod-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 6)}`;
        }
        if (!p.created_at) {
          p.created_at = new Date().toISOString();
        }
      });

      const count = await dynamoBatchPutProducts(userId, products);

      res.status(200).json({
        success: true,
        count,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
