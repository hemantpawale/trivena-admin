/**
 * Supabase Authentication Configuration
 * 
 * Manages Supabase Auth Client for JWT token validation and passwordless authentication.
 * All retail commercial data is decoupled and housed in AWS DynamoDB.
 */

import dotenv from 'dotenv';
dotenv.config();

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { UserProfile } from '../types';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl !== 'https://your-project.supabase.co' &&
    supabaseUrl !== 'https://xyzcompany.supabase.co'
  );
};

export const DEMO_USER: UserProfile = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'admin@trivena.com',
  full_name: 'TRIVENA Administrator',
  role: 'admin',
  created_at: '2026-11-24T08:27:11.546Z',
};

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
