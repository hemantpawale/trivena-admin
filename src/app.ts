/**
 * Express Application Setup for TRIVENA Ecosystem Backend API
 * 
 * Centralized API Server powering both:
 * 1. Trivena Website (Public read-only customer portal)
 * 2. Trivena Admin (Protected store operations & catalog management)
 * 
 * Configures Helmet, strict CORS allowlist, rate limiting, versioned routes, and error handling.
 */

import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './config/swagger';
import dynamoRouter from './routes/dynamoRoutes';
import v1Router from './routes/v1';
import { errorHandler } from './middleware/errorHandler';

const app: Application = express();

// ============================================================================
// 1. SECURITY HEADERS (HELMET)
// ============================================================================
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allows S3 / CloudFront images to render across frontends
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
  })
);

// ============================================================================
// 2. CORS CONFIGURATION (STRICT ALLOWLIST)
// ============================================================================
const WEBSITE_URL = process.env.WEBSITE_URL || 'http://localhost:5173';
const ADMIN_URL = process.env.ADMIN_URL || 'http://localhost:5175';
const customOrigins = (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean);

const defaultAllowedOrigins = [
  WEBSITE_URL,
  ADMIN_URL,
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:3000',
  'https://trivena.in',
  'https://admin.trivena.in',
  'https://api.trivena.in',
  ...customOrigins,
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);

      // In production, reject non-allowlisted origins
      if (process.env.NODE_ENV === 'production' && !defaultAllowedOrigins.includes(origin)) {
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      }

      callback(null, true);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Id', 'Accept'],
    credentials: true,
  })
);

// ============================================================================
// 3. RATE LIMITING
// ============================================================================
const isTestEnv = process.env.NODE_ENV === 'test';

// General API Rate Limiter (1,000 requests per 15 minutes)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this client. Please try again after 15 minutes.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

// Stricter Auth Rate Limiter (50 attempts per 15 minutes to prevent brute-force)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many authentication attempts. Please try again later.',
    code: 'AUTH_RATE_LIMIT_EXCEEDED',
  },
});

app.use('/api/', apiLimiter);
app.use('/api/v1/auth/login', authLimiter);

// ============================================================================
// 4. BODY PARSER
// ============================================================================
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// ============================================================================
// 5. REQUEST LOGGING (Disabled in test environment)
// ============================================================================
if (!isTestEnv) {
  app.use((req: Request, res: Response, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
    });
    next();
  });
}

// ============================================================================
// 6. HEALTH PROBE, DISCOVERY & SWAGGER DOCUMENTATION
// ============================================================================
app.get('/', (req: Request, res: Response) => {
  res.status(200).json({
    service: 'TRIVENA Centralized Ecosystem API',
    version: '1.0.0',
    status: 'ONLINE',
    documentation: '/api-docs',
    apis: {
      v1: '/api/v1',
      legacyDynamo: '/api/dynamo',
      swaggerUi: '/api-docs',
      openApiJson: '/api-docs-json',
    },
  });
});

// Swagger OpenAPI 3.0 Interactive Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: 'TRIVENA Centralized API Explorer',
}));
app.get('/api-docs-json', (req: Request, res: Response) => {
  res.status(200).json(swaggerSpec);
});

// ============================================================================
// 7. ROUTE MOUNTING
// ============================================================================

// A. TRIVENA Ecosystem API v1 (Shared between Website & Admin)
app.use('/api/v1', v1Router);

// B. Legacy /api/dynamo router (Preserved for full backward compatibility)
app.use('/api/dynamo', dynamoRouter);

// ============================================================================
// 8. 404 CATCH-ALL & GLOBAL ERROR HANDLER
// ============================================================================
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
});

app.use(errorHandler);

export default app;
