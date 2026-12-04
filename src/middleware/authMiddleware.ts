/**
 * Authentication & Role-Based Access Control (RBAC) Middleware
 * 
 * Supports centralized JWT tokens, Supabase Auth tokens,
 * and multi-tenant scoping for TRIVENA Ecosystem.
 */

import { Request, Response, NextFunction } from 'express';
import { supabase, isSupabaseConfigured, DEMO_USER } from '../config/supabase';
import { verifyAccessToken } from '../config/jwt';
import { UserProfile } from '../types';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  user?: UserProfile;
}

/**
 * Extracts and verifies token from Bearer header
 */
const extractAndVerifyToken = async (req: AuthenticatedRequest): Promise<UserProfile | null> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.substring(7).trim();
  if (!token) return null;

  // 1. Try Custom JWT Verification
  const jwtPayload = verifyAccessToken(token);
  if (jwtPayload && jwtPayload.id) {
    return {
      id: jwtPayload.id,
      email: jwtPayload.email,
      full_name: jwtPayload.full_name || 'TRIVENA Operator',
      role: jwtPayload.role || 'admin',
      created_at: new Date().toISOString(),
    };
  }

  // 2. Try Supabase Auth Token Verification if configured
  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data?.user) {
      return {
        id: data.user.id,
        email: data.user.email || '',
        full_name: data.user.user_metadata?.full_name || data.user.email || 'Boutique Operator',
        role: data.user.user_metadata?.role || 'admin',
        created_at: data.user.created_at,
      };
    }
  }

  return null;
};

/**
 * Enforces authentication: Rejects with 401 if missing or invalid token.
 */
export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await extractAndVerifyToken(req);

    if (!user) {
      res.status(401).json({
        error: 'Authentication required. Missing or invalid Bearer token.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    req.user = user;
    req.userId = user.id;
    next();
  } catch (error: any) {
    res.status(500).json({
      error: 'Authentication check failed: ' + (error.message || 'Unknown error'),
      code: 'AUTH_ERROR',
    });
  }
};

/**
 * Enforces Role-Based Access Control (RBAC):
 * Rejects with 403 Forbidden if user role is not authorized.
 */
export const requireRole = (allowedRoles: Array<'admin' | 'staff' | 'viewer'>) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Authentication required before checking permissions.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: Role '${req.user.role}' lacks permission to perform this action.`,
        code: 'FORBIDDEN',
      });
      return;
    }

    next();
  };
};

/**
 * Optional authentication: Authenticates if token provided, otherwise scopes to public tenant.
 */
export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await extractAndVerifyToken(req);
    if (user) {
      req.user = user;
      req.userId = user.id;
    } else {
      const explicitUserId = (req.query && (req.query.userId as string)) || (req.headers['x-user-id'] as string);
      req.userId = explicitUserId || DEMO_USER.id;
    }
    next();
  } catch {
    req.userId = DEMO_USER.id;
    next();
  }
};

/**
 * Backward compatibility middleware for legacy /api/dynamo/* endpoints
 */
export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await extractAndVerifyToken(req);
    if (user) {
      req.user = user;
      req.userId = user.id;
      return next();
    }

    // Offline / local fallback or explicit userId passed from client
    const explicitUserId = (req.body && req.body.userId) || (req.query && (req.query.userId as string)) || (req.headers['x-user-id'] as string);
    const userId = explicitUserId || DEMO_USER.id;

    req.userId = userId;
    req.user = {
      ...DEMO_USER,
      id: userId,
    };

    next();
  } catch (error: any) {
    res.status(500).json({
      error: 'Authentication middleware failure: ' + (error.message || 'Unknown error'),
      code: 'AUTH_ERROR',
    });
  }
};
