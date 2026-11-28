import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { HttpError } from './errors';

export interface AuthUser {
  id: number;
  email: string;
}

// Adds `req.user` to Express's Request type (declaration merging).
declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function signToken(user: AuthUser, secret: string): string {
  // `sub` (subject) is the standard JWT claim for "who this token is about".
  return jwt.sign({ email: user.email }, secret, { subject: String(user.id), expiresIn: '1h' });
}

export function requireAuth(secret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Missing bearer token'));
    try {
      // Pin the algorithm so a token signed with another alg (e.g. "none") is rejected.
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
      req.user = { id: Number(payload.sub), email: String(payload.email) };
      next();
    } catch {
      next(new HttpError(401, 'Invalid or expired token'));
    }
  };
}
