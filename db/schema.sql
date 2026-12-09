-- =============================================================================
-- SwiftBox Logistics — PostgreSQL 16 SOA Schema (Jakarta ap-southeast-3)
-- Enforces Strict Single-Service Table Ownership (No Cross-Service Table Writes)
-- =============================================================================

-- 1. Create Isolated SOA Service Roles & PostgREST API Roles (Idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_user_access') THEN
    CREATE ROLE svc_user_access NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_parcel_scan') THEN
    CREATE ROLE svc_parcel_scan NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_shipment_tracking') THEN
    CREATE ROLE svc_shipment_tracking NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_vendor_sync') THEN
    CREATE ROLE svc_vendor_sync NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'web_anon') THEN
    CREATE ROLE web_anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'cs_portal_reader') THEN
    CREATE ROLE cs_portal_reader NOLOGIN;
  END IF;
END
$$;

-- =============================================================================
-- SERVICE 4: USER ACCESS SERVICE (Security Lead — Sole Writer: users, users_devices)
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(160) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('ADMIN', 'CS_AGENT', 'WAREHOUSE_OP', 'DRIVER')),
  assigned_zone VARCHAR(64) NOT NULL,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret VARCHAR(64),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users_devices (
  device_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_code VARCHAR(64) UNIQUE NOT NULL,
  device_name VARCHAR(120) NOT NULL,
  device_type VARCHAR(32) NOT NULL CHECK (device_type IN ('WAREHOUSE_SCANNER', 'DRIVER_PHONE', 'ADMIN_LAPTOP')),
  os_version VARCHAR(64) NOT NULL DEFAULT 'Android 14 / Chrome Mobile',
  device_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (device_status IN ('ACTIVE', 'REVOKED')),
  revoked_reason TEXT,
  last_ip VARCHAR(64) DEFAULT '10.24.8.14',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_devices_user_status
  ON users_devices (user_id, device_status);

-- =============================================================================
-- SERVICE 1: PARCEL SCAN SERVICE (Backend Lead — Sole Writer: parcel_scans)
-- =============================================================================

CREATE TABLE IF NOT EXISTS parcel_scans (
  scan_id UUID PRIMARY KEY,
  tracking_id VARCHAR(48) NOT NULL,
  event_type VARCHAR(32) NOT NULL CHECK (
    event_type IN ('CREATED', 'ARRIVED_AT_DC', 'SORTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED')
  ),
  site_or_route VARCHAR(80) NOT NULL,
  operator_id UUID NOT NULL,
  operator_name VARCHAR(120),
  device_id UUID,
  pod_photo_key VARCHAR(255),
  recipient_signoff VARCHAR(120),
  scan_notes TEXT,
  was_offline_queued BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_parcel_scans_tracking_time
  ON parcel_scans (tracking_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_parcel_scans_received
  ON parcel_scans (received_at DESC);

-- =============================================================================
-- SERVICE 2: SHIPMENT TRACKING SERVICE (Database Lead — Sole Writer: shipments)
-- =============================================================================

CREATE TABLE IF NOT EXISTS shipments (
  tracking_id VARCHAR(48) PRIMARY KEY,
  vendor_id VARCHAR(48) NOT NULL DEFAULT 'TOKOPEDIA-3PL',
  vendor_order_ref VARCHAR(64) NOT NULL,
  sender_name VARCHAR(120) NOT NULL,
  sender_origin VARCHAR(80) NOT NULL,
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(40) NOT NULL,
  recipient_address TEXT NOT NULL,
  destination_zone VARCHAR(64) NOT NULL,
  service_tier VARCHAR(32) NOT NULL DEFAULT 'SAME_DAY' CHECK (
    service_tier IN ('SAME_DAY', 'NEXT_DAY', 'REGULAR')
  ),
  weight_kg NUMERIC(6, 2) NOT NULL DEFAULT 1.00,
  current_status VARCHAR(32) NOT NULL DEFAULT 'CREATED' CHECK (
    current_status IN ('CREATED', 'ARRIVED_AT_DC', 'SORTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED')
  ),
  current_site_or_route VARCHAR(80) NOT NULL,
  assigned_driver_id UUID,
  assigned_driver_name VARCHAR(120),
  last_scan_id UUID,
  pod_photo_key VARCHAR(255),
  pod_photo_url TEXT,
  recipient_signoff VARCHAR(120),
  delivery_notes TEXT,
  estimated_delivery_at TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  last_event_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipments_status_route
  ON shipments (current_status, current_site_or_route);

CREATE INDEX IF NOT EXISTS idx_shipments_driver
  ON shipments (assigned_driver_id, current_status);

CREATE INDEX IF NOT EXISTS idx_shipments_updated
  ON shipments (updated_at DESC);

-- =============================================================================
-- SERVICE 3: VENDOR SYNC SERVICE (AWS Cloud Lead — Sole Writer: vendor_sync_log)
-- =============================================================================

CREATE TABLE IF NOT EXISTS vendor_sync_log (
  batch_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sync_status VARCHAR(32) NOT NULL CHECK (
    sync_status IN ('COMPLETED', 'PARTIAL_FAILURE', 'VENDOR_AUTH_ERROR', 'VENDOR_RATE_LIMITED', 'VENDOR_TIMEOUT', 'PAUSED')
  ),
  record_count INTEGER NOT NULL DEFAULT 0,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  split_retry_count INTEGER NOT NULL DEFAULT 0,
  http_status INTEGER,
  batch_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_detail TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_sync_log_started
  ON vendor_sync_log (started_at DESC);

CREATE TABLE IF NOT EXISTS vendor_sync_dlq_items (
  dlq_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  last_batch_id UUID REFERENCES vendor_sync_log(batch_id) ON DELETE SET NULL,
  tracking_id VARCHAR(48) NOT NULL,
  attempted_status VARCHAR(32) NOT NULL,
  receive_count INTEGER NOT NULL DEFAULT 3,
  failure_code VARCHAR(48) NOT NULL,
  failure_reason TEXT NOT NULL,
  raw_message JSONB NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMPTZ,
  quarantined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_sync_dlq_unresolved
  ON vendor_sync_dlq_items (resolved, quarantined_at DESC);

-- =============================================================================
-- STRICT SOA DATABASE PRIVILEGE ISOLATION (No Cross-Service Table Edits)
-- =============================================================================

GRANT SELECT, INSERT, UPDATE ON users, users_devices TO svc_user_access;
GRANT SELECT, INSERT ON parcel_scans TO svc_parcel_scan;
GRANT SELECT, INSERT, UPDATE ON shipments TO svc_shipment_tracking;
GRANT SELECT, INSERT, UPDATE ON vendor_sync_log, vendor_sync_dlq_items TO svc_vendor_sync;
