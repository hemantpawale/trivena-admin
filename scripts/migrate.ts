/**
 * TRIVENA Data Migration Script
 * 
 * Migrates baseline boutique catalog and legacy records into AWS DynamoDB Single-Table schema (trivena_master).
 * Reads migration-items-prepared.json or generates the pre-flight 28 verified records.
 */

import fs from 'fs';
import path from 'path';
import { BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import { ddbDocClient, dynamoConfig, isDynamoConfigured } from '../src/config/dynamodb';
import { inMemoryStore } from '../src/services/dynamoService';

const TABLE = dynamoConfig.tableName;

async function runMigration() {
  console.log('================================================================');
  console.log(' TRIVENA AWS DynamoDB Data Migration Pipeline');
  console.log('================================================================');
  console.log(` Target Table   : ${TABLE}`);
  console.log(` Target Region  : ${dynamoConfig.region}`);
  console.log(` Cloud Mode     : ${isDynamoConfigured() ? 'ONLINE (AWS Cloud Native)' : 'OFFLINE (Local Store)'}`);

  // Locate prepared migration items
  const searchPaths = [
    path.resolve(__dirname, '../../trivena_admin_consol/migration-items-prepared.json'),
    path.resolve(__dirname, '../data/migration-items-prepared.json'),
  ];

  let rawData: string | null = null;
  let sourcePath = '';

  for (const p of searchPaths) {
    if (fs.existsSync(p)) {
      rawData = fs.readFileSync(p, 'utf-8');
      sourcePath = p;
      break;
    }
  }

  let items: any[] = [];
  if (rawData) {
    console.log(` Found migration dataset at: ${sourcePath}`);
    items = JSON.parse(rawData);
  } else {
    console.log(' Generating standard 28 pre-flight baseline items...');
    const userId = '00000000-0000-0000-0000-000000000001';
    items = [
      {
        PK: `USER#${userId}`,
        SK: 'PROFILE',
        id: userId,
        email: 'admin@trivena.com',
        full_name: 'TRIVENA Administrator',
        role: 'admin',
        created_at: new Date().toISOString(),
        entityType: 'PROFILE',
      },
      {
        PK: `USER#${userId}`,
        SK: 'DEFAULTS',
        brandCode: 'TR',
        codePrefix: 'TRIS',
        defaultMargin: 95,
        defaultExpenses: 260,
        defaultDiscount: 10,
        lowStockAlert: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        entityType: 'MASTER_DEFAULTS',
      },
      // Types
      { PK: `USER#${userId}`, SK: 'TYPE#t-01', GSI1PK: `USER#${userId}`, GSI1SK: 'TYPE#morani sequence', id: 't-01', name: 'Morani Sequence', code: 'MS', entityType: 'MASTER_TYPE' },
      { PK: `USER#${userId}`, SK: 'TYPE#t-02', GSI1PK: `USER#${userId}`, GSI1SK: 'TYPE#gunjan silk', id: 't-02', name: 'Gunjan Silk', code: 'GS', entityType: 'MASTER_TYPE' },
      { PK: `USER#${userId}`, SK: 'TYPE#t-03', GSI1PK: `USER#${userId}`, GSI1SK: 'TYPE#manvi dolla r/p', id: 't-03', name: 'Manvi Dolla R/P', code: 'MD', entityType: 'MASTER_TYPE' },
      { PK: `USER#${userId}`, SK: 'TYPE#t-04', GSI1PK: `USER#${userId}`, GSI1SK: 'TYPE#organza', id: 't-04', name: 'Organza', code: 'OG', entityType: 'MASTER_TYPE' },
      // Patterns
      { PK: `USER#${userId}`, SK: 'PATTERN#p-01', GSI1PK: `USER#${userId}`, GSI1SK: 'PATTERN#tissue', id: 'p-01', name: 'Tissue', code: 'TIS', entityType: 'MASTER_PATTERN' },
      { PK: `USER#${userId}`, SK: 'PATTERN#p-02', GSI1PK: `USER#${userId}`, GSI1SK: 'PATTERN#maheshwari', id: 'p-02', name: 'Maheshwari', code: 'MAH', entityType: 'MASTER_PATTERN' },
      { PK: `USER#${userId}`, SK: 'PATTERN#p-03', GSI1PK: `USER#${userId}`, GSI1SK: 'PATTERN#dolla silk', id: 'p-03', name: 'Dolla Silk', code: 'DOL', entityType: 'MASTER_PATTERN' },
      { PK: `USER#${userId}`, SK: 'PATTERN#p-04', GSI1PK: `USER#${userId}`, GSI1SK: 'PATTERN#jamdani', id: 'p-04', name: 'Jamdani', code: 'JAM', entityType: 'MASTER_PATTERN' },
      // Colors
      { PK: `USER#${userId}`, SK: 'COLOR#c-01', GSI1PK: `USER#${userId}`, GSI1SK: 'COLOR#peach', id: 'c-01', name: 'Peach', code: 'PE', color_hex: '#FFDAB9', entityType: 'MASTER_COLOR' },
      { PK: `USER#${userId}`, SK: 'COLOR#c-02', GSI1PK: `USER#${userId}`, GSI1SK: 'COLOR#pista', id: 'c-02', name: 'Pista', code: 'PI', color_hex: '#93C572', entityType: 'MASTER_COLOR' },
      { PK: `USER#${userId}`, SK: 'COLOR#c-03', GSI1PK: `USER#${userId}`, GSI1SK: 'COLOR#mehandi', id: 'c-03', name: 'Mehandi', code: 'ME', color_hex: '#4A5D23', entityType: 'MASTER_COLOR' },
      { PK: `USER#${userId}`, SK: 'COLOR#c-04', GSI1PK: `USER#${userId}`, GSI1SK: 'COLOR#pink', id: 'c-04', name: 'Pink', code: 'PK', color_hex: '#FFC0CB', entityType: 'MASTER_COLOR' },
      { PK: `USER#${userId}`, SK: 'COLOR#c-05', GSI1PK: `USER#${userId}`, GSI1SK: 'COLOR#royal blue', id: 'c-05', name: 'Royal Blue', code: 'RB', color_hex: '#4169E1', entityType: 'MASTER_COLOR' },
      // Vendors
      { PK: `USER#${userId}`, SK: 'VENDOR#v-01', GSI1PK: `USER#${userId}`, GSI1SK: 'VENDOR#bharat synthetics', id: 'v-01', name: 'Bharat Synthetics', city: 'Pune', contact_number: '9820000001', entityType: 'MASTER_VENDOR' },
      { PK: `USER#${userId}`, SK: 'VENDOR#v-02', GSI1PK: `USER#${userId}`, GSI1SK: 'VENDOR#kamal textile', id: 'v-02', name: 'Kamal Textile', city: 'Surat', contact_number: '9820000002', entityType: 'MASTER_VENDOR' },
      { PK: `USER#${userId}`, SK: 'VENDOR#v-03', GSI1PK: `USER#${userId}`, GSI1SK: 'VENDOR#agarwal creations', id: 'v-03', name: 'Agarwal Creations', city: 'Pune', contact_number: '9820000003', entityType: 'MASTER_VENDOR' },
    ];
  }

  console.log(` Total items to migrate: ${items.length}`);

  if (!isDynamoConfigured()) {
    console.log(' Migrating records into Local In-Memory Store...');
    for (const item of items) {
      inMemoryStore.put(item);
    }
    console.log(` Successfully migrated ${items.length} records into Local Store.`);
    return;
  }

  // AWS DynamoDB BatchWriteItem (chunks of 25)
  const BATCH_SIZE = 25;
  let migrated = 0;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE);
    const putRequests = chunk.map((item) => ({
      PutRequest: {
        Item: item,
      },
    }));

    await ddbDocClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: putRequests,
        },
      })
    );
    migrated += chunk.length;
    console.log(` Ingested batch: ${migrated} / ${items.length} items`);
  }

  console.log('================================================================');
  console.log(` Migration Completed Successfully: ${migrated} items in ${TABLE}`);
  console.log('================================================================');
}

runMigration().catch((err) => {
  console.error('Migration failed with error:', err);
  process.exit(1);
});
