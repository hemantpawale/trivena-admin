/**
 * Standardized Global Error Handling Middleware
 * 
 * Translates application exceptions and AWS DynamoDB SDK errors
 * into structured JSON responses compliant with API_DOCUMENTATION.md Section 8.
 */

import { Request, Response, NextFunction } from 'express';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
}

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void => {
  const errorName = err.name || 'Error';
  const errorMessage = err.message || 'An unexpected internal error occurred';

  // 1. Conditional check failed / conflict
  if (
    errorName === 'ConditionalCheckFailedException' ||
    errorName === 'TransactionCanceledException' ||
    errorMessage.includes('conditional check') ||
    errorMessage.includes('already been sold')
  ) {
    res.status(409).json({
      error: errorMessage.includes('already been sold')
        ? 'This saree has already been sold or the transaction could not be verified.'
        : errorMessage,
      code: 'CONDITIONAL_CHECK_FAILED',
    });
    return;
  }

  // 2. Resource Not Found / Missing table
  if (errorName === 'ResourceNotFoundException') {
    res.status(404).json({
      error: 'DynamoDB table or requested resource was not found.',
      code: 'RESOURCE_NOT_FOUND',
    });
    return;
  }

  // 3. AWS Credentials unconfigured or unrecognized client
  if (
    errorName === 'UnrecognizedClientException' ||
    errorName === 'CredentialsProviderError'
  ) {
    res.status(503).json({
      error: 'AWS DynamoDB credentials not configured or invalid in this environment.',
      code: 'SERVICE_UNAVAILABLE',
    });
    return;
  }

  // 4. Custom status code
  const statusCode = err.statusCode || (err.status && typeof err.status === 'number' ? err.status : 500);

  res.status(statusCode).json({
    error: errorMessage,
    code: err.code || (statusCode === 400 ? 'BAD_REQUEST' : statusCode === 404 ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR'),
  });
};
