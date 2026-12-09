export type VendorMockMode =
  | 'HEALTHY'
  | 'AUTH_ERROR'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'POISON_RECORD';

export interface VendorBatchItem {
  trackingId: string;
  vendorId?: string;
  vendorOrderRef?: string | null;
  status: string;
  updatedAt: string;
}

export interface VendorPortalResponse {
  httpStatus: number;
  code: string;
  accepted: VendorBatchItem[];
  rejected: Array<{ item: VendorBatchItem; reason: string }>;
  message: string;
}

let currentVendorMode: VendorMockMode = 'HEALTHY';

export function getVendorMockMode(): VendorMockMode {
  return currentVendorMode;
}

export function setVendorMockMode(mode: VendorMockMode): void {
  currentVendorMode = mode;
}

/**
 * Simulates the External Vendor Portal receiving 2-hour batch tracking updates.
 * Used to demonstrate all 4 Contract 2 failure rules in SwiftBox's SOA Design.
 */
export async function sendBatchToExternalVendor(
  _batchId: string,
  updates: VendorBatchItem[]
): Promise<VendorPortalResponse> {
  if (currentVendorMode === 'AUTH_ERROR') {
    return {
      httpStatus: 401,
      code: 'VENDOR_AUTH_ERROR',
      accepted: [],
      rejected: [],
      message: 'External Vendor API key expired or rejected (HTTP 401). Pause batch and alert IT.',
    };
  }

  if (currentVendorMode === 'RATE_LIMITED' && updates.length > 2) {
    return {
      httpStatus: 429,
      code: 'VENDOR_RATE_LIMITED',
      accepted: [],
      rejected: [],
      message: `Batch of ${updates.length} exceeded vendor rate limit (max 2 per request). Split batch and retry.`,
    };
  }

  if (currentVendorMode === 'TIMEOUT') {
    return {
      httpStatus: 504,
      code: 'VENDOR_TIMEOUT',
      accepted: [],
      rejected: [],
      message: 'External Vendor Portal gateway timed out (HTTP 504). SQS retries up to 3 times before DLQ.',
    };
  }

  const accepted: VendorBatchItem[] = [];
  const rejected: Array<{ item: VendorBatchItem; reason: string }> = [];

  for (const item of updates) {
    const isPoison =
      item.trackingId.startsWith('SBX-BAD-') ||
      !item.vendorOrderRef ||
      item.status === 'UNKNOWN';

    if (isPoison) {
      rejected.push({
        item,
        reason: 'POISON_RECORD_DLQ: Malformed trackingId or missing vendorOrderRef rejected by vendor schema.',
      });
    } else {
      accepted.push(item);
    }
  }

  if (rejected.length > 0) {
    return {
      httpStatus: 207,
      code: 'PARTIAL_POISON_ISOLATED',
      accepted,
      rejected,
      message: `Vendor accepted ${accepted.length} valid updates and rejected ${rejected.length} poison record(s).`,
    };
  }

  return {
    httpStatus: 200,
    code: 'COMPLETED',
    accepted,
    rejected: [],
    message: `Vendor acknowledged all ${accepted.length} tracking updates.`,
  };
}
