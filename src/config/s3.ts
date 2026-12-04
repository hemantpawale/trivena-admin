/**
 * AWS S3 Configuration & Shared Media Storage Service
 * 
 * Manages secure image storage, presigned upload URLs,
 * and CloudFront CDN public asset delivery for TRIVENA.
 */

import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface S3Config {
  bucket: string;
  region: string;
  cloudfrontDomain?: string;
  isConfigured: boolean;
}

const AWS_S3_BUCKET = process.env.AWS_S3_BUCKET || 'trivena-media-production';
const AWS_S3_REGION = process.env.AWS_S3_REGION || process.env.AWS_REGION || 'ap-south-1';
const CLOUDFRONT_DOMAIN = process.env.CLOUDFRONT_DOMAIN || '';
const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID || '';
const AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY || '';

export const isS3Configured = (): boolean => {
  return (
    AWS_ACCESS_KEY_ID.length > 0 &&
    AWS_SECRET_ACCESS_KEY.length > 0 &&
    !AWS_ACCESS_KEY_ID.includes('placeholder') &&
    !AWS_SECRET_ACCESS_KEY.includes('placeholder') &&
    AWS_ACCESS_KEY_ID !== 'AKIAIOSFODNN7EXAMPLE'
  );
};

export const s3Config: S3Config = {
  bucket: AWS_S3_BUCKET,
  region: AWS_S3_REGION,
  cloudfrontDomain: CLOUDFRONT_DOMAIN || undefined,
  isConfigured: isS3Configured(),
};

const clientConfig: S3ClientConfig = {
  region: AWS_S3_REGION,
};

if (AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY) {
  clientConfig.credentials = {
    accessKeyId: AWS_ACCESS_KEY_ID,
    secretAccessKey: AWS_SECRET_ACCESS_KEY,
  };
}

export const s3Client = new S3Client(clientConfig);

/**
 * Returns the public CDN / direct URL for an S3 object key.
 */
export const getPublicMediaUrl = (key: string): string => {
  if (process.env.NODE_ENV !== 'test' && !isS3Configured()) {
    const baseUrl = (process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
    return `${baseUrl}/api/v1/media/mock-file?key=${encodeURIComponent(key)}`;
  }
  if (CLOUDFRONT_DOMAIN) {
    const cleanDomain = CLOUDFRONT_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `https://${cleanDomain}/${key}`;
  }
  return `https://${AWS_S3_BUCKET}.s3.${AWS_S3_REGION}.amazonaws.com/${key}`;
};

// ============================================================================
// IN-MEMORY + LOCAL DISK MOCK S3 STORAGE (For Local Testing & Offline Fallback)
// ============================================================================
const LOCAL_MEDIA_DIR = path.join(process.cwd(), '.local_media');

class MockS3Storage {
  private objects = new Map<string, { contentType: string; buffer?: Buffer; size: number }>();

  private getDiskPath(key: string): string {
    const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(LOCAL_MEDIA_DIR, safeName);
  }

  putObject(key: string, contentType: string, size: number = 1024, buffer?: Buffer): void {
    this.objects.set(key, { contentType, size, buffer });
    if (buffer && buffer.length > 0 && process.env.NODE_ENV !== 'test') {
      try {
        if (!fs.existsSync(LOCAL_MEDIA_DIR)) fs.mkdirSync(LOCAL_MEDIA_DIR, { recursive: true });
        fs.writeFileSync(this.getDiskPath(key), buffer);
        fs.writeFileSync(this.getDiskPath(key) + '.meta.json', JSON.stringify({ contentType, size }));
      } catch (e) {
        console.warn('Local media disk persist warning:', e);
      }
    }
  }

  getObject(key: string): { contentType: string; buffer?: Buffer; size: number } | undefined {
    const mem = this.objects.get(key);
    if (mem && mem.buffer) return mem;
    if (process.env.NODE_ENV !== 'test') {
      try {
        const diskPath = this.getDiskPath(key);
        if (fs.existsSync(diskPath)) {
          const buffer = fs.readFileSync(diskPath);
          let contentType = 'image/jpeg';
          if (fs.existsSync(diskPath + '.meta.json')) {
            const meta = JSON.parse(fs.readFileSync(diskPath + '.meta.json', 'utf8'));
            contentType = meta.contentType || contentType;
          }
          const entry = { contentType, buffer, size: buffer.length };
          this.objects.set(key, entry);
          return entry;
        }
      } catch (e) {
        console.warn('Local media disk read warning:', e);
      }
    }
    return mem;
  }

  hasObject(key: string): boolean {
    if (this.objects.has(key)) return true;
    if (process.env.NODE_ENV !== 'test') {
      return fs.existsSync(this.getDiskPath(key));
    }
    return false;
  }

  deleteObject(key: string): void {
    this.objects.delete(key);
    if (process.env.NODE_ENV !== 'test') {
      try {
        const diskPath = this.getDiskPath(key);
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        if (fs.existsSync(diskPath + '.meta.json')) fs.unlinkSync(diskPath + '.meta.json');
      } catch {}
    }
  }

  clear(): void {
    this.objects.clear();
  }
}

export const mockS3Storage = new MockS3Storage();

const useMockS3 = (): boolean => {
  return process.env.NODE_ENV === 'test' || process.env.USE_MOCK_STORAGE === 'true' || !isS3Configured();
};

/**
 * Generates a short-lived presigned URL for direct client S3 upload.
 */
export const createPresignedUploadUrl = async (
  key: string,
  contentType: string,
  expiresInSeconds: number = 900
): Promise<{ uploadUrl: string; publicUrl: string; key: string }> => {
  const publicUrl = getPublicMediaUrl(key);

  if (useMockS3()) {
    // Generate a test-compatible upload endpoint
    const host = process.env.TEST_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
    const mockUploadUrl = `${host}/api/v1/media/mock-upload?key=${encodeURIComponent(key)}`;
    mockS3Storage.putObject(key, contentType);
    return {
      uploadUrl: mockUploadUrl,
      publicUrl,
      key,
    };
  }

  const command = new PutObjectCommand({
    Bucket: AWS_S3_BUCKET,
    Key: key,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });

  return {
    uploadUrl,
    publicUrl,
    key,
  };
};

/**
 * Deletes an object from S3.
 */
export const deleteS3MediaObject = async (key: string): Promise<void> => {
  if (useMockS3()) {
    mockS3Storage.deleteObject(key);
    return;
  }

  const command = new DeleteObjectCommand({
    Bucket: AWS_S3_BUCKET,
    Key: key,
  });

  await s3Client.send(command);
};
