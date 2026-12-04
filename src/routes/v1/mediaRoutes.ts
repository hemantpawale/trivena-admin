/**
 * Shared Media & Image Management Routes (/api/v1/media/*)
 * 
 * Implements S3 presigned URL workflow, file validation, metadata persistence,
 * image assignment to products, and secure CloudFront/S3 asset delivery.
 */

import express, { Router, Response, NextFunction } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../../middleware/authMiddleware';
import {
  createPresignedUploadUrl,
  deleteS3MediaObject,
  s3Config,
  mockS3Storage,
} from '../../config/s3';
import {
  dynamoPutMedia,
  dynamoGetMedia,
  dynamoListMedia,
  dynamoUpdateMedia,
  dynamoDeleteMedia,
  isMediaReferenced,
  dynamoUpdateProduct,
  fetchAllTenantData,
} from '../../services/dynamoService';
import { MediaItem } from '../../types';

const router = Router();

// Allowed MIME types for boutique saree images
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 Megabytes

/**
 * POST /api/v1/media/upload-url
 * Step 1: Request a short-lived S3 Presigned Upload URL (Admin/Staff only)
 */
router.post(
  '/upload-url',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { fileName, fileType, fileSize, purpose, entityId, code } = req.body || {};

      if (!fileName || !fileType) {
        res.status(400).json({
          error: 'Missing fileName or fileType in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      // 1. Validate File Format
      if (!ALLOWED_MIME_TYPES.includes(fileType.toLowerCase())) {
        res.status(400).json({
          error: `Unsupported file format '${fileType}'. Allowed formats: ${ALLOWED_MIME_TYPES.join(', ')}`,
          code: 'INVALID_FILE_TYPE',
        });
        return;
      }

      // 2. Validate File Size
      if (fileSize && fileSize > MAX_FILE_SIZE_BYTES) {
        res.status(400).json({
          error: `File size exceeds the 10MB limit. Provided size: ${(fileSize / (1024 * 1024)).toFixed(2)}MB`,
          code: 'FILE_TOO_LARGE',
        });
        return;
      }

      // 3. Generate Unique S3 Object Key
      const date = new Date();
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
      const randomSuffix = Math.random().toString(36).substring(2, 8);
      const mediaId = `media-${Date.now()}-${randomSuffix}`;
      const objectKey = `images/${year}/${month}/${mediaId}-${sanitizedName}`;

      // 4. Generate Presigned S3 Upload URL
      const { uploadUrl, publicUrl, key } = await createPresignedUploadUrl(objectKey, fileType);

      res.status(200).json({
        success: true,
        mediaId,
        key,
        uploadUrl,
        publicUrl,
        expiresInSeconds: 900,
        purpose: purpose || 'product',
        entityId: entityId || null,
        code: code || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/media/confirm
 * Step 2: Confirm successful S3 upload and register metadata in DynamoDB (Admin/Staff only)
 */
router.post(
  '/confirm',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const {
        mediaId,
        key,
        url,
        fileName,
        fileType,
        size,
        code,
        productId,
        category,
        bannerId,
        isPrimary,
        altText,
        title,
      } = req.body || {};

      if (!mediaId || !key || !url) {
        res.status(400).json({
          error: 'Missing mediaId, key, or public url in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      const mediaItem: MediaItem = {
        id: mediaId,
        key,
        bucket: s3Config.bucket,
        url,
        original_name: fileName || 'image.jpg',
        content_type: fileType || 'image/jpeg',
        size: Number(size || 0),
        code: code ? code.toUpperCase() : undefined,
        product_id: productId || undefined,
        category: category || undefined,
        banner_id: bannerId || undefined,
        is_primary: Boolean(isPrimary),
        is_published: true,
        alt_text: altText || `${code || 'Saree'} Boutique Photo`,
        title: title || fileName || 'Saree Image',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // 1. Save metadata in DynamoDB
      await dynamoPutMedia(userId, mediaItem);

      // 2. If associated with a product (by ID or code), update product record
      if (productId || code) {
        const tenantData = await fetchAllTenantData(userId);
        const targetProduct = tenantData.products.find(
          (p) => p.id === productId || (code && p.code.toUpperCase() === code.toUpperCase())
        );

        if (targetProduct) {
          const currentImages = targetProduct.images || [];
          if (!currentImages.includes(url)) {
            const updatedImages = isPrimary ? [url, ...currentImages] : [...currentImages, url];
            await dynamoUpdateProduct(userId, targetProduct.id, {
              image_url: isPrimary ? url : targetProduct.image_url || url,
              images: updatedImages,
            });
          }
        }
      }

      res.status(201).json({
        success: true,
        data: mediaItem,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/media
 * Lists shared media items with optional code/product filters (Public / Admin).
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const { code, product_id, category } = req.query as Record<string, string>;

    const items = await dynamoListMedia(userId, {
      code,
      productId: product_id,
      category,
    });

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
 * GET /api/v1/media/mock-file
 * Serves locally stored mock S3 images with original Content-Type.
 */
router.get('/mock-file', (req, res) => {
  const key = req.query.key as string;
  if (!key) {
    res.status(400).json({ error: 'Missing key query parameter' });
    return;
  }
  const obj = mockS3Storage.getObject(key);
  if (!obj || !obj.buffer) {
    res.status(404).json({ error: 'Media file not found' });
    return;
  }
  res.setHeader('Content-Type', obj.contentType || 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000');
  res.status(200).send(obj.buffer);
});

/**
 * GET /api/v1/media/:id
 * Retrieves media metadata.
 */
router.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId || '00000000-0000-0000-0000-000000000001';
    const item = await dynamoGetMedia(userId, req.params.id);

    if (!item) {
      res.status(404).json({
        error: `Media not found: ${req.params.id}`,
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
 * PUT /api/v1/media/mock-upload
 * Direct S3 upload simulation endpoint for local/offline testing (No app auth needed, mimics S3 presigned PUT)
 */
router.put('/mock-upload', express.raw({ type: '*/*', limit: '15mb' }), (req, res) => {
  const key = req.query.key as string;
  if (key) {
    const contentType = req.headers['content-type'] || 'image/jpeg';
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    mockS3Storage.putObject(key, contentType, buf.length || 2048, buf.length ? buf : undefined);
  }
  res.status(200).send('OK');
});

/**
 * PUT /api/v1/media/:id
 * Updates media metadata (Admin/Staff only)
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
          error: 'Missing updates in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      await dynamoUpdateMedia(userId, id, updates);

      res.status(200).json({
        success: true,
        message: `Media ${id} updated successfully`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/media/:id
 * Deletes media from S3 and DynamoDB with reference protection (Admin only)
 */
router.delete(
  '/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const id = req.params.id;
      const force = req.query.force === 'true';

      const media = await dynamoGetMedia(userId, id);
      if (!media) {
        res.status(404).json({
          error: `Media not found: ${id}`,
          code: 'NOT_FOUND',
        });
        return;
      }

      // Check if image is still referenced by products or banners
      if (!force) {
        const refCheck = await isMediaReferenced(userId, id);
        if (refCheck.referenced) {
          res.status(409).json({
            error: `Cannot delete image: It is currently active and ${refCheck.details}. Use ?force=true to override.`,
            code: 'REFERENCED_MEDIA_CONFLICT',
          });
          return;
        }
      }

      // 1. Delete object from S3
      await deleteS3MediaObject(media.key);

      // 2. Delete metadata from DynamoDB
      await dynamoDeleteMedia(userId, id);

      res.status(200).json({
        success: true,
        message: `Media ${id} and S3 asset successfully deleted`,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/media/assign
 * Associates media with a product, category, or banner (Admin/Staff only)
 */
router.post(
  '/assign',
  requireAuth,
  requireRole(['admin', 'staff']),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const { mediaId, targetType, targetId, isPrimary } = req.body || {};

      if (!mediaId || !targetType || !targetId) {
        res.status(400).json({
          error: 'Missing mediaId, targetType (product|category|banner), or targetId in request payload',
          code: 'BAD_REQUEST',
        });
        return;
      }

      const media = await dynamoGetMedia(userId, mediaId);
      if (!media) {
        res.status(404).json({
          error: `Media not found: ${mediaId}`,
          code: 'NOT_FOUND',
        });
        return;
      }

      if (targetType === 'product') {
        const tenantData = await fetchAllTenantData(userId);
        const product = tenantData.products.find((p) => p.id === targetId || p.code.toUpperCase() === targetId.toUpperCase());
        if (!product) {
          res.status(404).json({
            error: `Product not found: ${targetId}`,
            code: 'NOT_FOUND',
          });
          return;
        }

        const currentImages = product.images || [];
        const updatedImages = Array.from(new Set(isPrimary ? [media.url, ...currentImages] : [...currentImages, media.url]));

        await dynamoUpdateProduct(userId, product.id, {
          image_url: isPrimary ? media.url : product.image_url || media.url,
          images: updatedImages,
        });

        await dynamoUpdateMedia(userId, mediaId, {
          product_id: product.id,
          code: product.code,
          is_primary: Boolean(isPrimary),
        });
      }

      res.status(200).json({
        success: true,
        message: `Media ${mediaId} successfully assigned to ${targetType} ${targetId}`,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
