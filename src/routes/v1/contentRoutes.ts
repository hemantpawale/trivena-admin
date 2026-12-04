/**
 * Website Content & CMS Routes (/api/v1/content/*)
 * 
 * Manages static pages, craft stories, and boutique content
 * shared between Website and Admin.
 */

import { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../../middleware/authMiddleware';
import {
  dynamoPutContent,
  dynamoGetContent,
  dynamoListContent,
} from '../../services/dynamoService';
import { WebsiteContentItem } from '../../types';

const router = Router();

/**
 * GET /api/v1/content
 * Public: Lists all published website content pages.
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const items = await dynamoListContent(userId);

    res.status(200).json({
      success: true,
      count: items.length,
      data: items,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/content/:slug
 * Public: Retrieves content for a specific slug (e.g. 'about-us', 'craftsmanship', 'faq').
 */
router.get('/:slug', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const slug = req.params.slug.toLowerCase();
    const item = await dynamoGetContent(userId, slug);

    if (!item) {
      res.status(404).json({
        error: `Content page not found: ${slug}`,
        code: 'NOT_FOUND',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: item,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/content/:slug
 * Admin/Staff: Creates or updates a website content page.
 */
router.put(
  '/:slug',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const slug = req.params.slug.toLowerCase();
      const { title, content, meta_description, sections } = req.body || {};

      if (!title || !content) {
        res.status(400).json({
          error: 'Missing title or content in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      const contentItem: WebsiteContentItem = {
        id: `content-${slug}`,
        slug,
        title,
        content,
        meta_description,
        sections,
        updated_at: new Date().toISOString(),
      };

      await dynamoPutContent(userId, contentItem);

      res.status(200).json({
        success: true,
        data: contentItem,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
