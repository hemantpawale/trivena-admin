/**
 * Centralized AWS DynamoDB Client & Configuration
 * 
 * Manages connections to AWS DynamoDB using official AWS SDK v3:
 * - @aws-sdk/client-dynamodb
 * - @aws-sdk/lib-dynamodb
 * 
 * Supports AWS credentials via Environment Variables (least privilege IAM),
 * DynamoDB Local (development/offline testing), or AWS IAM Roles.
 */

import dotenv from 'dotenv';
dotenv.config();

import { DynamoDBClient, DynamoDBClientConfig } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, TranslateConfig } from '@aws-sdk/lib-dynamodb';

export interface DynamoConfig {
  region: string;
  tableName: string;
  endpoint?: string;
  isConfigured: boolean;
}

const AWS_REGION = process.env.AWS_REGION || process.env.VITE_AWS_REGION || 'ap-south-1';
const DYNAMODB_TABLE_NAME = process.env.DYNAMODB_TABLE_NAME || process.env.VITE_DYNAMODB_TABLE_NAME || 'trivena_master';
const DYNAMODB_ENDPOINT = process.env.DYNAMODB_ENDPOINT || process.env.VITE_DYNAMODB_ENDPOINT || undefined;
const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID || process.env.VITE_AWS_ACCESS_KEY_ID || '';
const AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY || process.env.VITE_AWS_SECRET_ACCESS_KEY || '';

export const isDynamoConfigured = (): boolean => {
  if (DYNAMODB_ENDPOINT && (DYNAMODB_ENDPOINT.includes('localhost') || DYNAMODB_ENDPOINT.includes('127.0.0.1'))) {
    return true; // Local development endpoint configured
  }
  return (
    AWS_ACCESS_KEY_ID.length > 0 &&
    AWS_SECRET_ACCESS_KEY.length > 0 &&
    !AWS_ACCESS_KEY_ID.includes('placeholder') &&
    !AWS_SECRET_ACCESS_KEY.includes('placeholder') &&
    AWS_ACCESS_KEY_ID !== 'your-aws-access-key-id' &&
    AWS_ACCESS_KEY_ID !== 'AKIAIOSFODNN7EXAMPLE'
  );
};

export const dynamoConfig: DynamoConfig = {
  region: AWS_REGION,
  tableName: DYNAMODB_TABLE_NAME,
  endpoint: DYNAMODB_ENDPOINT,
  isConfigured: isDynamoConfigured(),
};

const clientConfig: DynamoDBClientConfig = {
  region: AWS_REGION,
  ...(DYNAMODB_ENDPOINT ? { endpoint: DYNAMODB_ENDPOINT } : {}),
};

if (AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY) {
  clientConfig.credentials = {
    accessKeyId: AWS_ACCESS_KEY_ID,
    secretAccessKey: AWS_SECRET_ACCESS_KEY,
  };
}

const rawClient = new DynamoDBClient(clientConfig);

const translateConfig: TranslateConfig = {
  marshallOptions: {
    convertEmptyValues: false,
    removeUndefinedValues: true,
    convertClassInstanceToMap: true,
  },
  unmarshallOptions: {
    wrapNumbers: false,
  },
};

export const ddbDocClient = DynamoDBDocumentClient.from(rawClient, translateConfig);
export { rawClient };
