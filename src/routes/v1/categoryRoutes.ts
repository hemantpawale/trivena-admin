/**
 * Categories & Master Attributes Routes (/api/v1/categories/*)
 * 
 * Provides public category filters for Trivena Website
 * and master catalog maintenance for Trivena Admin.
 */

import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../../middleware/authMiddleware';
import {
  fetchAllTenantData,
  dynamoPutMasterItem,
  dynamoUpdateMasterItem,
  dynamoDeleteMasterItem,
} from '../../services/dynamoService';
import { MasterItem } from '../../types';

const router = Router();

/**
 * GET /api/v1/categories
 * Public category and filter lookup for Trivena Website navigation.
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const data = await fetchAllTenantData(userId);

    res.status(200).json({
      success: true,
      data: {
        productTypes: data.productTypes,
        fabrics: data.patterns,
        colors: data.colors,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/categories
 * Adds a new saree category, weave pattern, or color swatch (Admin/Staff only).
 */
router.post(
  '/',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const { category, item } = req.body || {};

      if (!category || !item || !item.name) {
        res.status(400).json({
          error: 'Missing category (pattern|color|product_type) or item.name in payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      const masterItem: MasterItem = {
        id: item.id || `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: item.name,
        code: item.code || '',
        color_hex: item.color_hex || undefined,
        created_at: new Date().toISOString(),
      };

      await dynamoPutMasterItem(userId, category, masterItem);

      res.status(201).json({
        success: true,
        data: masterItem,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/categories/:id
 * Updates an existing category (Admin/Staff only).
 */
router.put(
  '/:id',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;
      const { category, name, code, color_hex } = req.body || {};

      if (!category || !name) {
        res.status(400).json({
          error: 'Missing category or name in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      await dynamoUpdateMasterItem(userId, category, id, name, code, color_hex);

      res.status(200).json({
        success: true,
        message: `Category ${id} updated successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/categories/:id
 * Deletes a category (Admin only).
 */
router.delete(
  '/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;
      const category = (req.query.category as any) || req.body.category || 'product_type';

      await dynamoDeleteMasterItem(userId, category, id);

      res.status(200).json({
        success: true,
        message: `Category ${id} deleted successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
