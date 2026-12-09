import express, { Request, Response } from 'express';
import { dbQuery } from '../config/db.js';
import { requireAdminMfa, requireAuth } from '../services/userAccess.service.js';

/**
 * Built-in PostgREST Query Gateway (/api/postgrest/*).
 * Translates standard PostgREST query syntax (eq., neq., ilike., order=, limit=)
 * into parameterized PostgreSQL queries against the `api.*` views and RPCs
 * defined in db/postgrest.sql.
 *
 * When deployed via docker-compose.yml, the official `postgrest/postgrest`
 * server serves these exact same `api.*` views and RPC functions on port 3001.
 */
const ALLOWED_VIEWS: Record<string, { columns: string[]; defaultOrder: string }> = {
  live_shipments: {
    columns: [
      'tracking_id',
      'vendor_id',
      'vendor_order_ref',
      'sender_name',
      'sender_origin',
      'recipient_name',
      'destination_zone',
      'service_tier',
      'weight_kg',
      'current_status',
      'current_site_or_route',
      'assigned_driver_name',
      'has_pod_photo',
      'pod_photo_url',
      'recipient_signoff',
      'estimated_delivery_at',
      'delivered_at',
      'last_event_at',
      'updated_at',
      'sla_health',
    ],
    defaultOrder: 'updated_at DESC',
  },
  scan_timeline: {
    columns: [
      'scan_id',
      'tracking_id',
      'event_type',
      'site_or_route',
      'operator_name',
      'was_offline_queued',
      'recipient_signoff',
      'scan_notes',
      'occurred_at',
      'received_at',
      'sync_lag_seconds',
    ],
    defaultOrder: 'occurred_at DESC',
  },
  vendor_sync_batches: {
    columns: [
      'batch_id',
      'sync_status',
      'record_count',
      'accepted_count',
      'failed_count',
      'split_retry_count',
      'http_status',
      'error_detail',
      'started_at',
      'completed_at',
    ],
    defaultOrder: 'started_at DESC',
  },
  device_registry: {
    columns: [
      'device_id',
      'device_code',
      'device_name',
      'device_type',
      'os_version',
      'device_status',
      'revoked_reason',
      'last_seen_at',
      'revoked_at',
      'owner_name',
      'owner_email',
      'owner_role',
      'assigned_zone',
    ],
    defaultOrder: 'device_code ASC',
  },
  soa_table_ownership: {
    columns: [
      'table_name',
      'owning_service',
      'pg_role',
      'data_owner',
      'paired_cloud_resource',
    ],
    defaultOrder: 'table_name ASC',
  },
};

export const postgrestRouter = express.Router();

postgrestRouter.get(
  '/rpc/ops_kpi_summary',
  requireAuth,
  requireAdminMfa,
  async (_req: Request, res: Response) => {
    const sql = `SELECT api.ops_kpi_summary() AS summary`;
    const result = await dbQuery<{ summary: any }>(sql, [], 'postgrest_reader');
    res.setHeader('X-PostgREST-SQL', sql);
    res.json(result.rows[0]?.summary || {});
  }
);

postgrestRouter.post(
  '/rpc/ops_kpi_summary',
  requireAuth,
  requireAdminMfa,
  async (_req: Request, res: Response) => {
    const sql = `SELECT api.ops_kpi_summary() AS summary`;
    const result = await dbQuery<{ summary: any }>(sql, [], 'postgrest_reader');
    res.setHeader('X-PostgREST-SQL', sql);
    res.json(result.rows[0]?.summary || {});
  }
);

postgrestRouter.post('/rpc/track_parcel', async (req: Request, res: Response) => {
  const trackingId = String(req.body?.p_tracking_id || '').trim();
  if (!trackingId) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'p_tracking_id is required.' });
    return;
  }
  const sql = `SELECT * FROM api.track_parcel($1)`;
  const result = await dbQuery(sql, [trackingId], 'postgrest_reader');
  res.setHeader('X-PostgREST-SQL', sql);
  res.json(result.rows);
});

postgrestRouter.get('/rpc/track_parcel', async (req: Request, res: Response) => {
  const trackingId = String(req.query.p_tracking_id || '').trim();
  if (!trackingId) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'p_tracking_id query param is required.' });
    return;
  }
  const sql = `SELECT * FROM api.track_parcel($1)`;
  const result = await dbQuery(sql, [trackingId], 'postgrest_reader');
  res.setHeader('X-PostgREST-SQL', sql);
  res.json(result.rows);
});

postgrestRouter.get('/:view', requireAuth, requireAdminMfa, async (req: Request, res: Response) => {
  const view = req.params.view;
  const spec = ALLOWED_VIEWS[view];
  if (!spec) {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: `Unknown PostgREST view "${view}". Available views: ${Object.keys(ALLOWED_VIEWS).join(', ')}`,
    });
    return;
  }

  const whereParts: string[] = [];
  const params: unknown[] = [];

  for (const [key, rawVal] of Object.entries(req.query)) {
    if (key === 'order' || key === 'limit' || key === 'select') continue;
    if (!spec.columns.includes(key) || typeof rawVal !== 'string') continue;

    if (rawVal.startsWith('eq.')) {
      params.push(rawVal.slice(3));
      whereParts.push(`${key}::text = $${params.length}`);
    } else if (rawVal.startsWith('neq.')) {
      params.push(rawVal.slice(4));
      whereParts.push(`${key}::text <> $${params.length}`);
    } else if (rawVal.startsWith('ilike.')) {
      const pattern = rawVal.slice(6).replace(/\*/g, '%');
      params.push(pattern.includes('%') ? pattern : `%${pattern}%`);
      whereParts.push(`${key}::text ILIKE $${params.length}`);
    } else if (rawVal.startsWith('gt.')) {
      params.push(rawVal.slice(3));
      whereParts.push(`${key} > $${params.length}`);
    } else if (rawVal.startsWith('lt.')) {
      params.push(rawVal.slice(3));
      whereParts.push(`${key} < $${params.length}`);
    }
  }

  let selectCols = '*';
  if (typeof req.query.select === 'string' && req.query.select.trim()) {
    const requested = req.query.select
      .split(',')
      .map((s) => s.trim())
      .filter((col) => spec.columns.includes(col));
    if (requested.length > 0) {
      selectCols = requested.join(', ');
    }
  }

  let orderBy = spec.defaultOrder;
  if (typeof req.query.order === 'string') {
    const [col, dirRaw] = req.query.order.split('.');
    if (spec.columns.includes(col)) {
      const dir = dirRaw?.toLowerCase() === 'asc' ? 'ASC' : 'DESC';
      orderBy = `${col} ${dir}`;
    }
  }

  const limitNum = Math.min(Math.max(Number(req.query.limit || 25), 1), 100);
  const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
  const sql = `SELECT ${selectCols} FROM api.${view} ${whereSql} ORDER BY ${orderBy} LIMIT ${limitNum}`;

  const result = await dbQuery(sql, params, 'postgrest_reader');
  res.setHeader('X-PostgREST-SQL', sql);
  res.json({
    view: `api.${view}`,
    sql,
    count: result.rows.length,
    rows: result.rows,
  });
});
