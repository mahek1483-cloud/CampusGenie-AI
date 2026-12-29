import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

export type UserRole = 'admin' | 'student';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  course?: string;
  createdAt: string;
}

export interface StoredUser extends AuthUser {
  passwordHash: string;
  isEnvAdmin?: boolean;
  isSetupAdmin?: boolean;
}

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

// Augment Express Request to carry verified user
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

// Runtime signing key: uses process.env.JWT_SECRET when set, otherwise an ephemeral random key in memory.
const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');

export function isJwtSecretConfigured(): boolean {
  return Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0);
}

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length > 0 ? configured : ephemeralJwtSecret;
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_EMAIL &&
      process.env.ADMIN_EMAIL.trim().length > 0 &&
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_PASSWORD.length > 0
  );
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function signAuthToken(user: Pick<AuthUser, 'id' | 'email' | 'name' | 'role'>): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '12h',
  });
}

export function verifyAuthToken(token: string): JwtPayload {
  return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as JwtPayload;
}

export function sanitizeUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    course: user.course,
    createdAt: user.createdAt,
  };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  try {
    const decoded = verifyAuthToken(token);
    if (!decoded || !decoded.sub || (decoded.role !== 'admin' && decoded.role !== 'student')) {
      res.status(401).json({ error: 'Invalid session token. Please log in again.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (err: any) {
    const isExpired = err?.name === 'TokenExpiredError';
    res.status(401).json({
      error: isExpired
        ? 'Your session has expired. Please log in again.'
        : 'Invalid session token. Please log in again.',
    });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} privileges.`,
      });
      return;
    }
    next();
  };
}

export function normalizeEmail(email: unknown): string {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
