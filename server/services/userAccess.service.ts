import express, { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { dbQuery } from '../config/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'swiftbox-jakarta-soa-dev-secret';

export type UserRole = 'ADMIN' | 'CS_AGENT' | 'WAREHOUSE_OP' | 'DRIVER';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  assignedZone: string;
  deviceId: string | null;
  deviceCode: string | null;
  mfaVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

interface TokenClaims {
  sub: string;
  email: string;
  role: UserRole;
  deviceId: string | null;
  mfaVerified: boolean;
}

function issueToken(claims: TokenClaims): string {
  return jwt.sign(claims, JWT_SECRET, { expiresIn: '12h' });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      code: 'MISSING_TOKEN',
      message: 'Missing Bearer authentication token from User Access Service.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as TokenClaims;
    const userRes = await dbQuery<{
      user_id: string;
      email: string;
      full_name: string;
      role: UserRole;
      assigned_zone: string;
      is_active: boolean;
    }>(
      `SELECT user_id, email, full_name, role, assigned_zone, is_active
       FROM users WHERE user_id = $1`,
      [decoded.sub],
      'user_access'
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        code: 'ACCOUNT_DISABLED',
        message: 'Staff account is inactive or no longer exists.',
      });
      return;
    }

    let deviceCode: string | null = null;
    if (decoded.deviceId) {
      const devRes = await dbQuery<{
        device_id: string;
        device_code: string;
        device_status: 'ACTIVE' | 'REVOKED';
        revoked_reason: string | null;
      }>(
        `SELECT device_id, device_code, device_status, revoked_reason
         FROM users_devices WHERE device_id = $1`,
        [decoded.deviceId],
        'user_access'
      );

      const device = devRes.rows[0];
      if (!device || device.device_status === 'REVOKED') {
        res.status(401).json({
          error: 'UNAUTHORIZED',
          code: 'DEVICE_REVOKED',
          deviceCode: device?.device_code || null,
          message:
            device?.revoked_reason ||
            'This device has been revoked by Security Lead. Re-authentication required.',
        });
        return;
      }

      deviceCode = device.device_code;
      await dbQuery(
        `UPDATE users_devices SET last_seen_at = NOW() WHERE device_id = $1`,
        [device.device_id],
        'user_access'
      );
    }

    req.auth = {
      userId: user.user_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      assignedZone: user.assigned_zone,
      deviceId: decoded.deviceId,
      deviceCode,
      mfaVerified: Boolean(decoded.mfaVerified),
    };
    next();
  } catch {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      code: 'INVALID_TOKEN',
      message: 'Expired or invalid Bearer token.',
    });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
      return;
    }
    if (!roles.includes(req.auth.role)) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: `Role ${req.auth.role} is not permitted for this action.`,
      });
      return;
    }
    next();
  };
}

export function requireAdminMfa(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Admin authentication required.',
    });
    return;
  }
  if (req.auth.role !== 'ADMIN' || !req.auth.mfaVerified) {
    res.status(403).json({
      error: 'ADMIN_MFA_REQUIRED',
      message: 'Admin credentials and 6-digit MFA verification are required to access SOA & PostgREST.',
    });
    return;
  }
  next();
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceCode: z.string().optional(),
});

const demoPersonaSchema = z.object({
  email: z.string().email(),
  deviceCode: z.string().optional(),
});

const mfaSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter a 6-digit MFA code'),
});

const revokeSchema = z.object({
  reason: z.string().min(3).max(200).optional(),
});

async function buildSessionPayload(user: any, deviceCode?: string) {
  let device: any = null;
  if (deviceCode) {
    const devRes = await dbQuery(
      `SELECT * FROM users_devices WHERE device_code = $1`,
      [deviceCode],
      'user_access'
    );
    device = devRes.rows[0] || null;
  } else {
    const devRes = await dbQuery(
      `SELECT * FROM users_devices
       WHERE user_id = $1
       ORDER BY CASE WHEN device_status = 'ACTIVE' THEN 0 ELSE 1 END, last_seen_at DESC
       LIMIT 1`,
      [user.user_id],
      'user_access'
    );
    device = devRes.rows[0] || null;
  }

  const mfaVerified = user.role === 'ADMIN' ? false : true;
  const token = issueToken({
    sub: user.user_id,
    email: user.email,
    role: user.role,
    deviceId: device?.device_id || null,
    mfaVerified,
  });

  return {
    token,
    user: {
      userId: user.user_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      assignedZone: user.assigned_zone,
      mfaEnabled: user.mfa_enabled,
      mfaVerified,
    },
    device: device
      ? {
          deviceId: device.device_id,
          deviceCode: device.device_code,
          deviceName: device.device_name,
          deviceType: device.device_type,
          deviceStatus: device.device_status,
          revokedReason: device.revoked_reason,
        }
      : null,
  };
}

export const authRouter = express.Router();

authRouter.post('/login', async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
    return;
  }

  const { email, password, deviceCode } = parsed.data;
  const userRes = await dbQuery(
    `SELECT * FROM users WHERE LOWER(email) = LOWER($1)`,
    [email],
    'user_access'
  );
  const user = userRes.rows[0];
  if (!user || !user.is_active) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid staff credentials.' });
    return;
  }

  const passwordValid = await bcrypt.compare(password, user.password_hash);
  if (!passwordValid) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid staff credentials.' });
    return;
  }

  const session = await buildSessionPayload(user, deviceCode);
  res.json(session);
});

authRouter.post('/demo-persona', async (req: Request, res: Response) => {
  const parsed = demoPersonaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
    return;
  }

  const { email, deviceCode } = parsed.data;
  const userRes = await dbQuery(
    `SELECT * FROM users WHERE LOWER(email) = LOWER($1)`,
    [email],
    'user_access'
  );
  const user = userRes.rows[0];
  if (!user) {
    res.status(404).json({ error: 'NOT_FOUND', message: `Persona ${email} not found.` });
    return;
  }

  const session = await buildSessionPayload(user, deviceCode);
  res.json(session);
});

authRouter.post('/mfa/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = mfaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
    return;
  }

  const { code } = parsed.data;
  if (code !== '290270' && code !== '123456') {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      code: 'INVALID_MFA_CODE',
      message: 'Invalid 6-digit MFA token. For this demo use 290270 or 123456.',
    });
    return;
  }

  const token = issueToken({
    sub: req.auth!.userId,
    email: req.auth!.email,
    role: req.auth!.role,
    deviceId: req.auth!.deviceId,
    mfaVerified: true,
  });

  res.json({
    mfaVerified: true,
    token,
    message: 'Admin MFA verified by User Access Service.',
  });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ auth: req.auth });
});

export const usersRouter = express.Router();

usersRouter.get(
  '/devices',
  requireAuth,
  requireRole('ADMIN'),
  async (_req: AuthenticatedRequest, res: Response) => {
  const result = await dbQuery(
    `SELECT
       d.device_id, d.device_code, d.device_name, d.device_type, d.os_version,
       d.device_status, d.revoked_reason, d.last_seen_at, d.revoked_at,
       u.user_id, u.full_name, u.email, u.role, u.assigned_zone, u.mfa_enabled
     FROM users_devices d
     JOIN users u ON u.user_id = d.user_id
     ORDER BY u.role, d.device_status, d.device_code`,
    [],
    'user_access'
  );
  res.json({ devices: result.rows });
});

usersRouter.get('/drivers', async (_req: Request, res: Response) => {
  const result = await dbQuery(
    `SELECT user_id, full_name, email, assigned_zone
     FROM users WHERE role = 'DRIVER' AND is_active = TRUE
     ORDER BY full_name`,
    [],
    'user_access'
  );
  res.json({ drivers: result.rows });
});

usersRouter.post(
  '/devices/:deviceId/revoke',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.auth?.mfaVerified) {
      res.status(403).json({
        error: 'MFA_REQUIRED',
        message: 'Admin MFA verification (6-digit code) is required before revoking devices.',
      });
      return;
    }

    const parsed = revokeSchema.safeParse(req.body || {});
    const reason =
      parsed.success && parsed.data.reason
        ? parsed.data.reason
        : 'Reported lost/stolen — revoked from Admin Security Console';

    const updated = await dbQuery(
      `UPDATE users_devices
       SET device_status = 'REVOKED',
           revoked_reason = $2,
           revoked_at = NOW()
       WHERE device_id = $1
       RETURNING *`,
      [req.params.deviceId, reason],
      'user_access'
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Device not found.' });
      return;
    }

    res.json({
      status: 'REVOKED',
      device: updated.rows[0],
      message: 'Device revoked immediately. Any active Bearer tokens for this device now receive 401 UNAUTHORIZED.',
    });
  }
);

usersRouter.post(
  '/devices/:deviceId/restore',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthenticatedRequest, res: Response) => {
    const updated = await dbQuery(
      `UPDATE users_devices
       SET device_status = 'ACTIVE',
           revoked_reason = NULL,
           revoked_at = NULL,
           last_seen_at = NOW()
       WHERE device_id = $1
       RETURNING *`,
      [req.params.deviceId],
      'user_access'
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Device not found.' });
      return;
    }

    res.json({
      status: 'ACTIVE',
      device: updated.rows[0],
      message: 'Device restored to ACTIVE for demo testing.',
    });
  }
);
