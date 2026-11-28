import type { RequestHandler } from 'express';
import type { RateLimitStore } from '../types';

interface Options {
  store: RateLimitStore;
  name: string; // separates counters, e.g. "login" vs "api"
  windowSec: number;
  max: number;
}

// Fixed-window limiter: count hits per (name, client IP) in a window of `windowSec` seconds.
// The counter lives in Redis, so every API container shares it (an in-memory Map would be per-process).
export function rateLimit({ store, name, windowSec, max }: Options): RequestHandler {
  return async (req, res, next) => {
    const key = `rl:${name}:${req.ip}`;
    let hits: number;
    try {
      hits = await store.hit(key, windowSec);
    } catch (err) {
      // Fail open: if Redis is down, serve the request rather than take the whole API down with it.
      console.error('rate limiter store error', err);
      return next();
    }
    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, max - hits));
    if (hits > max) {
      res.setHeader('Retry-After', windowSec);
      res.status(429).json({ error: 'Too many requests' });
      return;
    }
    next();
  };
}
