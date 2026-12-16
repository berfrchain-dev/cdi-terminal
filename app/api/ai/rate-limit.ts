import { Redis } from "@upstash/redis";
import type { NextRequest } from "next/server";

// Rate limit configuration
type RateLimitConfig = {
  maxRequests: number; // Maximum requests per window
  windowInSeconds: number; // Time window in seconds
};

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

// Without Upstash we count in memory. Good enough for a single instance or local use;
// on serverless it limits per instance, not globally.
const redis = url && token ? new Redis({ url, token }) : null;
const memoryCounters = new Map<string, { count: number; resetAt: number }>();

async function increment(key: string, windowInSeconds: number) {
  const now = Math.floor(Date.now() / 1000);

  if (!redis) {
    const entry = memoryCounters.get(key);
    if (!entry || entry.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowInSeconds };
      memoryCounters.set(key, fresh);
      return fresh;
    }
    entry.count++;
    return entry;
  }

  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, windowInSeconds);
  }
  const ttl = await redis.ttl(key);
  return { count, resetAt: ttl > 0 ? now + ttl : now + windowInSeconds };
}

export async function rateLimit(
  req: NextRequest,
  config: RateLimitConfig = { maxRequests: 10, windowInSeconds: 60 }
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  // Get IP address from request headers
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0] : req.headers.get("x-real-ip") || "anonymous";

  const { count, resetAt } = await increment(`rate-limit:ai:${ip}`, config.windowInSeconds);

  return {
    success: count <= config.maxRequests,
    limit: config.maxRequests,
    remaining: Math.max(0, config.maxRequests - count),
    reset: resetAt,
  };
}
