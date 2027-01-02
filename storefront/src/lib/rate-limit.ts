import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Server-side rate limiting for auth API routes, backed by the
 * py_rate_limit_hit RPC + auth_rate_limits table
 * (supabase/migrations/202701020001_p0_security.sql).
 *
 * Fail-open by design: if the SQL has not been run yet (function/table
 * missing) or the check errors for any reason, the request is allowed.
 * Identifiers (IP, phone, customer code) are SHA-256 hashed before they
 * reach the database, so auth_rate_limits never stores raw identifiers.
 */

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function hashIdentifier(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

export type RateLimitOptions = {
  request: Request;
  /** Bucket name, e.g. "login". */
  scope: string;
  /** Extra identifier to bucket by (customer code, phone, ...). Optional. */
  identifier?: string;
  limit: number;
  windowSeconds: number;
};

/** Returns true when the request is within the limit (or check failed open). */
export async function checkRateLimit({
  request,
  scope,
  identifier,
  limit,
  windowSeconds,
}: RateLimitOptions): Promise<boolean> {
  try {
    const key = [
      scope,
      hashIdentifier(getClientIp(request)),
      identifier ? hashIdentifier(identifier) : "",
    ].join(":");
    const { data, error } = await getSupabaseAdmin().rpc("py_rate_limit_hit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      // Table/function missing pre-SQL (or transient failure): fail open.
      console.warn(`Rate limit check failed open (${scope}):`, error.message);
      return true;
    }
    return data !== false;
  } catch (error) {
    console.warn(`Rate limit check failed open (${scope}):`, error);
    return true;
  }
}

export function rateLimitResponse(windowSeconds: number): NextResponse {
  return NextResponse.json(
    { error: "ကြိုးစားမှု များနေပါသည်။ ခဏစောင့်ပြီး ပြန်ကြိုးစားပါ။" },
    { status: 429, headers: { "Retry-After": String(windowSeconds) } }
  );
}
