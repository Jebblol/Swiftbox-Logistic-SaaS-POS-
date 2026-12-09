-- =============================================================================
-- SwiftBox Logistics — Realistic Jakarta Operations Seed Data
-- Pre-populates DC-A (North Jakarta), DC-B (Bekasi), BYOD Drivers, Admin/CS
-- accounts, live shipments, scan timelines, PoD photo, and 2H Vendor Sync logs.
-- Default demo password for all staff accounts: swiftbox123
-- =============================================================================

-- Password hash below corresponds to bcrypt('swiftbox123', 10)
INSERT INTO users (user_id, email, full_name, password_hash, role, assigned_zone, mfa_enabled, mfa_secret)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'admin@swiftbox.co.id', 'Nadia Kusuma (Ops Lead)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'ADMIN', 'HQ-JAKARTA-SELATAN', TRUE, 'JBSWY3DPEHPK3PXP'),
  ('11111111-1111-4111-8111-111111111102', 'cs.rina@swiftbox.co.id', 'Rina Permata (CS Desk)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'CS_AGENT', 'HQ-JAKARTA-SELATAN', FALSE, NULL),
  ('11111111-1111-4111-8111-111111111103', 'dc.andi@swiftbox.co.id', 'Andi Pratama (DC-A Scanner)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'WAREHOUSE_OP', 'DC-A-SUNTER', FALSE, NULL),
  ('11111111-1111-4111-8111-111111111104', 'dc.sari@swiftbox.co.id', 'Sari Wulandari (DC-B Scanner)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'WAREHOUSE_OP', 'DC-B-BEKASI', FALSE, NULL),
  ('11111111-1111-4111-8111-111111111105', 'driver.budi@swiftbox.co.id', 'Budi Santoso (Courier JKT-04)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'DRIVER', 'ROUTE-JKT-04', FALSE, NULL),
  ('11111111-1111-4111-8111-111111111106', 'driver.dimas@swiftbox.co.id', 'Dimas Hidayat (Courier JKT-07)', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'DRIVER', 'ROUTE-JKT-07', FALSE, NULL)
ON CONFLICT (email) DO NOTHING;

-- Registered Warehouse Scanners, BYOD Driver Phones & Admin Laptops (including 1 revoked lost phone)
INSERT INTO users_devices (device_id, user_id, device_code, device_name, device_type, os_version, device_status, revoked_reason, last_seen_at, revoked_at)
VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'LPT-ADM-01', 'Nadia ThinkPad T14s (HQ Laptop #1)', 'ADMIN_LAPTOP', 'Ubuntu 24.04 / Chrome 134', 'ACTIVE', NULL, NOW() - INTERVAL '4 minutes', NULL),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'LPT-CS-03', 'Rina Latitude 5440 (CS Laptop #3)', 'ADMIN_LAPTOP', 'Windows 11 / Edge 134', 'ACTIVE', NULL, NOW() - INTERVAL '12 minutes', NULL),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111103', 'SCN-DCA-01', 'Zebra TC52 Handheld #1 (DC-A Sunter)', 'WAREHOUSE_SCANNER', 'Android 13 Industrial', 'ACTIVE', NULL, NOW() - INTERVAL '2 minutes', NULL),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111104', 'SCN-DCB-02', 'Zebra TC52 Handheld #2 (DC-B Bekasi)', 'WAREHOUSE_SCANNER', 'Android 13 Industrial', 'ACTIVE', NULL, NOW() - INTERVAL '9 minutes', NULL),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111105', 'BYOD-DRV-105', 'Budi Xiaomi Redmi Note 13 (BYOD)', 'DRIVER_PHONE', 'Android 14 / SwiftBox PWA', 'ACTIVE', NULL, NOW() - INTERVAL '3 minutes', NULL),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111106', 'BYOD-DRV-108', 'Dimas Samsung Galaxy A54 (BYOD)', 'DRIVER_PHONE', 'Android 14 / SwiftBox PWA', 'ACTIVE', NULL, NOW() - INTERVAL '18 minutes', NULL),
  ('22222222-2222-4222-8222-222222222299', '11111111-1111-4111-8111-111111111105', 'BYOD-DRV-OLD', 'Budi Old Realme C55 (Reported Lost)', 'DRIVER_PHONE', 'Android 13 / SwiftBox PWA', 'REVOKED', 'Lost phone at Sudirman station — revoked by Security Lead', NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days')
ON CONFLICT (device_code) DO NOTHING;

-- Seed Realistic Greater Jakarta Shipments (Owned by Shipment Tracking Service)
INSERT INTO shipments (
  tracking_id, vendor_id, vendor_order_ref, sender_name, sender_origin,
  recipient_name, recipient_phone, recipient_address, destination_zone,
  service_tier, weight_kg, current_status, current_site_or_route,
  assigned_driver_id, assigned_driver_name, last_scan_id,
  pod_photo_key, pod_photo_url, recipient_signoff, delivery_notes,
  estimated_delivery_at, delivered_at, last_event_at, updated_at, created_at
)
VALUES
  (
    'SBX-JKT-260101', 'TOKOPEDIA-3PL', 'TKP-9948201',
    'iBox Official Store', 'Kelapa Gading Hub',
    'Hendra Wijaya', '+62 812-8890-4412', 'Jl. Senopati No. 48, Kebayoran Baru, Jakarta Selatan', 'South Jakarta',
    'SAME_DAY', 1.40, 'DELIVERED', 'ROUTE-JKT-04',
    '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '33333333-3333-4333-8333-333333333303',
    'pod/SBX-JKT-260101-doorstep.svg', '/storage/swiftbox-pod-photos/SBX-JKT-260101-doorstep.svg', 'Hendra W. (Reception)', 'Handed directly to recipient at front lobby.',
    NOW() - INTERVAL '1 hour', NOW() - INTERVAL '42 minutes', NOW() - INTERVAL '42 minutes', NOW() - INTERVAL '42 minutes', NOW() - INTERVAL '6 hours'
  ),
  (
    'SBX-JKT-260102', 'SHOPEE-EXPRESS-PARTNER', 'SHP-7731904',
    'Kopi Kenangan Roastery', 'Sunter Industrial',
    'Ayu Lestari', '+62 813-2201-7789', 'Menara BCA Lt. 22, Jl. M.H. Thamrin No. 1, Jakarta Pusat', 'Central Jakarta',
    'SAME_DAY', 2.85, 'OUT_FOR_DELIVERY', 'ROUTE-JKT-04',
    '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '33333333-3333-4333-8333-333333333305',
    NULL, NULL, NULL, 'Call recipient on arrival at mailroom.',
    NOW() + INTERVAL '2 hours', NULL, NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '5 hours'
  ),
  (
    'SBX-JKT-260103', 'BLIBLI-BES', 'BLI-5501928',
    'Gramedia Matraman', 'East Jakarta',
    'Fajar Nugroho', '+62 811-9044-3310', 'Cluster Emerald Blok C4/12, Summarecon Bekasi', 'Bekasi',
    'NEXT_DAY', 3.20, 'ARRIVED_AT_DC', 'DC-B-BEKASI',
    '11111111-1111-4111-8111-111111111106', 'Dimas Hidayat (Courier JKT-07)', '33333333-3333-4333-8333-333333333306',
    NULL, NULL, NULL, NULL,
    NOW() + INTERVAL '5 hours', NULL, NOW() - INTERVAL '18 minutes', NOW() - INTERVAL '18 minutes', NOW() - INTERVAL '4 hours'
  ),
  (
    'SBX-JKT-260104', 'TOKOPEDIA-3PL', 'TKP-9948519',
    'Uniqlo Grand Indonesia', 'Central Jakarta',
    'Clarissa Tan', '+62 818-7712-0093', 'Apartemen Taman Anggrek Tower 3 #18B, Jakarta Barat', 'West Jakarta',
    'SAME_DAY', 0.95, 'OUT_FOR_DELIVERY', 'ROUTE-JKT-04',
    '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '33333333-3333-4333-8333-333333333308',
    NULL, NULL, NULL, 'Leave with concierge if in meeting.',
    NOW() + INTERVAL '90 minutes', NULL, NOW() - INTERVAL '14 minutes', NOW() - INTERVAL '14 minutes', NOW() - INTERVAL '4 hours'
  ),
  (
    'SBX-JKT-260105', 'LAZADA-3PL', 'LZD-4429100',
    'Guardian Pharmacy Warehouse', 'Cakung DC',
    'Dr. Bambang Sutrisno', '+62 816-8011-5521', 'RS Pondok Indah Poli 2, Jl. Metro Duta Kav. UE, Jakarta Selatan', 'South Jakarta',
    'SAME_DAY', 1.15, 'ARRIVED_AT_DC', 'DC-A-SUNTER',
    '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '33333333-3333-4333-8333-333333333309',
    NULL, NULL, NULL, 'Temperature-sensitive medical supplies.',
    NOW() + INTERVAL '3 hours', NULL, NOW() - INTERVAL '11 minutes', NOW() - INTERVAL '11 minutes', NOW() - INTERVAL '3 hours'
  ),
  (
    'SBX-JKT-260106', 'SHOPEE-EXPRESS-PARTNER', 'SHP-7732190',
    'Sociolla Beauty Hub', 'Tangerang',
    'Maya Putri', '+62 812-3398-6120', 'Jl. Kemang Raya No. 15B (Kantor Tutup), Jakarta Selatan', 'South Jakarta',
    'REGULAR', 0.60, 'DELIVERY_FAILED', 'ROUTE-JKT-07',
    '11111111-1111-4111-8111-111111111106', 'Dimas Hidayat (Courier JKT-07)', '33333333-3333-4333-8333-333333333310',
    NULL, NULL, NULL, 'Office gate locked; scheduled re-attempt tomorrow morning.',
    NOW() - INTERVAL '30 minutes', NULL, NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '7 hours'
  ),
  (
    'SBX-JKT-260107', 'TOKOPEDIA-3PL', 'TKP-9948890',
    'Logitech Official ID', 'Mangga Dua',
    'Kevin Pratama', '+62 857-1102-8834', 'Jl. Boulevard Raya Blok QJ-3, Kelapa Gading, Jakarta Utara', 'North Jakarta',
    'NEXT_DAY', 1.75, 'CREATED', 'DC-A-SUNTER',
    '11111111-1111-4111-8111-111111111106', 'Dimas Hidayat (Courier JKT-07)', NULL,
    NULL, NULL, NULL, 'Awaiting intake barcode scan at DC-A Sunter.',
    NOW() + INTERVAL '8 hours', NULL, NOW() - INTERVAL '50 minutes', NOW() - INTERVAL '50 minutes', NOW() - INTERVAL '50 minutes'
  )
ON CONFLICT (tracking_id) DO NOTHING;

-- Seed Parcel Scan Audit Log (Owned by Parcel Scan Service)
INSERT INTO parcel_scans (
  scan_id, tracking_id, event_type, site_or_route, operator_id, operator_name,
  device_id, pod_photo_key, recipient_signoff, scan_notes, was_offline_queued, occurred_at, received_at
)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'SBX-JKT-260101', 'ARRIVED_AT_DC', 'DC-A-SUNTER', '11111111-1111-4111-8111-111111111103', 'Andi Pratama (DC-A Scanner)', '22222222-2222-4222-8222-222222222203', NULL, NULL, 'Inbound cage #A04 unloaded', FALSE, NOW() - INTERVAL '5 hours', NOW() - INTERVAL '5 hours'),
  ('33333333-3333-4333-8333-333333333302', 'SBX-JKT-260101', 'OUT_FOR_DELIVERY', 'ROUTE-JKT-04', '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '22222222-2222-4222-8222-222222222205', NULL, NULL, 'Loaded into van B-9421-SBA', FALSE, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '2 hours'),
  ('33333333-3333-4333-8333-333333333303', 'SBX-JKT-260101', 'DELIVERED', 'ROUTE-JKT-04', '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '22222222-2222-4222-8222-222222222205', 'pod/SBX-JKT-260101-doorstep.svg', 'Hendra W. (Reception)', 'Handed directly to recipient at front lobby.', TRUE, NOW() - INTERVAL '45 minutes', NOW() - INTERVAL '42 minutes'),
  ('33333333-3333-4333-8333-333333333304', 'SBX-JKT-260102', 'ARRIVED_AT_DC', 'DC-A-SUNTER', '11111111-1111-4111-8111-111111111103', 'Andi Pratama (DC-A Scanner)', '22222222-2222-4222-8222-222222222203', NULL, NULL, 'Scanned during brief Wi-Fi drop, auto-synced on reconnect', TRUE, NOW() - INTERVAL '4 hours', NOW() - INTERVAL '3 hours 58 minutes'),
  ('33333333-3333-4333-8333-333333333305', 'SBX-JKT-260102', 'OUT_FOR_DELIVERY', 'ROUTE-JKT-04', '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '22222222-2222-4222-8222-222222222205', NULL, NULL, 'En route via Sudirman corridor', FALSE, NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '25 minutes'),
  ('33333333-3333-4333-8333-333333333306', 'SBX-JKT-260103', 'ARRIVED_AT_DC', 'DC-B-BEKASI', '11111111-1111-4111-8111-111111111104', 'Sari Wulandari (DC-B Scanner)', '22222222-2222-4222-8222-222222222204', NULL, NULL, 'Cross-docked at Bekasi East gate', FALSE, NOW() - INTERVAL '18 minutes', NOW() - INTERVAL '18 minutes'),
  ('33333333-3333-4333-8333-333333333307', 'SBX-JKT-260104', 'ARRIVED_AT_DC', 'DC-A-SUNTER', '11111111-1111-4111-8111-111111111103', 'Andi Pratama (DC-A Scanner)', '22222222-2222-4222-8222-222222222203', NULL, NULL, 'Sorted to West Jakarta chute', FALSE, NOW() - INTERVAL '3 hours', NOW() - INTERVAL '3 hours'),
  ('33333333-3333-4333-8333-333333333308', 'SBX-JKT-260104', 'OUT_FOR_DELIVERY', 'ROUTE-JKT-04', '11111111-1111-4111-8111-111111111105', 'Budi Santoso (Courier JKT-04)', '22222222-2222-4222-8222-222222222205', NULL, NULL, 'Dispatched on afternoon wave', FALSE, NOW() - INTERVAL '14 minutes', NOW() - INTERVAL '14 minutes'),
  ('33333333-3333-4333-8333-333333333309', 'SBX-JKT-260105', 'ARRIVED_AT_DC', 'DC-A-SUNTER', '11111111-1111-4111-8111-111111111103', 'Andi Pratama (DC-A Scanner)', '22222222-2222-4222-8222-222222222203', NULL, NULL, 'Priority cold-pouch bay', FALSE, NOW() - INTERVAL '11 minutes', NOW() - INTERVAL '11 minutes'),
  ('33333333-3333-4333-8333-333333333310', 'SBX-JKT-260106', 'DELIVERY_FAILED', 'ROUTE-JKT-07', '11111111-1111-4111-8111-111111111106', 'Dimas Hidayat (Courier JKT-07)', '22222222-2222-4222-8222-222222222206', NULL, NULL, 'Office gate locked; customer requested morning redelivery', FALSE, NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '35 minutes')
ON CONFLICT (scan_id) DO NOTHING;

-- Seed Historical 2-Hour Vendor Sync Batches (Owned by Vendor Sync Service)
INSERT INTO vendor_sync_log (
  batch_id, sync_status, record_count, accepted_count, failed_count, split_retry_count,
  http_status, batch_payload, error_detail, started_at, completed_at
)
VALUES
  (
    '44444444-4444-4444-8444-444444444401', 'COMPLETED', 18, 18, 0, 0, 200,
    '[{"trackingId":"SBX-JKT-260101","status":"ARRIVED_AT_DC"},{"trackingId":"SBX-JKT-260102","status":"ARRIVED_AT_DC"}]'::jsonb,
    NULL, NOW() - INTERVAL '4 hours', NOW() - INTERVAL '4 hours' + INTERVAL '2 seconds'
  ),
  (
    '44444444-4444-4444-8444-444444444402', 'PARTIAL_FAILURE', 12, 11, 1, 1, 207,
    '[{"trackingId":"SBX-JKT-260101","status":"DELIVERED"},{"trackingId":"SBX-BAD-POISON99","status":"UNKNOWN"}]'::jsonb,
    '1 malformed vendor reference isolated to vendor-sync-dlq (POISON_RECORD_DLQ); 11 valid parcels synced after 429 batch split.',
    NOW() - INTERVAL '2 hours', NOW() - INTERVAL '2 hours' + INTERVAL '4 seconds'
  )
ON CONFLICT (batch_id) DO NOTHING;

INSERT INTO vendor_sync_dlq_items (
  dlq_item_id, last_batch_id, tracking_id, attempted_status, receive_count,
  failure_code, failure_reason, raw_message, resolved, quarantined_at
)
VALUES
  (
    '55555555-5555-4555-8555-555555555501', '44444444-4444-4444-8444-444444444402',
    'SBX-BAD-POISON99', 'DELIVERED', 3, 'POISON_RECORD_DLQ',
    'External Vendor rejected missing vendor_order_ref; isolated to DLQ so remaining 11 updates succeeded.',
    '{"trackingId":"SBX-BAD-POISON99","status":"DELIVERED","vendorOrderRef":null}'::jsonb,
    FALSE, NOW() - INTERVAL '2 hours'
  )
ON CONFLICT (dlq_item_id) DO NOTHING;
