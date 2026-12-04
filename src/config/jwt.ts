/**
 * JWT Authentication Configuration & Token Management
 * 
 * Provides cryptographically secure access and refresh token issuance
 * and validation for TRIVENA Admin users and API clients.
 */

import dotenv from 'dotenv';
dotenv.config();

import jwt from 'jsonwebtoken';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'trivena_access_secret_super_secure_key_2026_production';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'trivena_refresh_secret_super_secure_key_2026_production';
const ACCESS_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '1h';
const REFRESH_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';

export interface UserTokenPayload {
  id: string;
  email: string;
  role: 'admin' | 'staff' | 'viewer';
  full_name?: string;
  [key: string]: any;
}

export const generateAccessToken = (payload: UserTokenPayload): string => {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRY as any });
};

export const generateRefreshToken = (payload: UserTokenPayload): string => {
  return jwt.sign({ id: payload.id, role: payload.role }, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY as any });
};

export const verifyAccessToken = (token: string): UserTokenPayload | null => {
  try {
    return jwt.verify(token, ACCESS_SECRET) as UserTokenPayload;
  } catch {
    return null;
  }
};

export const verifyRefreshToken = (token: string): { id: string; role: string } | null => {
  try {
    return jwt.verify(token, REFRESH_SECRET) as { id: string; role: string };
  } catch {
    return null;
  }
};
