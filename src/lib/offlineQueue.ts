import { apiFetch } from './api';

export interface OfflineScanItem {
  scanId: string;
  trackingId: string;
  eventType:
    | 'CREATED'
    | 'ARRIVED_AT_DC'
    | 'SORTED'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'DELIVERY_FAILED';
  siteOrRoute: string;
  occurredAt: string;
  podPhotoDataUrl?: string;
  generateDemoPod?: boolean;
  recipientSignoff?: string;
  scanNotes?: string;
  wasOfflineQueued: boolean;
  attempts: number;
  lastError?: string;
}

export interface SyncItemResult {
  scanId: string;
  trackingId: string;
  httpStatus: number;
  outcome: 'ACCEPTED_202' | 'DUPLICATE_409_CLEARED' | 'UNAUTHORIZED_401' | 'RETRY_LATER_503' | 'ERROR';
  message: string;
}

export function loadOfflineQueue(storageKey: string): OfflineScanItem[] {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as OfflineScanItem[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(storageKey: string, items: OfflineScanItem[]): void {
  localStorage.setItem(storageKey, JSON.stringify(items));
}

export function createScanUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function flushOfflineQueue(
  storageKey: string,
  token: string
): Promise<{ remaining: OfflineScanItem[]; results: SyncItemResult[] }> {
  const queue = loadOfflineQueue(storageKey);
  const remaining: OfflineScanItem[] = [];
  const results: SyncItemResult[] = [];

  for (const item of queue) {
    const resp = await apiFetch('/api/scans', {
      method: 'POST',
      token,
      body: {
        scanId: item.scanId,
        trackingId: item.trackingId,
        eventType: item.eventType,
        siteOrRoute: item.siteOrRoute,
        occurredAt: item.occurredAt,
        podPhotoDataUrl: item.podPhotoDataUrl,
        generateDemoPod: item.generateDemoPod,
        recipientSignoff: item.recipientSignoff,
        scanNotes: item.scanNotes,
        wasOfflineQueued: item.wasOfflineQueued,
      },
    });

    if (resp.status === 202) {
      results.push({
        scanId: item.scanId,
        trackingId: item.trackingId,
        httpStatus: 202,
        outcome: 'ACCEPTED_202',
        message: 'Buffered in SQS scan-upload-queue (202 Accepted).',
      });
    } else if (resp.status === 409) {
      results.push({
        scanId: item.scanId,
        trackingId: item.trackingId,
        httpStatus: 409,
        outcome: 'DUPLICATE_409_CLEARED',
        message: resp.data?.message || 'Duplicate scanId skipped (409) — cleared from device queue.',
      });
    } else if (resp.status === 401) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: `401 UNAUTHORIZED: ${resp.data?.message || 'Token/device revoked'}`,
      });
      results.push({
        scanId: item.scanId,
        trackingId: item.trackingId,
        httpStatus: 401,
        outcome: 'UNAUTHORIZED_401',
        message: resp.data?.message || '401 Unauthorized — device revoked or expired login.',
      });
    } else if (resp.status === 503) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: '503 SERVICE_UNAVAILABLE — kept safely in offline queue',
      });
      results.push({
        scanId: item.scanId,
        trackingId: item.trackingId,
        httpStatus: 503,
        outcome: 'RETRY_LATER_503',
        message: resp.data?.message || '503 Service Unavailable — kept in offline queue.',
      });
    } else {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: `${resp.status}: ${resp.data?.message || 'Error'}`,
      });
      results.push({
        scanId: item.scanId,
        trackingId: item.trackingId,
        httpStatus: resp.status,
        outcome: 'ERROR',
        message: resp.data?.message || `HTTP ${resp.status}`,
      });
    }
  }

  saveOfflineQueue(storageKey, remaining);
  return { remaining, results };
}
