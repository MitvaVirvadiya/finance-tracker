import { Redis } from 'ioredis';
import type { RateLimitStore } from './types';

export function createRedis(url: string): Redis {
  // Fail fast instead of queueing commands forever while Redis is unreachable.
  return new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
}

export function redisRateLimitStore(redis: Redis): RateLimitStore {
  return {
    async hit(key, windowSec) {
      // MULTI makes INCR + EXPIRE atomic. EXPIRE ... NX only sets the TTL when the key has none,
      // so the window starts at the first hit and isn't extended by later hits.
      const results = await redis.multi().incr(key).expire(key, windowSec, 'NX').exec();
      if (!results || results[0][0]) throw results?.[0][0] ?? new Error('Redis MULTI aborted');
      return results[0][1] as number;
    },
  };
}
