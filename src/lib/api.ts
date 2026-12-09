export type AppTab = 'portal' | 'cs' | 'admin' | 'scanner' | 'driver' | 'soa';

export interface UserSession {
  token: string;
  user: {
    userId: string;
    email: string;
    fullName: string;
    role: 'ADMIN' | 'CS_AGENT' | 'WAREHOUSE_OP' | 'DRIVER';
    assignedZone: string;
    mfaEnabled: boolean;
    mfaVerified: boolean;
  };
  device: {
    deviceId: string;
    deviceCode: string;
    deviceName: string;
    deviceType: string;
    deviceStatus: 'ACTIVE' | 'REVOKED';
    revokedReason?: string | null;
  } | null;
}

export interface ShipmentRecord {
  tracking_id: string;
  vendor_id: string;
  vendor_order_ref: string;
  sender_name: string;
  sender_origin: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  destination_zone: string;
  service_tier: 'SAME_DAY' | 'NEXT_DAY' | 'REGULAR';
  weight_kg: string | number;
  current_status:
    | 'CREATED'
    | 'ARRIVED_AT_DC'
    | 'SORTED'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'DELIVERY_FAILED';
  current_site_or_route: string;
  assigned_driver_id: string | null;
  assigned_driver_name: string | null;
  pod_photo_key: string | null;
  pod_photo_url: string | null;
  recipient_signoff: string | null;
  delivery_notes: string | null;
  estimated_delivery_at: string;
  delivered_at: string | null;
  last_event_at: string;
  updated_at: string;
  created_at: string;
}

export interface ScanRecord {
  scan_id: string;
  tracking_id: string;
  event_type: string;
  site_or_route: string;
  operator_name: string;
  pod_photo_key: string | null;
  recipient_signoff: string | null;
  scan_notes: string | null;
  was_offline_queued: boolean;
  occurred_at: string;
  received_at: string;
}

export interface ApiResponse<T = any> {
  ok: boolean;
  status: number;
  data: T;
  sqlHeader?: string | null;
}

const SESSION_PREFIX = 'swiftbox_session_';

export function getSavedSession(slot: 'admin' | 'scanner' | 'driver'): UserSession | null {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${slot}`);
    return raw ? (JSON.parse(raw) as UserSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(slot: 'admin' | 'scanner' | 'driver', session: UserSession): void {
  localStorage.setItem(`${SESSION_PREFIX}${slot}`, JSON.stringify(session));
}

export function clearSession(slot: 'admin' | 'scanner' | 'driver'): void {
  localStorage.removeItem(`${SESSION_PREFIX}${slot}`);
}

export async function apiFetch<T = any>(
  url: string,
  options: {
    method?: string;
    body?: any;
    token?: string;
  } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = { message: res.statusText };
  }

  return {
    ok: res.ok,
    status: res.status,
    data,
    sqlHeader: res.headers.get('X-PostgREST-SQL'),
  };
}

export async function switchDemoPersona(
  slot: 'admin' | 'scanner' | 'driver',
  email: string,
  deviceCode?: string
): Promise<UserSession> {
  const res = await apiFetch<UserSession>('/api/auth/demo-persona', {
    method: 'POST',
    body: { email, deviceCode },
  });
  if (!res.ok) {
    throw new Error((res.data as any)?.message || 'Unable to load demo persona');
  }
  saveSession(slot, res.data);
  return res.data;
}
