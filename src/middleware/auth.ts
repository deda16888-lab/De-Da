import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DbUser, getOrCreateUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

export function requireAuthHeader(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }
  next();
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const email = decodedToken.email;
    if (!email) {
      return res.status(401).json({ error: 'Unauthorized: Account email is required.' });
    }
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      email,
      decodedToken.name ?? null
    );
    req.user = decodedToken;
    req.dbUser = dbUser;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }

  next();
};

export const requireAuthorizedHr = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAuth(req, res, () => {
    if (!req.dbUser?.authorized) {
      return res.status(403).json({
        error: 'Your account is not authorized for HR access. Please contact an Admin HR user.',
        code: 'HR_UNAUTHORIZED',
      });
    }
    next();
  });
};

export const requireAdminHr = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAuthorizedHr(req, res, () => {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin HR privileges are required for this action.' });
    }
    next();
  });
};
