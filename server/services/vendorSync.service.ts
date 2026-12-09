import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import { dbQuery } from '../config/db.js';
import {
  ackMessage,
  enqueueMessage,
  moveMessageToDlq,
  receiveMessages,
  SqsEnvelope,
} from '../config/sqsAdapter.js';
import {
  getVendorMockMode,
  sendBatchToExternalVendor,
  setVendorMockMode,
  VendorBatchItem,
  VendorMockMode,
} from '../vendor-mock/externalVendor.js';

interface CloudWatchAlert {
  id: string;
  severity: 'WARNING' | 'CRITICAL';
  code: string;
  message: string;
  createdAt: string;
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
let syncPaused = false;
let nextScheduledRunAt = new Date(Date.now() + TWO_HOURS_MS).toISOString();
const cloudWatchAlerts: CloudWatchAlert[] = [];
let vendorTimer: NodeJS.Timeout | null = null;

function pushAlert(severity: 'WARNING' | 'CRITICAL', code: string, message: string) {
  cloudWatchAlerts.unshift({
    id: crypto.randomUUID(),
    severity,
    code,
    message,
    createdAt: new Date().toISOString(),
  });
  if (cloudWatchAlerts.length > 15) {
    cloudWatchAlerts.length = 15;
  }
}

async function deliverChunkWithSplitRetry(
  batchId: string,
  items: Array<SqsEnvelope<VendorBatchItem> & { receiptHandle?: string }>,
  counters: { splitRetries: number }
): Promise<{
  fatalAuthError: boolean;
  timedOut: boolean;
  acceptedEnvelopes: Array<SqsEnvelope<VendorBatchItem> & { receiptHandle?: string }>;
  poisonEnvelopes: Array<{
    envelope: SqsEnvelope<VendorBatchItem> & { receiptHandle?: string };
    reason: string;
  }>;
  lastHttpStatus: number;
  errorMessage?: string;
}> {
  if (items.length === 0) {
    return {
      fatalAuthError: false,
      timedOut: false,
      acceptedEnvelopes: [],
      poisonEnvelopes: [],
      lastHttpStatus: 200,
    };
  }

  const resp = await sendBatchToExternalVendor(
    batchId,
    items.map((m) => m.body)
  );

  if (resp.httpStatus === 401 || resp.httpStatus === 403) {
    return {
      fatalAuthError: true,
      timedOut: false,
      acceptedEnvelopes: [],
      poisonEnvelopes: [],
      lastHttpStatus: resp.httpStatus,
      errorMessage: resp.message,
    };
  }

  if (resp.httpStatus === 429 && items.length > 1) {
    counters.splitRetries += 1;
    const mid = Math.ceil(items.length / 2);
    const left = await deliverChunkWithSplitRetry(batchId, items.slice(0, mid), counters);
    if (left.fatalAuthError || left.timedOut) return left;
    const right = await deliverChunkWithSplitRetry(batchId, items.slice(mid), counters);
    return {
      fatalAuthError: right.fatalAuthError,
      timedOut: right.timedOut,
      acceptedEnvelopes: [...left.acceptedEnvelopes, ...right.acceptedEnvelopes],
      poisonEnvelopes: [...left.poisonEnvelopes, ...right.poisonEnvelopes],
      lastHttpStatus: right.lastHttpStatus,
      errorMessage: right.errorMessage || left.errorMessage,
    };
  }

  if (resp.httpStatus === 502 || resp.httpStatus === 504) {
    return {
      fatalAuthError: false,
      timedOut: true,
      acceptedEnvelopes: [],
      poisonEnvelopes: [],
      lastHttpStatus: resp.httpStatus,
      errorMessage: resp.message,
    };
  }

  const rejectedTrackingSet = new Set(resp.rejected.map((r) => `${r.item.trackingId}:${r.item.updatedAt}`));
  const acceptedEnvelopes: Array<SqsEnvelope<VendorBatchItem> & { receiptHandle?: string }> = [];
  const poisonEnvelopes: Array<{
    envelope: SqsEnvelope<VendorBatchItem> & { receiptHandle?: string };
    reason: string;
  }> = [];

  for (const env of items) {
    const key = `${env.body.trackingId}:${env.body.updatedAt}`;
    const rej = resp.rejected.find((r) => `${r.item.trackingId}:${r.item.updatedAt}` === key);
    if (rej || rejectedTrackingSet.has(key)) {
      poisonEnvelopes.push({
        envelope: env,
        reason: rej?.reason || 'POISON_RECORD_DLQ',
      });
    } else {
      acceptedEnvelopes.push(env);
    }
  }

  return {
    fatalAuthError: false,
    timedOut: false,
    acceptedEnvelopes,
    poisonEnvelopes,
    lastHttpStatus: resp.httpStatus,
    errorMessage: poisonEnvelopes.length > 0 ? resp.message : undefined,
  };
}

export async function runVendorSyncBatch(): Promise<{
  batchId: string;
  syncStatus: string;
  recordCount: number;
  acceptedCount: number;
  failedCount: number;
  splitRetryCount: number;
  errorDetail: string | null;
}> {
  const batchId = crypto.randomUUID();
  nextScheduledRunAt = new Date(Date.now() + TWO_HOURS_MS).toISOString();

  if (syncPaused) {
    return {
      batchId,
      syncStatus: 'PAUSED',
      recordCount: 0,
      acceptedCount: 0,
      failedCount: 0,
      splitRetryCount: 0,
      errorDetail: 'Vendor Sync Service is paused due to earlier 401 VENDOR_AUTH_ERROR.',
    };
  }

  const messages = await receiveMessages<VendorBatchItem>('vendor-sync-queue', 25);
  if (messages.length === 0) {
    return {
      batchId,
      syncStatus: 'COMPLETED',
      recordCount: 0,
      acceptedCount: 0,
      failedCount: 0,
      splitRetryCount: 0,
      errorDetail: 'No pending vendor tracking updates in vendor-sync-queue.',
    };
  }

  const counters = { splitRetries: 0 };
  const result = await deliverChunkWithSplitRetry(batchId, messages, counters);

  if (result.fatalAuthError) {
    syncPaused = true;
    pushAlert('CRITICAL', 'VENDOR_AUTH_ERROR', result.errorMessage || 'Vendor returned 401/403');
    await dbQuery(
      `INSERT INTO vendor_sync_log (
        batch_id, sync_status, record_count, accepted_count, failed_count,
        split_retry_count, http_status, batch_payload, error_detail, started_at, completed_at
      ) VALUES ($1, 'VENDOR_AUTH_ERROR', $2, 0, $2, $3, $4, $5::jsonb, $6, NOW(), NOW())`,
      [
        batchId,
        messages.length,
        counters.splitRetries,
        result.lastHttpStatus,
        JSON.stringify(messages.map((m) => m.body)),
        result.errorMessage || '401 VENDOR_AUTH_ERROR — batch paused and IT alerted.',
      ],
      'vendor_sync'
    );

    return {
      batchId,
      syncStatus: 'VENDOR_AUTH_ERROR',
      recordCount: messages.length,
      acceptedCount: 0,
      failedCount: messages.length,
      splitRetryCount: counters.splitRetries,
      errorDetail: result.errorMessage || '401 VENDOR_AUTH_ERROR',
    };
  }

  if (result.timedOut) {
    let movedToDlqCount = 0;
    for (const msg of messages) {
      if (msg.receiveCount >= 3) {
        await moveMessageToDlq(
          'vendor-sync-queue',
          msg.messageId,
          'VENDOR_TIMEOUT after 3 SQS retries'
        );
        await dbQuery(
          `INSERT INTO vendor_sync_dlq_items (
            last_batch_id, tracking_id, attempted_status, receive_count,
            failure_code, failure_reason, raw_message
          ) VALUES ($1, $2, $3, $4, 'VENDOR_TIMEOUT', $5, $6::jsonb)`,
          [
            batchId,
            msg.body.trackingId,
            msg.body.status,
            msg.receiveCount,
            'External Vendor Portal returned HTTP 504 on 3 consecutive attempts.',
            JSON.stringify(msg.body),
          ],
          'vendor_sync'
        ).catch(() => undefined);
        movedToDlqCount += 1;
      }
    }

    const detail =
      movedToDlqCount > 0
        ? `HTTP 504 timeout: ${movedToDlqCount} message(s) exceeded 3 SQS retries and moved to vendor-sync-dlq (CloudWatch alerted).`
        : `HTTP 504 timeout: messages remain in vendor-sync-queue for SQS retry (${messages[0].receiveCount}/3).`;

    pushAlert(movedToDlqCount > 0 ? 'CRITICAL' : 'WARNING', 'VENDOR_TIMEOUT', detail);

    await dbQuery(
      `INSERT INTO vendor_sync_log (
        batch_id, sync_status, record_count, accepted_count, failed_count,
        split_retry_count, http_status, batch_payload, error_detail, started_at, completed_at
      ) VALUES ($1, 'VENDOR_TIMEOUT', $2, 0, $2, $3, 504, $4::jsonb, $5, NOW(), NOW())`,
      [
        batchId,
        messages.length,
        counters.splitRetries,
        JSON.stringify(messages.map((m) => m.body)),
        detail,
      ],
      'vendor_sync'
    );

    return {
      batchId,
      syncStatus: 'VENDOR_TIMEOUT',
      recordCount: messages.length,
      acceptedCount: 0,
      failedCount: messages.length,
      splitRetryCount: counters.splitRetries,
      errorDetail: detail,
    };
  }

  for (const env of result.acceptedEnvelopes) {
    await ackMessage('vendor-sync-queue', env.messageId, env.receiptHandle);
  }

  const syncStatus = result.poisonEnvelopes.length > 0 ? 'PARTIAL_FAILURE' : 'COMPLETED';
  const errorDetail =
    result.poisonEnvelopes.length > 0
      ? `Isolated ${result.poisonEnvelopes.length} poison record(s) to vendor-sync-dlq while ${result.acceptedEnvelopes.length} valid parcels synced.`
      : counters.splitRetries > 0
      ? `Recovered from HTTP 429 rate limit using ${counters.splitRetries} automatic batch split(s).`
      : null;

  await dbQuery(
    `INSERT INTO vendor_sync_log (
      batch_id, sync_status, record_count, accepted_count, failed_count,
      split_retry_count, http_status, batch_payload, error_detail, started_at, completed_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, NOW(), NOW())`,
    [
      batchId,
      syncStatus,
      messages.length,
      result.acceptedEnvelopes.length,
      result.poisonEnvelopes.length,
      counters.splitRetries,
      result.lastHttpStatus,
      JSON.stringify(messages.map((m) => m.body)),
      errorDetail,
    ],
    'vendor_sync'
  );

  for (const poison of result.poisonEnvelopes) {
    await moveMessageToDlq('vendor-sync-queue', poison.envelope.messageId, poison.reason);
    await dbQuery(
      `INSERT INTO vendor_sync_dlq_items (
        last_batch_id, tracking_id, attempted_status, receive_count,
        failure_code, failure_reason, raw_message
      ) VALUES ($1, $2, $3, $4, 'POISON_RECORD_DLQ', $5, $6::jsonb)`,
      [
        batchId,
        poison.envelope.body.trackingId,
        poison.envelope.body.status,
        poison.envelope.receiveCount,
        poison.reason,
        JSON.stringify(poison.envelope.body),
      ],
      'vendor_sync'
    );
    pushAlert(
      'WARNING',
      'POISON_RECORD_DLQ',
      `Quarantined ${poison.envelope.body.trackingId} to vendor-sync-dlq so valid parcels kept syncing.`
    );
  }

  return {
    batchId,
    syncStatus,
    recordCount: messages.length,
    acceptedCount: result.acceptedEnvelopes.length,
    failedCount: result.poisonEnvelopes.length,
    splitRetryCount: counters.splitRetries,
    errorDetail,
  };
}

export const vendorSyncRouter = express.Router();

vendorSyncRouter.get('/status', async (_req: Request, res: Response) => {
  const [logsRes, dlqRes] = await Promise.all([
    dbQuery(`SELECT * FROM vendor_sync_log ORDER BY started_at DESC LIMIT 20`, [], 'vendor_sync'),
    dbQuery(
      `SELECT * FROM vendor_sync_dlq_items ORDER BY resolved ASC, quarantined_at DESC LIMIT 20`,
      [],
      'vendor_sync'
    ),
  ]);

  res.json({
    mode: getVendorMockMode(),
    syncPaused,
    nextScheduledRunAt,
    cloudWatchAlerts,
    logs: logsRes.rows,
    dlqItems: dlqRes.rows,
  });
});

vendorSyncRouter.post('/run', async (_req: Request, res: Response) => {
  const result = await runVendorSyncBatch();
  res.json(result);
});

vendorSyncRouter.post('/mode', (req: Request, res: Response) => {
  const mode = req.body?.mode as VendorMockMode;
  const validModes: VendorMockMode[] = [
    'HEALTHY',
    'AUTH_ERROR',
    'RATE_LIMITED',
    'TIMEOUT',
    'POISON_RECORD',
  ];
  if (!validModes.includes(mode)) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'Invalid vendor mock mode.' });
    return;
  }

  setVendorMockMode(mode);
  if (req.body?.resumeSync || mode === 'HEALTHY') {
    syncPaused = false;
  }

  res.json({
    mode: getVendorMockMode(),
    syncPaused,
  });
});

vendorSyncRouter.post('/inject-poison', async (_req: Request, res: Response) => {
  const poisonId = `SBX-BAD-${Math.floor(100 + Math.random() * 899)}`;
  const envelope = await enqueueMessage('vendor-sync-queue', {
    trackingId: poisonId,
    vendorId: 'UNKNOWN-3PL',
    vendorOrderRef: null,
    status: 'DELIVERED',
    updatedAt: new Date().toISOString(),
  });
  res.status(202).json({
    message: `Injected poison record ${poisonId} into vendor-sync-queue.`,
    envelope,
  });
});

vendorSyncRouter.post('/dlq/:dlqItemId/replay', async (req: Request, res: Response) => {
  const dlqRes = await dbQuery<{
    dlq_item_id: string;
    tracking_id: string;
    attempted_status: string;
    raw_message: VendorBatchItem;
  }>(
    `SELECT dlq_item_id, tracking_id, attempted_status, raw_message
     FROM vendor_sync_dlq_items WHERE dlq_item_id = $1`,
    [req.params.dlqItemId],
    'vendor_sync'
  );

  const item = dlqRes.rows[0];
  if (!item) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'DLQ record not found.' });
    return;
  }

  const fixedTracking = item.tracking_id.startsWith('SBX-BAD-')
    ? item.tracking_id.replace('SBX-BAD-', 'SBX-JKT-')
    : item.tracking_id;

  const repairedPayload: VendorBatchItem = {
    trackingId: fixedTracking,
    vendorId: item.raw_message?.vendorId || 'TOKOPEDIA-3PL',
    vendorOrderRef: item.raw_message?.vendorOrderRef || `FIXED-${Date.now().toString().slice(-6)}`,
    status: item.attempted_status === 'UNKNOWN' ? 'DELIVERED' : item.attempted_status,
    updatedAt: new Date().toISOString(),
  };

  await enqueueMessage('vendor-sync-queue', repairedPayload);
  await dbQuery(
    `UPDATE vendor_sync_dlq_items SET resolved = TRUE, resolved_at = NOW() WHERE dlq_item_id = $1`,
    [req.params.dlqItemId],
    'vendor_sync'
  );

  res.json({
    message: `Repaired ${item.tracking_id} -> ${fixedTracking} and re-queued to vendor-sync-queue.`,
    repairedPayload,
  });
});

export function startVendorSyncScheduler(): void {
  if (vendorTimer) return;
  vendorTimer = setInterval(() => {
    void runVendorSyncBatch();
  }, TWO_HOURS_MS);
}
