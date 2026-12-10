import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../types/career.ts';
import { adminAuth } from './firebaseAdmin.ts';
import { isPostgresConfigured } from './pgDb.ts';
import { checkPgCoordinatorGrant, getPgUserProfile } from './pgRepo.ts';

export const PLATFORM_ADMIN_EMAIL = 'ksrija9353@gmail.com';

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derivedBuf = scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derivedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

interface SessionTokenPayload {
  uid: string;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export function signSessionToken(input: {
  uid: string;
  email: string;
  role: UserRole;
}): string {
  const now = Date.now();
  const payload: SessionTokenPayload = {
    uid: input.uid,
    email: input.email,
    role: input.role,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as SessionTokenPayload;

    if (!decoded.uid || !decoded.email || typeof decoded.exp !== 'number') return null;
    if (decoded.exp <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export interface ApiAuthUser {
  uid: string;
  email: string;
  role: UserRole;
  isAdmin: boolean;
  authProvider: 'postgres' | 'firebase';
}

export interface ApiAuthRequest extends Request {
  apiUser?: ApiAuthUser;
}

export async function requireApiAuth(
  req: ApiAuthRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Empty Authorization Bearer token' });
  }

  // 1. Check custom PostgreSQL HMAC session token (2 dot-separated segments)
  const pgSession = verifySessionToken(token);
  if (pgSession) {
    if (!isPostgresConfigured()) {
      return res.status(503).json({ error: 'PostgreSQL database is not configured.' });
    }
    try {
      const dbUser = await getPgUserProfile(pgSession.uid);
      if (!dbUser) {
        return res.status(401).json({ error: 'Session user no longer exists.' });
      }
      const isAdmin = dbUser.email.toLowerCase() === PLATFORM_ADMIN_EMAIL.toLowerCase();
      const hasGrant = dbUser.role === 'coordinator' || (await checkPgCoordinatorGrant(dbUser.uid));
      req.apiUser = {
        uid: dbUser.uid,
        email: dbUser.email,
        role: isAdmin || hasGrant ? 'coordinator' : dbUser.role,
        isAdmin,
        authProvider: 'postgres',
      };
      return next();
    } catch (err) {
      console.error('Session DB validation error:', err);
      return res.status(500).json({ error: 'Failed to validate authenticated session.' });
    }
  }

  // 2. Fall back to Firebase ID token verification (3-segment JWT)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').toLowerCase();
    const isAdmin = Boolean(decoded.email_verified && email === PLATFORM_ADMIN_EMAIL.toLowerCase());
    req.apiUser = {
      uid: decoded.uid,
      email,
      role: isAdmin ? 'coordinator' : 'student',
      isAdmin,
      authProvider: 'firebase',
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requirePostgres(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!isPostgresConfigured()) {
    return res.status(503).json({
      error:
        'PostgreSQL is not configured in this environment. Set PGHOST, PGDATABASE, PGUSER, and PGPASSWORD to enable SQL endpoints.',
    });
  }
  return next();
}

export function requireCoordinatorRole(
  req: ApiAuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (!req.apiUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.apiUser.role !== 'coordinator' && !req.apiUser.isAdmin) {
    return res.status(403).json({
      error: 'Access denied. Placement Coordinator authorization is required.',
    });
  }
  return next();
}

export function requireAdminRole(
  req: ApiAuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (!req.apiUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (!req.apiUser.isAdmin) {
    return res.status(403).json({
      error: 'Access denied. Platform administrator privileges required.',
    });
  }
  return next();
}
