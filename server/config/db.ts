import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export type SoaServiceOwner =
  | 'user_access'
  | 'parcel_scan'
  | 'shipment_tracking'
  | 'vendor_sync'
  | 'postgrest_reader'
  | 'system_bootstrap';

/**
 * Strict SOA Single-Service Table Ownership Map (matches Group 3 SOA PDF Section 2 & 5).
 * Prevents accidental cross-service table mutations in application code in addition
 * to the PostgreSQL role GRANT rules in db/schema.sql.
 */
const SOLE_WRITER_BY_TABLE: Record<string, SoaServiceOwner> = {
  users: 'user_access',
  users_devices: 'user_access',
  parcel_scans: 'parcel_scan',
  shipments: 'shipment_tracking',
  vendor_sync_log: 'vendor_sync',
  vendor_sync_dlq_items: 'vendor_sync',
};

export interface QueryResultRow {
  [column: string]: any;
}

export interface DbQueryResult<T = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

let pgPool: pg.Pool | null = null;
let pgliteInstance: PGlite | null = null;
let activeEngine: 'rds-postgresql' | 'pglite-postgresql-16' = 'pglite-postgresql-16';
let initialized = false;

function assertSoaWriteOwnership(sql: string, caller: SoaServiceOwner): void {
  if (caller === 'system_bootstrap') return;

  const normalized = sql.replace(/\s+/g, ' ').trim();
  const writeMatch = normalized.match(
    /^(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:public\.)?([a-zA-Z0-9_]+)/i
  );
  if (!writeMatch) return;

  const targetTable = writeMatch[1].toLowerCase();
  const allowedOwner = SOLE_WRITER_BY_TABLE[targetTable];

  if (allowedOwner && allowedOwner !== caller) {
    throw new Error(
      `SOA_OWNERSHIP_VIOLATION: Service "${caller}" attempted to write to table "${targetTable}", which is exclusively owned by "${allowedOwner}".`
    );
  }
}

export async function initDatabase(): Promise<{ engine: string; region: string }> {
  if (initialized) {
    return {
      engine: activeEngine,
      region: process.env.AWS_REGION || 'ap-southeast-3',
    };
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const rootDir = process.cwd();
  const schemaSql = fs.readFileSync(path.join(rootDir, 'db', 'schema.sql'), 'utf8');
  const postgrestSql = fs.readFileSync(path.join(rootDir, 'db', 'postgrest.sql'), 'utf8');
  const seedSql = fs.readFileSync(path.join(rootDir, 'db', 'seed.sql'), 'utf8');

  if (databaseUrl) {
    try {
      pgPool = new pg.Pool({
        connectionString: databaseUrl,
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        max: 10,
      });
      activeEngine = 'rds-postgresql';
      await pgPool.query(schemaSql);
      await pgPool.query(postgrestSql);
      await pgPool.query(seedSql);
    } catch (err) {
      console.warn(
        '[SwiftBox DB] External DATABASE_URL schema/connection mismatch; falling back to embedded PostgreSQL 16 (PGlite):',
        (err as Error).message
      );
      if (pgPool) {
        await pgPool.end().catch(() => undefined);
        pgPool = null;
      }
      const fallbackDir = process.env.NODE_ENV === 'production'
        ? '/tmp/.swiftbox-pgdata'
        : path.join(rootDir, '.swiftbox-pgdata');
      fs.mkdirSync(fallbackDir, { recursive: true });
      pgliteInstance = new PGlite(fallbackDir);
      activeEngine = 'pglite-postgresql-16';
      await pgliteInstance.exec(schemaSql);
      await pgliteInstance.exec(postgrestSql);
      await pgliteInstance.exec(seedSql);
    }
  } else {
    const dataDir = process.env.NODE_ENV === 'production'
      ? '/tmp/.swiftbox-pgdata'
      : path.join(rootDir, '.swiftbox-pgdata');
    fs.mkdirSync(dataDir, { recursive: true });
    pgliteInstance = new PGlite(dataDir);
    activeEngine = 'pglite-postgresql-16';
    await pgliteInstance.exec(schemaSql);
    await pgliteInstance.exec(postgrestSql);
    await pgliteInstance.exec(seedSql);
  }

  initialized = true;
  return {
    engine: activeEngine,
    region: process.env.AWS_REGION || 'ap-southeast-3',
  };
}

export async function dbQuery<T = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  caller: SoaServiceOwner
): Promise<DbQueryResult<T>> {
  assertSoaWriteOwnership(sql, caller);

  if (pgPool) {
    const res = await pgPool.query(sql, params);
    return {
      rows: res.rows as T[],
      rowCount: res.rowCount ?? res.rows.length,
    };
  }

  if (!pgliteInstance) {
    throw new Error('PostgreSQL engine has not been initialized yet.');
  }

  const res = await pgliteInstance.query<T>(sql, params);
  return {
    rows: res.rows,
    rowCount: res.affectedRows ?? res.rows.length,
  };
}

export function getDbInfo() {
  return {
    engine: activeEngine,
    mode: pgPool ? 'External PostgreSQL / Amazon RDS' : 'Embedded PostgreSQL 16 (PGlite)',
    region: process.env.AWS_REGION || 'ap-southeast-3',
    soleWriterMap: SOLE_WRITER_BY_TABLE,
  };
}
