import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import { z } from 'zod';
import { dbQuery } from '../config/db.js';
import { enqueueMessage } from '../config/sqsAdapter.js';
import { uploadPodPhoto } from '../config/s3Adapter.js';
import { AuthenticatedRequest, requireAuth, requireRole } from './userAccess.service.js';

export interface ScanShipmentUpdate {
  scanId: string;
  trackingId: string;
  eventType: 'CREATED' | 'ARRIVED_AT_DC' | 'SORTED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'DELIVERY_FAILED';
  siteOrRoute: string;
  operatorId: string;
  operatorName: string;
  podPhotoKey?: string | null;
  podPhotoUrl?: string | null;
  recipientSignoff?: string | null;
  scanNotes?: string | null;
  occurredAt: string;
}

/**
 * Called asynchronously by Parcel Scan Service's SQS worker (ScanUploadWorker).
 * Sole writer to RDS `shipments` + enqueues outbound status update into `vendor-sync-queue`.
 * Enforces out-of-order timestamp protection so delayed offline warehouse scans never
 * overwrite a newer DELIVERED status.
 */
export async function applyScanToShipment(scan: ScanShipmentUpdate): Promise<void> {
  const existingRes = await dbQuery<{
    tracking_id: string;
    vendor_id: string;
    vendor_order_ref: string;
    current_status: string;
    last_event_at: string;
  }>(
    `SELECT tracking_id, vendor_id, vendor_order_ref, current_status, last_event_at
     FROM shipments WHERE UPPER(tracking_id) = UPPER($1)`,
    [scan.trackingId],
    'shipment_tracking'
  );

  const existing = existingRes.rows[0];
  if (!existing) {
    // Auto-create placeholder shipment if scanned from barcode not pre-dispatched
    const newTracking = scan.trackingId.toUpperCase();
    await dbQuery(
      `INSERT INTO shipments (
        tracking_id, vendor_id, vendor_order_ref, sender_name, sender_origin,
        recipient_name, recipient_phone, recipient_address, destination_zone,
        service_tier, weight_kg, current_status, current_site_or_route,
        last_scan_id, pod_photo_key, pod_photo_url, recipient_signoff, delivery_notes,
        estimated_delivery_at, delivered_at, last_event_at, updated_at
      ) VALUES (
        $1, 'DIRECT-WALKIN', $2, 'SwiftBox Intake Desk', $3,
        'Pending Recipient Sync', '+62 811-0000-0000', 'Greater Jakarta Hub Intake', 'Central Jakarta',
        'SAME_DAY', 1.00, $4, $3,
        $5, $6, $7, $8, $9,
        NOW() + INTERVAL '6 hours', CASE WHEN $11::boolean THEN $10::timestamptz ELSE NULL END, $10::timestamptz, NOW()
      ) ON CONFLICT (tracking_id) DO NOTHING`,
      [
        newTracking,
        `ORD-${newTracking.slice(-6)}`,
        scan.siteOrRoute,
        scan.eventType,
        scan.scanId,
        scan.podPhotoKey || null,
        scan.podPhotoUrl || null,
        scan.recipientSignoff || null,
        scan.scanNotes || null,
        scan.occurredAt,
        scan.eventType === 'DELIVERED',
      ],
      'shipment_tracking'
    );

    await enqueueMessage('vendor-sync-queue', {
      trackingId: newTracking,
      vendorId: 'DIRECT-WALKIN',
      vendorOrderRef: `ORD-${newTracking.slice(-6)}`,
      status: scan.eventType,
      updatedAt: new Date().toISOString(),
    }).catch(() => undefined);
    return;
  }

  const incomingTime = new Date(scan.occurredAt).getTime();
  const currentLastTime = new Date(existing.last_event_at).getTime();
  const shouldUpdateState =
    existing.current_status === 'CREATED' ||
    Number.isNaN(currentLastTime) ||
    incomingTime >= currentLastTime;

  if (shouldUpdateState) {
    await dbQuery(
      `UPDATE shipments
       SET current_status = $2,
           current_site_or_route = $3,
           last_scan_id = $4,
           pod_photo_key = COALESCE($5, pod_photo_key),
           pod_photo_url = COALESCE($6, pod_photo_url),
           recipient_signoff = COALESCE($7, recipient_signoff),
           delivery_notes = COALESCE($8, delivery_notes),
           delivered_at = CASE WHEN $10::boolean THEN COALESCE(delivered_at, $9::timestamptz) ELSE delivered_at END,
           last_event_at = $9::timestamptz,
           updated_at = NOW()
       WHERE tracking_id = $1`,
      [
        existing.tracking_id,
        scan.eventType,
        scan.siteOrRoute,
        scan.scanId,
        scan.podPhotoKey || null,
        scan.podPhotoUrl || null,
        scan.recipientSignoff || null,
        scan.scanNotes || null,
        scan.occurredAt,
        scan.eventType === 'DELIVERED',
      ],
      'shipment_tracking'
    );
  }

  await enqueueMessage('vendor-sync-queue', {
    trackingId: existing.tracking_id,
    vendorId: existing.vendor_id,
    vendorOrderRef: existing.vendor_order_ref,
    status: scan.eventType,
    updatedAt: new Date().toISOString(),
  }).catch(() => undefined);
}

const createShipmentSchema = z.object({
  vendorId: z.string().min(2).max(48).default('TOKOPEDIA-3PL'),
  vendorOrderRef: z.string().min(2).max(64).optional(),
  senderName: z.string().min(2).max(120),
  senderOrigin: z.string().min(2).max(80).default('Jakarta Central Hub'),
  recipientName: z.string().min(2).max(120),
  recipientPhone: z.string().min(6).max(40),
  recipientAddress: z.string().min(5).max(300),
  destinationZone: z.string().min(2).max(64).default('South Jakarta'),
  serviceTier: z.enum(['SAME_DAY', 'NEXT_DAY', 'REGULAR']).default('SAME_DAY'),
  weightKg: z.coerce.number().min(0.1).max(100).default(1.2),
  assignedDriverId: z.string().uuid().optional(),
  deliveryNotes: z.string().max(300).optional(),
});

const podUploadSchema = z.object({
  dataUrl: z.string().optional(),
  recipientSignoff: z.string().max(120).optional(),
  siteOrRoute: z.string().max(80).optional(),
});

export const shipmentsRouter = express.Router();

shipmentsRouter.get('/', async (req: Request, res: Response) => {
  const { status, zone, driverId, q } = req.query as Record<string, string | undefined>;
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status && status !== 'ALL') {
    params.push(status);
    conditions.push(`current_status = $${params.length}`);
  }
  if (zone && zone !== 'ALL') {
    params.push(zone);
    conditions.push(`destination_zone = $${params.length}`);
  }
  if (driverId) {
    params.push(driverId);
    conditions.push(`assigned_driver_id = $${params.length}`);
  }
  if (q && q.trim()) {
    params.push(`%${q.trim()}%`);
    conditions.push(
      `(tracking_id ILIKE $${params.length} OR recipient_name ILIKE $${params.length} OR sender_name ILIKE $${params.length} OR vendor_order_ref ILIKE $${params.length})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await dbQuery(
    `SELECT * FROM shipments ${whereClause} ORDER BY updated_at DESC LIMIT 100`,
    params,
    'shipment_tracking'
  );

  res.json({ shipments: result.rows, total: result.rows.length });
});

// Sync HTTP API: Admin/CS checks live parcel status (<1 second SLA)
shipmentsRouter.get('/:trackingId', async (req: Request, res: Response) => {
  const started = performance.now();
  const trackingId = req.params.trackingId.trim().toUpperCase();

  const shipmentRes = await dbQuery(
    `SELECT * FROM shipments WHERE UPPER(tracking_id) = $1`,
    [trackingId],
    'shipment_tracking'
  );

  const shipment = shipmentRes.rows[0];
  if (!shipment) {
    const elapsed = Number((performance.now() - started).toFixed(2));
    res.status(404).json({
      error: 'NOT_FOUND',
      trackingId,
      lookupLatencyMs: elapsed,
      message: `Parcel "${trackingId}" was not found in SwiftBox RDS shipments.`,
    });
    return;
  }

  const scansRes = await dbQuery(
    `SELECT scan_id, tracking_id, event_type, site_or_route, operator_name,
            pod_photo_key, recipient_signoff, scan_notes, was_offline_queued,
            occurred_at, received_at
     FROM parcel_scans
     WHERE UPPER(tracking_id) = $1
     ORDER BY occurred_at DESC`,
    [trackingId],
    'shipment_tracking'
  );

  const lookupLatencyMs = Number((performance.now() - started).toFixed(2));
  res.json({
    shipment,
    scans: scansRes.rows,
    lookupLatencyMs,
    slaTargetMs: 1000,
    s3Bucket: process.env.S3_POD_BUCKET || 'swiftbox-pod-photos',
  });
});

// Replaces Spreadsheet Dispatch — Admin/CS or WaterBoat Booking Form creates shipment
shipmentsRouter.post('/', async (req: Request, res: Response) => {
  const parsed = createShipmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const suffix = String(Math.floor(260200 + Math.random() * 739000));
  const trackingId = `SBX-JKT-${suffix}`;
  const vendorOrderRef =
    data.vendorOrderRef?.trim() || `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  let driverId = data.assignedDriverId || '11111111-1111-4111-8111-111111111105';
  let driverName = 'Budi Santoso (Courier JKT-04)';
  const drvRes = await dbQuery<{ user_id: string; full_name: string }>(
    `SELECT user_id, full_name FROM users WHERE user_id = $1`,
    [driverId],
    'shipment_tracking'
  );
  if (drvRes.rows[0]) {
    driverName = drvRes.rows[0].full_name;
  }

  const hubSite = data.destinationZone === 'Bekasi' ? 'DC-B-BEKASI' : 'DC-A-SUNTER';
  const etaHours = data.serviceTier === 'SAME_DAY' ? 5 : data.serviceTier === 'NEXT_DAY' ? 24 : 48;

  const inserted = await dbQuery(
    `INSERT INTO shipments (
      tracking_id, vendor_id, vendor_order_ref, sender_name, sender_origin,
      recipient_name, recipient_phone, recipient_address, destination_zone,
      service_tier, weight_kg, current_status, current_site_or_route,
      assigned_driver_id, assigned_driver_name, delivery_notes,
      estimated_delivery_at, last_event_at, updated_at, created_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, $11, 'CREATED', $12,
      $13, $14, $15,
      NOW() + ($16 || ' hours')::interval, NOW(), NOW(), NOW()
    ) RETURNING *`,
    [
      trackingId,
      data.vendorId,
      vendorOrderRef,
      data.senderName,
      data.senderOrigin,
      data.recipientName,
      data.recipientPhone,
      data.recipientAddress,
      data.destinationZone,
      data.serviceTier,
      data.weightKg,
      hubSite,
      driverId,
      driverName,
      data.deliveryNotes || 'Dispatched via SwiftBox Portal',
      String(etaHours),
    ],
    'shipment_tracking'
  );

  res.status(201).json({
    shipment: inserted.rows[0],
    message: `Shipment ${trackingId} dispatched and awaiting scan at ${hubSite}.`,
  });
});

shipmentsRouter.post(
  '/:trackingId/pod-photo',
  requireAuth,
  requireRole('DRIVER', 'ADMIN'),
  async (req: AuthenticatedRequest, res: Response) => {
    const trackingId = req.params.trackingId.trim().toUpperCase();
    const parsed = podUploadSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }

    const uploaded = await uploadPodPhoto({
      trackingId,
      dataUrl: parsed.data.dataUrl,
      recipientSignoff: parsed.data.recipientSignoff,
      siteOrRoute: parsed.data.siteOrRoute || req.auth?.assignedZone,
      deviceCode: req.auth?.deviceCode || 'BYOD-MOBILE',
    });

    const updated = await dbQuery(
      `UPDATE shipments
       SET pod_photo_key = $2,
           pod_photo_url = $3,
           recipient_signoff = COALESCE($4, recipient_signoff),
           updated_at = NOW()
       WHERE UPPER(tracking_id) = $1
       RETURNING *`,
      [trackingId, uploaded.objectKey, uploaded.signedUrl, parsed.data.recipientSignoff || null],
      'shipment_tracking'
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'NOT_FOUND', message: `Shipment ${trackingId} not found.` });
      return;
    }

    res.json({
      ...uploaded,
      shipment: updated.rows[0],
    });
  }
);
