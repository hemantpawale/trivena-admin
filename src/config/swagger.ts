/**
 * OpenAPI 3.0 Specification for TRIVENA Ecosystem Centralized Backend API
 */

export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'TRIVENA Ecosystem Centralized Backend API',
    version: '1.0.0',
    description: `Enterprise Standalone Backend API for the TRIVENA Ecosystem.
Serves both:
- **Trivena Website**: Public customer storefront (Read-only catalog, categories, banners, content)
- **Trivena Admin**: Protected boutique operations (Products, orders, media library, billing, analytics)

Backed by:
- **AWS DynamoDB Single-Table Design** (\`trivena_master\`)
- **AWS S3 Shared Media Storage** with CloudFront CDN
- **Centralized JWT Authentication** and Role-Based Access Control (RBAC)`,
    contact: {
      name: 'TRIVENA Engineering & Architecture Team',
      url: 'https://trivena.in',
    },
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local Development Server',
    },
    {
      url: 'https://api.trivena.in',
      description: 'Production API Gateway',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter your JWT access token (e.g. \`Bearer <token>\`)',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          code: { type: 'string' },
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          code: { type: 'string', example: 'TRIS101' },
          name: { type: 'string', example: 'Morani Sequence' },
          productType: { type: 'string', example: 'Saree' },
          category: { type: 'string', example: 'temple-border-sarees' },
          tagPrice: { type: 'number', example: 1729 },
          purchasePrice: { type: 'number', example: 745 },
          stockQuantity: { type: 'number', example: 5 },
          inStock: { type: 'boolean', example: true },
          status: { type: 'string', enum: ['in_stock', 'out_of_stock', 'sold'], example: 'in_stock' },
          published: { type: 'boolean', example: true },
          images: {
            type: 'array',
            items: { type: 'string' },
          },
          primaryImage: { type: 'string' },
        },
      },
      MediaAsset: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          key: { type: 'string' },
          fileName: { type: 'string' },
          fileSize: { type: 'number' },
          mimeType: { type: 'string' },
          url: { type: 'string' },
          cdnUrl: { type: 'string' },
          associatedEntity: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['product', 'category', 'banner', 'unassigned'] },
              id: { type: 'string' },
            },
          },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          refreshToken: { type: 'string' },
          user: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              email: { type: 'string' },
              name: { type: 'string' },
              role: { type: 'string', enum: ['admin', 'staff', 'viewer'] },
            },
          },
        },
      },
    },
  },
  paths: {
    '/': {
      get: {
        summary: 'Root Service Probe & Discovery',
        responses: {
          200: {
            description: 'API is online and operational',
          },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        summary: 'Admin & Staff Authentication',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'admin@trivena.in' },
                  password: { type: 'string', example: 'TrivenaAdmin@2026' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Authentication successful',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          401: { description: 'Invalid credentials' },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        summary: 'Get Current User Profile',
        tags: ['Authentication'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Authenticated user profile' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/products': {
      get: {
        summary: 'List Products (Public Storefront & Admin)',
        tags: ['Products'],
        parameters: [
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'inStock', in: 'query', schema: { type: 'boolean' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
        ],
        responses: {
          200: {
            description: 'List of products',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    items: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/Product' },
                    },
                    count: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        summary: 'Create New Product (Admin / Staff)',
        tags: ['Products'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Product' },
            },
          },
        },
        responses: {
          201: { description: 'Product created successfully' },
          400: { description: 'Validation error' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/products/{id}': {
      get: {
        summary: 'Get Product By ID (Public Storefront)',
        tags: ['Products'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Product details' },
          404: { description: 'Product not found' },
        },
      },
      put: {
        summary: 'Update Product (Admin / Staff)',
        tags: ['Products'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Product updated successfully' },
          404: { description: 'Product not found' },
        },
      },
      delete: {
        summary: 'Delete Product (Admin Only)',
        tags: ['Products'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Product deleted successfully' },
          403: { description: 'Forbidden - requires admin role' },
        },
      },
    },
    '/api/v1/products/{id}/publish': {
      post: {
        summary: 'Toggle Product Publication Status (Admin / Staff)',
        tags: ['Products'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['published'],
                properties: { published: { type: 'boolean' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Publication status updated' },
        },
      },
    },
    '/api/v1/media/presigned-url': {
      post: {
        summary: 'Request S3 Presigned Upload URL (Admin / Staff)',
        tags: ['Media Library & S3 Storage'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['fileName', 'mimeType', 'fileSize'],
                properties: {
                  fileName: { type: 'string', example: 'saree_morani_red.jpg' },
                  mimeType: { type: 'string', example: 'image/jpeg' },
                  fileSize: { type: 'integer', example: 1048576 },
                  folder: { type: 'string', example: 'products' },
                  associatedEntity: {
                    type: 'object',
                    properties: {
                      type: { type: 'string', enum: ['product', 'category', 'banner'] },
                      id: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Presigned upload URL generated',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    mediaId: { type: 'string' },
                    uploadUrl: { type: 'string' },
                    key: { type: 'string' },
                    expiresIn: { type: 'integer' },
                  },
                },
              },
            },
          },
          400: { description: 'Invalid mime type or file size exceeds 10MB limit' },
        },
      },
    },
    '/api/v1/media/confirm': {
      post: {
        summary: 'Confirm S3 Upload & Save Metadata in DynamoDB (Admin / Staff)',
        tags: ['Media Library & S3 Storage'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['mediaId', 'key', 'fileName', 'fileSize', 'mimeType'],
                properties: {
                  mediaId: { type: 'string' },
                  key: { type: 'string' },
                  fileName: { type: 'string' },
                  fileSize: { type: 'integer' },
                  mimeType: { type: 'string' },
                  title: { type: 'string' },
                  altText: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Media asset confirmed and persisted' },
        },
      },
    },
    '/api/v1/media': {
      get: {
        summary: 'List Media Library Assets (Admin / Staff)',
        tags: ['Media Library & S3 Storage'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'List of media assets with CDN URLs' },
        },
      },
    },
    '/api/v1/media/{id}': {
      delete: {
        summary: 'Delete Image (Admin Only with Reference Protection)',
        tags: ['Media Library & S3 Storage'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Image deleted from S3 and DynamoDB' },
          409: { description: 'Conflict - Cannot delete image actively associated with a product' },
        },
      },
    },
    '/api/v1/categories': {
      get: {
        summary: 'List Saree Categories (Public Storefront)',
        tags: ['Categories'],
        responses: {
          200: { description: 'Active categories' },
        },
      },
      post: {
        summary: 'Create Category (Admin Only)',
        tags: ['Categories'],
        security: [{ bearerAuth: [] }],
        responses: {
          201: { description: 'Category created' },
        },
      },
    },
    '/api/v1/banners': {
      get: {
        summary: 'List Promotional Hero Banners (Public Storefront)',
        tags: ['Banners & CMS'],
        responses: {
          200: { description: 'Active promotional banners' },
        },
      },
      post: {
        summary: 'Create Promotional Banner (Admin Only)',
        tags: ['Banners & CMS'],
        security: [{ bearerAuth: [] }],
        responses: {
          201: { description: 'Banner created' },
        },
      },
    },
    '/api/v1/content/{key}': {
      get: {
        summary: 'Get CMS Page/Section Content (Public Storefront)',
        tags: ['Banners & CMS'],
        parameters: [{ name: 'key', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'CMS Content object' },
        },
      },
      put: {
        summary: 'Update CMS Content (Admin Only)',
        tags: ['Banners & CMS'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'key', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'CMS Content updated' },
        },
      },
    },
    '/api/dynamo/status': {
      get: {
        summary: 'Check DynamoDB Health & Primary Table Status',
        tags: ['System Health & DynamoDB'],
        responses: {
          200: { description: 'DynamoDB operational status' },
        },
      },
    },
  },
};
