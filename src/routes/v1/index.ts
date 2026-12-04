/**
 * Master REST Router for TRIVENA Ecosystem API v1 (/api/v1/*)
 * 
 * Central hub for Public Website endpoints and Protected Admin endpoints.
 */

import { Router } from 'express';
import authRoutes from './authRoutes';
import productRoutes from './productRoutes';
import mediaRoutes from './mediaRoutes';
import categoryRoutes from './categoryRoutes';
import bannerRoutes from './bannerRoutes';
import contentRoutes from './contentRoutes';

const router = Router();

// Root v1 discovery metadata
router.get('/', (req, res) => {
  res.status(200).json({
    version: 'v1',
    description: 'TRIVENA Centralized Ecosystem API (Common Backend for Website & Admin)',
    endpoints: {
      auth: '/api/v1/auth',
      products: '/api/v1/products',
      media: '/api/v1/media',
      categories: '/api/v1/categories',
      banners: '/api/v1/banners',
      content: '/api/v1/content',
    },
    documentation: '/docs/SHARED_BACKEND_ARCHITECTURE.md',
  });
});

// Mount Submodules
router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/media', mediaRoutes);
router.use('/categories', categoryRoutes);
router.use('/banners', bannerRoutes);
router.use('/content', contentRoutes);

export default router;
