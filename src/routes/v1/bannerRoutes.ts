/**
 * Marketing Banners Routes (/api/v1/banners/*)
 * 
 * Serves active promotional hero banners to Trivena Website
 * and allows Trivena Admin to manage promotional campaigns.
 */

import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../../middleware/authMiddleware';
import {
  dynamoPutBanner,
  dynamoListBanners,
  dynamoUpdateBanner,
  dynamoDeleteBanner,
} from '../../services/dynamoService';
import { BannerItem } from '../../types';

const router = Router();

/**
 * GET /api/v1/banners
 * Public promotional banners for Trivena Website homepage carousel.
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const all = req.query.all === 'true';

    // Website consumers receive only active banners; Admin can pass ?all=true
    const banners = await dynamoListBanners(userId, !all);

    res.status(200).json({
      success: true,
      count: banners.length,
      data: banners,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/banners
 * Creates a promotional banner (Admin/Staff only).
 */
router.post(
  '/',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const bannerData = (typeof req.body.banner === 'object' && req.body.banner !== null)
        ? req.body.banner
        : req.body;

      if (!bannerData || !bannerData.title || !bannerData.image_url) {
        res.status(400).json({
          error: 'Missing banner title or image_url in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      const banner: BannerItem = {
        id: bannerData.id || `banner-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        title: bannerData.title,
        subtitle: bannerData.subtitle,
        image_url: bannerData.image_url,
        mobile_image_url: bannerData.mobile_image_url,
        link_url: bannerData.link_url || '/sarees',
        badge: bannerData.badge || 'Festive Edit',
        is_active: bannerData.is_active ?? true,
        display_order: Number(bannerData.display_order ?? 0),
        created_at: new Date().toISOString(),
      };

      await dynamoPutBanner(userId, banner);

      res.status(201).json({
        success: true,
        data: banner,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/banners/:id
 * Updates an existing banner (Admin/Staff only).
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

      await dynamoUpdateBanner(userId, id, updates);

      res.status(200).json({
        success: true,
        message: `Banner ${id} updated successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/banners/:id
 * Deletes a promotional banner (Admin only).
 */
router.delete(
  '/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;

      await dynamoDeleteBanner(userId, id);

      res.status(200).json({
        success: true,
        message: `Banner ${id} deleted successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
