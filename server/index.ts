import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import express from 'express';
import cors from 'cors';
import { dbQuery, initDatabase, getDbInfo } from './config/db.js';
import {
  getAllQueuesSnapshot,
  isSqsHealthy,
  setSimulatedSqsAvailability,
} from './config/sqsAdapter.js';
import { getS3Info } from './config/s3Adapter.js';
import {
  authRouter,
  requireAdminMfa,
  requireAuth,
  usersRouter,
} from './services/userAccess.service.js';
import { shipmentsRouter } from './services/shipmentTracking.service.js';
import { scansRouter, startScanUploadWorker } from './services/parcelScan.service.js';
import { vendorSyncRouter, startVendorSyncScheduler } from './services/vendorSync.service.js';
import { postgrestRouter } from './postgrest/gateway.js';

function getGitBranchSafe(): string {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'demo/swiftbox-waterboat';
  }
}

async function bootstrap() {
  const dbInit = await initDatabase();
  startScanUploadWorker();
  startVendorSyncScheduler();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // Serve S3 Proof-of-Delivery local bucket assets
  app.use(
    '/storage/swiftbox-pod-photos',
    express.static(path.join(process.cwd(), 'storage', 'swiftbox-pod-photos'))
  );

  // Mount the 4 Isolated SOA Business Services
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/scans', scansRouter);
  app.use('/api/shipments', shipmentsRouter);
  app.use('/api/vendor-sync', requireAuth, requireAdminMfa, vendorSyncRouter);

  // Mount PostgREST SQL API Gateway (internal views & KPI RPC protected by requireAdminMfa)
  app.use('/api/postgrest', postgrestRouter);

  // Public-safe aggregate counters for the homepage (zero internal DB/SQL/device exposure)
  app.get('/api/public/stats', async (_req, res) => {
    const result = await dbQuery<{
      total_shipments: string;
      total_scans_logged: string;
      active_devices: string;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM shipments) AS total_shipments,
        (SELECT COUNT(*) FROM parcel_scans) AS total_scans_logged,
        (SELECT COUNT(*) FROM users_devices WHERE device_status = 'ACTIVE') AS active_devices`,
      [],
      'postgrest_reader'
    );
    const row = result.rows[0];
    res.json({
      total_shipments: Number(row?.total_shipments || 0),
      total_scans_logged: Number(row?.total_scans_logged || 0),
      active_devices: Number(row?.active_devices || 0),
      daily_event_capacity_target: 2340,
    });
  });

  // Infrastructure & SOA Observatory Endpoints (Admin + MFA Required)
  app.get('/api/ops/infrastructure', requireAuth, requireAdminMfa, (_req, res) => {
    res.json({
      service: 'SwiftBox Logistics Cloud SOA Platform',
      region: dbInit.region,
      gitBranch: getGitBranchSafe(),
      isolatedPreview: true,
      database: getDbInfo(),
      sqs: getAllQueuesSnapshot(),
      s3: getS3Info(),
    });
  });

  app.post('/api/ops/sqs-health', requireAuth, requireAdminMfa, (req, res) => {
    const healthy = Boolean(req.body?.healthy);
    setSimulatedSqsAvailability(healthy);
    res.json({
      healthy: isSqsHealthy(),
      message: healthy
        ? 'SQS scan-upload-queue restored to healthy.'
        : 'Simulated SQS outage enabled — POST /api/scans will return 503 SERVICE_UNAVAILABLE.',
    });
  });

  // Serve Frontend (Vite middleware in dev, static dist/ in production)
  const distDir = path.join(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[SwiftBox SOA] Running on http://0.0.0.0:${port} | DB: ${dbInit.engine} | Branch: ${getGitBranchSafe()}`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[SwiftBox SOA] Fatal startup error:', err);
  process.exit(1);
});
