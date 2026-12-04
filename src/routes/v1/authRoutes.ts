/**
 * Centralized Authentication & Authorization Routes (/api/v1/auth/*)
 */

import { Router, Response } from 'express';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../config/jwt';
import { requireAuth, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { UserProfile } from '../../types';

const router = Router();

// In-memory credential directory for default Admin & Staff accounts
const ACCOUNTS: Record<string, { password: string; profile: UserProfile }> = {
  'admin@trivena.com': {
    password: 'admin123',
    profile: {
      id: '00000000-0000-0000-0000-000000000001',
      email: 'admin@trivena.com',
      full_name: 'TRIVENA Administrator',
      role: 'admin',
      created_at: '2026-11-24T08:00:00.000Z',
    },
  },
  'staff@trivena.com': {
    password: 'staff123',
    profile: {
      id: '00000000-0000-0000-0000-000000000002',
      email: 'staff@trivena.com',
      full_name: 'Boutique Sales Staff',
      role: 'staff',
      created_at: '2026-11-24T08:00:00.000Z',
    },
  },
};

/**
 * POST /api/v1/auth/login
 * Authenticates store administrator or staff member.
 */
router.post('/login', async (req: AuthenticatedRequest, res: Response) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    res.status(400).json({
      error: 'Email and password are required',
      code: 'BAD_REQUEST',
    });
    return;
  }

  const account = ACCOUNTS[email.trim().toLowerCase()];
  if (!account || account.password !== password) {
    res.status(401).json({
      error: 'Invalid email or password credentials',
      code: 'INVALID_CREDENTIALS',
    });
    return;
  }

  const accessToken = generateAccessToken(account.profile);
  const refreshToken = generateRefreshToken(account.profile);

  res.status(200).json({
    user: account.profile,
    accessToken,
    refreshToken,
  });
});

/**
 * POST /api/v1/auth/refresh
 * Refreshes an expired access token using a valid refresh token.
 */
router.post('/refresh', (req: AuthenticatedRequest, res: Response) => {
  const { refreshToken } = req.body || {};

  if (!refreshToken) {
    res.status(400).json({
      error: 'Refresh token is required',
      code: 'BAD_REQUEST',
    });
    return;
  }

  const payload = verifyRefreshToken(refreshToken);
  if (!payload) {
    res.status(401).json({
      error: 'Invalid or expired refresh token',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  const account = Object.values(ACCOUNTS).find((acc) => acc.profile.id === payload.id);
  const profile = account ? account.profile : {
    id: payload.id,
    email: 'operator@trivena.com',
    full_name: 'TRIVENA Operator',
    role: payload.role as any,
    created_at: new Date().toISOString(),
  };

  const newAccessToken = generateAccessToken(profile);
  res.status(200).json({
    accessToken: newAccessToken,
  });
});

/**
 * GET /api/v1/auth/me
 * Retrieves profile of currently authenticated user.
 */
router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.status(200).json({
    user: req.user,
  });
});

export default router;
