import express, { Request, Response } from 'express';
import { z } from 'zod';
import { dbQuery } from '../config/db.js';
import { ackMessage, enqueueMessage, receiveMessages } from '../config/sqsAdapter.js';
import { uploadPodPhoto } from '../config/s3Adapter.js';
import { AuthenticatedRequest, requireAuth } from './userAccess.service.js';
import { applyScanToShipment, ScanShipmentUpdate } from './shipmentTracking.service.js';

const inFlightScanIds = new Set<string>();
let workerTimer: NodeJS.Timeout | null = null;
let workerRunning = false;

const postScanSchema = z.object({
  scanId: z.string().uuid('scanId must be a valid UUID'),
  trackingId: z.string().min(4).max(48),
  eventType: z.enum([
    'CREATED',
    'ARRIVED_AT_DC',
    'SORTED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'DELIVERY_FAILED',
  ]),
  siteOrRoute: z.string().min(2).max(80),
  operatorId: z.string().uuid().optional(),
  occurredAt: z.string().min(10),
  podPhotoDataUrl: z.string().optional(),
  generateDemoPod: z.boolean().optional(),
  recipientSignoff: z.string().max(120).optional(),
  scanNotes: z.string().max(300).optional(),
  wasOfflineQueued: z.boolean().optional(),
});

export const scansRouter = express.Router();

// Contract 1: POST /api/scans (Parcel Scan Service, Sync HTTPS to SQS)
scansRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = postScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'INVALID_PAYLOAD',
      message: 'Missing or invalid scan fields.',
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const trackingId = data.trackingId.trim().toUpperCase();

  // Duplicate scanId protection (both in-flight SQS and committed RDS)
  if (inFlightScanIds.has(data.scanId)) {
    res.status(409).json({
      error: 'DUPLICATE_SCAN',
      scanId: data.scanId,
      trackingId,
      message: 'Scan already buffered/processed. Safe to clear from device offline queue.',
    });
    return;
  }

  const existing = await dbQuery<{ scan_id: string }>(
    `SELECT scan_id FROM parcel_scans WHERE scan_id = $1`,
    [data.scanId],
    'parcel_scan'
  );
  if (existing.rowCount > 0) {
    res.status(409).json({
      error: 'DUPLICATE_SCAN',
      scanId: data.scanId,
      trackingId,
      message: 'ScanId already committed to RDS parcel_scans. Safe to clear from offline queue.',
    });
    return;
  }

  let podPhotoKey: string | null = null;
  let podPhotoUrl: string | null = null;

  if (data.podPhotoDataUrl || data.generateDemoPod) {
    try {
      const uploaded = await uploadPodPhoto({
        trackingId,
        dataUrl: data.podPhotoDataUrl,
        recipientSignoff: data.recipientSignoff,
        siteOrRoute: data.siteOrRoute,
        deviceCode: req.auth?.deviceCode || 'BYOD-MOBILE',
      });
      podPhotoKey = uploaded.objectKey;
      podPhotoUrl = uploaded.signedUrl;
    } catch (err: any) {
      res.status(400).json({
        error: 'INVALID_PAYLOAD',
        message: err?.message || 'Invalid Proof-of-Delivery photo upload.',
      });
      return;
    }
  }

  const receivedAt = new Date().toISOString();
  const messagePayload: ScanShipmentUpdate & {
    deviceId: string | null;
    wasOfflineQueued: boolean;
  } = {
    scanId: data.scanId,
    trackingId,
    eventType: data.eventType,
    siteOrRoute: data.siteOrRoute,
    operatorId: req.auth!.userId,
    operatorName: req.auth!.fullName,
    deviceId: req.auth!.deviceId,
    podPhotoKey,
    podPhotoUrl,
    recipientSignoff: data.recipientSignoff || null,
    scanNotes: data.scanNotes || null,
    wasOfflineQueued: Boolean(data.wasOfflineQueued),
    occurredAt: data.occurredAt,
  };

  try {
    inFlightScanIds.add(data.scanId);
    await enqueueMessage('scan-upload-queue', messagePayload);
  } catch {
    inFlightScanIds.delete(data.scanId);
    res.status(503).json({
      error: 'SERVICE_UNAVAILABLE',
      scanId: data.scanId,
      message: 'SQS scan-upload-queue unavailable — keep scan in device offline queue and retry.',
    });
    return;
  }

  res.status(202).json({
    status: 'ACCEPTED',
    scanId: data.scanId,
    trackingId,
    receivedAt,
    podPhotoUrl,
  });
});

scansRouter.get('/', async (_req: Request, res: Response) => {
  const result = await dbQuery(
    `SELECT * FROM parcel_scans ORDER BY received_at DESC LIMIT 50`,
    [],
    'parcel_scan'
  );
  res.json({ scans: result.rows });
});

export async function processScanQueueOnce(): Promise<number> {
  if (workerRunning) return 0;
  workerRunning = true;
  let processed = 0;

  try {
    const messages = await receiveMessages<
      ScanShipmentUpdate & { deviceId: string | null; wasOfflineQueued: boolean }
    >('scan-upload-queue', 15);

    for (const msg of messages) {
      const p = msg.body;
      try {
        await dbQuery(
          `INSERT INTO parcel_scans (
            scan_id, tracking_id, event_type, site_or_route, operator_id, operator_name,
            device_id, pod_photo_key, recipient_signoff, scan_notes, was_offline_queued,
            occurred_at, received_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11,
            $12::timestamptz, NOW()
          ) ON CONFLICT (scan_id) DO NOTHING`,
          [
            p.scanId,
            p.trackingId,
            p.eventType,
            p.siteOrRoute,
            p.operatorId,
            p.operatorName,
            p.deviceId,
            p.podPhotoKey || null,
            p.recipientSignoff || null,
            p.scanNotes || null,
            Boolean(p.wasOfflineQueued),
            p.occurredAt,
          ],
          'parcel_scan'
        );

        await applyScanToShipment(p);
        await ackMessage('scan-upload-queue', msg.messageId, msg.receiptHandle);
        inFlightScanIds.delete(p.scanId);
        processed += 1;
      } catch (err) {
        console.error('[ScanUploadWorker] Error processing scan message:', err);
      }
    }
  } finally {
    workerRunning = false;
  }
  return processed;
}

export function startScanUploadWorker(): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void processScanQueueOnce();
  }, 1500);
}
