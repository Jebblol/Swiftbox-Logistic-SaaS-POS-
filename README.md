# SwiftBox Logistics — Cloud Technology SOA Demo (`demo/swiftbox-waterboat`)

> **Branch Isolation Guarantee:** All demo UI & application code lives exclusively on the local git branch `demo/swiftbox-waterboat`. The `main` branch remains clean at the baseline commit and no remote/GitHub repository is pushed or modified.

## Quick Start (Zero-Setup Local Demo)

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

- **Database**: Runs genuine PostgreSQL 16 SQL (`db/schema.sql`, `db/postgrest.sql`, `db/seed.sql`) via embedded **PGlite** when `DATABASE_URL` is unset, or connects directly to **Amazon RDS PostgreSQL 16** / Docker Postgres when `DATABASE_URL` is provided.
- **PostgREST SQL**: Built-in `/api/postgrest/*` gateway exposes the `api.*` read views and SQL RPCs (`api.track_parcel`, `api.ops_kpi_summary`), plus `docker-compose.yml` + `postgrest.conf` for running the official `postgrest/postgrest` container.

## 2-Minute Guided Demo Walkthrough

Use the floating **"Guided 2-Min Demo Tour"** widget in the bottom-right corner or switch tabs in the top bar:

1. **Brand Portal (WaterBoat-Themed SwiftBox UI)**:
   - Track `SBX-JKT-260101` in the hero widget (`<1s` lookup + S3 Proof-of-Delivery photo).
   - Submit **Book & Dispatch a Shipment** to create a live parcel in PostgreSQL.
2. **App 1 — Warehouse Scanner (`DC-A` / `DC-B`)**:
   - Click **Drop Wi-Fi**, scan a parcel (saved in browser `localStorage` with UUID `scanId`), then click **Reconnect Wi-Fi** (`202 Accepted`), then click **Test Duplicate Retry (`409 DUPLICATE_SCAN`)**.
3. **App 2 — Driver Mobile BYOD App**:
   - Tap **Deliver + Upload S3 PoD Photo** for `SBX-JKT-260102`, then switch persona to **Budi · Lost Realme C55** to trigger instant `401 UNAUTHORIZED`.
4. **App 3 — Admin & CS Web Portal**:
   - Open **Staff MFA & Lost-Phone Revocation**, verify Admin MFA (`290270`), and revoke/restore any device.
5. **SQS, 2-Hour Vendor Sync & PostgREST Explorer**:
   - Inject a poison record, trigger the 2-hour batch, repair & replay from `vendor-sync-dlq`, and execute live PostgREST queries.

## Docker Compose (PostgreSQL 16 + Official PostgREST + App)

```bash
docker compose up --build
```
