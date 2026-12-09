-- =============================================================================
-- SwiftBox Logistics — PostgREST SQL Layer ('api' Schema, Read Views & RPCs)
-- Exposes clean RESTful read endpoints & SQL functions while protecting SOA
-- write paths (SQS buffering + S3 photo signing remain inside SOA services).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS api;

-- 1. Live Shipments Reporting View (GET /live_shipments?current_status=eq.OUT_FOR_DELIVERY)
CREATE OR REPLACE VIEW api.live_shipments AS
SELECT
  s.tracking_id,
  s.vendor_id,
  s.vendor_order_ref,
  s.sender_name,
  s.sender_origin,
  s.recipient_name,
  s.destination_zone,
  s.service_tier,
  s.weight_kg,
  s.current_status,
  s.current_site_or_route,
  s.assigned_driver_name,
  (s.pod_photo_url IS NOT NULL) AS has_pod_photo,
  s.pod_photo_url,
  s.recipient_signoff,
  s.estimated_delivery_at,
  s.delivered_at,
  s.last_event_at,
  s.updated_at,
  CASE
    WHEN s.current_status = 'DELIVERED' THEN 'SLA_MET'
    WHEN s.current_status = 'DELIVERY_FAILED' THEN 'EXCEPTION'
    WHEN s.estimated_delivery_at < NOW() THEN 'AT_RISK'
    ELSE 'ON_TRACK'
  END AS sla_health
FROM public.shipments s;

-- 2. Parcel Scan Audit Timeline View (GET /scan_timeline?tracking_id=eq.SBX-JKT-260101)
CREATE OR REPLACE VIEW api.scan_timeline AS
SELECT
  ps.scan_id,
  ps.tracking_id,
  ps.event_type,
  ps.site_or_route,
  ps.operator_name,
  ps.was_offline_queued,
  ps.recipient_signoff,
  ps.scan_notes,
  ps.occurred_at,
  ps.received_at,
  ROUND(EXTRACT(EPOCH FROM (ps.received_at - ps.occurred_at))::numeric, 1) AS sync_lag_seconds
FROM public.parcel_scans ps;

-- 3. Vendor Sync Batches View (GET /vendor_sync_batches?order=started_at.desc)
CREATE OR REPLACE VIEW api.vendor_sync_batches AS
SELECT
  v.batch_id,
  v.sync_status,
  v.record_count,
  v.accepted_count,
  v.failed_count,
  v.split_retry_count,
  v.http_status,
  v.error_detail,
  v.started_at,
  v.completed_at
FROM public.vendor_sync_log v;

-- 4. Security Device Fleet View (GET /device_registry?device_status=eq.ACTIVE)
CREATE OR REPLACE VIEW api.device_registry AS
SELECT
  d.device_id,
  d.device_code,
  d.device_name,
  d.device_type,
  d.os_version,
  d.device_status,
  d.revoked_reason,
  d.last_seen_at,
  d.revoked_at,
  u.full_name AS owner_name,
  u.email AS owner_email,
  u.role AS owner_role,
  u.assigned_zone
FROM public.users_devices d
JOIN public.users u ON u.user_id = d.user_id;

-- 5. Table Ownership Metadata View (For Database Lead Governance Reporting)
CREATE OR REPLACE VIEW api.soa_table_ownership AS
SELECT * FROM (
  VALUES
    ('parcel_scans', 'Parcel Scan Service', 'svc_parcel_scan', 'Backend Lead', 'SQS: scan-upload-queue'),
    ('shipments', 'Shipment Tracking Service', 'svc_shipment_tracking', 'Database Lead', 'S3: swiftbox-pod-photos'),
    ('vendor_sync_log', 'Vendor Sync Service', 'svc_vendor_sync', 'AWS Cloud Lead', 'SQS: vendor-sync-queue + DLQ'),
    ('vendor_sync_dlq_items', 'Vendor Sync Service', 'svc_vendor_sync', 'AWS Cloud Lead', 'SQS: vendor-sync-dlq'),
    ('users', 'User Access Service', 'svc_user_access', 'Security Lead', 'AWS IAM + JWT + Admin MFA'),
    ('users_devices', 'User Access Service', 'svc_user_access', 'Security Lead', 'Device Revocation Registry')
) AS t(table_name, owning_service, pg_role, data_owner, paired_cloud_resource);

-- 6. PostgREST Public RPC Function: POST /rpc/track_parcel { "p_tracking_id": "SBX-JKT-260101" }
CREATE OR REPLACE FUNCTION api.track_parcel(p_tracking_id TEXT)
RETURNS TABLE (
  tracking_id VARCHAR,
  current_status VARCHAR,
  current_site_or_route VARCHAR,
  destination_zone VARCHAR,
  estimated_delivery_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  has_pod_photo BOOLEAN,
  last_event_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    s.tracking_id,
    s.current_status,
    s.current_site_or_route,
    s.destination_zone,
    s.estimated_delivery_at,
    s.delivered_at,
    (s.pod_photo_url IS NOT NULL) AS has_pod_photo,
    s.last_event_at
  FROM public.shipments s
  WHERE UPPER(s.tracking_id) = UPPER(p_tracking_id);
$$;

-- 7. PostgREST Executive KPI RPC Function: POST /rpc/ops_kpi_summary
CREATE OR REPLACE FUNCTION api.ops_kpi_summary()
RETURNS JSONB
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    'total_shipments', (SELECT COUNT(*) FROM public.shipments),
    'delivered_count', (SELECT COUNT(*) FROM public.shipments WHERE current_status = 'DELIVERED'),
    'in_transit_count', (SELECT COUNT(*) FROM public.shipments WHERE current_status IN ('ARRIVED_AT_DC', 'SORTED', 'OUT_FOR_DELIVERY')),
    'exception_count', (SELECT COUNT(*) FROM public.shipments WHERE current_status = 'DELIVERY_FAILED'),
    'total_scans_logged', (SELECT COUNT(*) FROM public.parcel_scans),
    'offline_buffered_scans', (SELECT COUNT(*) FROM public.parcel_scans WHERE was_offline_queued = TRUE),
    'active_devices', (SELECT COUNT(*) FROM public.users_devices WHERE device_status = 'ACTIVE'),
    'revoked_devices', (SELECT COUNT(*) FROM public.users_devices WHERE device_status = 'REVOKED'),
    'unresolved_dlq_items', (SELECT COUNT(*) FROM public.vendor_sync_dlq_items WHERE resolved = FALSE),
    'daily_event_capacity_target', 2340
  );
$$;

-- 8. PostgREST Schema & Role Grants
GRANT USAGE ON SCHEMA api TO web_anon, cs_portal_reader;
GRANT EXECUTE ON FUNCTION api.track_parcel(TEXT) TO web_anon, cs_portal_reader;
GRANT EXECUTE ON FUNCTION api.ops_kpi_summary() TO cs_portal_reader;
GRANT SELECT ON
  api.live_shipments,
  api.scan_timeline,
  api.vendor_sync_batches,
  api.device_registry,
  api.soa_table_ownership
TO cs_portal_reader;
