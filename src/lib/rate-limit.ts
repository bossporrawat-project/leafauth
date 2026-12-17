import { dbQuery, eq } from "./db";

interface RateLimitRow {
  rate_key: string;
  count: number;
  window_expires_at: string;
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const now = new Date();
  const res = await dbQuery<RateLimitRow>({
    table: "rate_limits",
    action: "select",
    filters: [eq("rate_key", key)],
    maybeSingle: true,
  });

  if (res.error) {
    // Fail open on transient DB errors rather than locking out all sign-ins
    return { allowed: true, remaining: maxRequests, retryAfterSec: 0 };
  }

  const existing = res.data;
  if (!existing || new Date(existing.window_expires_at).getTime() <= now.getTime()) {
    const expiresAt = new Date(now.getTime() + windowSeconds * 1000).toISOString();
    await dbQuery({
      table: "rate_limits",
      action: "upsert",
      onConflict: "rate_key",
      data: {
        rate_key: key,
        count: 1,
        window_expires_at: expiresAt,
        updated_at: now.toISOString(),
      },
    });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((new Date(existing.window_expires_at).getTime() - now.getTime()) / 1000),
    );
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  await dbQuery({
    table: "rate_limits",
    action: "update",
    filters: [eq("rate_key", key)],
    data: {
      count: existing.count + 1,
      updated_at: now.toISOString(),
    },
  });

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count - 1),
    retryAfterSec: 0,
  };
}
