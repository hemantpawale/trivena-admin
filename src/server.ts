/**
 * TRIVENA Backend API — Server Bootstrap & Listener
 */

import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import { dynamoConfig, isDynamoConfigured } from './config/dynamodb';

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log('================================================================');
  console.log(' TRIVENA Boutique Business Management — Standalone Backend API');
  console.log('================================================================');
  console.log(` Server Listening on : http://localhost:${PORT}`);
  console.log(` AWS DynamoDB Table  : ${dynamoConfig.tableName}`);
  console.log(` AWS Region          : ${dynamoConfig.region}`);
  console.log(` Cloud Configured    : ${isDynamoConfigured() ? 'YES (Cloud Native)' : 'NO (Local Offline Mode)'}`);
  console.log(` Status Endpoint     : http://localhost:${PORT}/api/dynamo/status`);
  console.log(` Tenant Init Data    : http://localhost:${PORT}/api/dynamo/init-data`);
  console.log('================================================================');
});

// Graceful process shutdown handling
const gracefulShutdown = (signal: string) => {
  console.log(`\nReceived ${signal}. Shutting down TRIVENA backend gracefully...`);
  server.close(() => {
    console.log('HTTP server closed. Exiting process.');
    process.exit(0);
  });
  // Force shutdown if cleanup takes longer than 5 seconds
  setTimeout(() => {
    console.error('Forcefully terminating TRIVENA backend.');
    process.exit(1);
  }, 5000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default server;
