import { NextRequest, NextResponse } from "next/server";
import type { Project } from "./types";

export function getAppOrigin(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? (req.nextUrl.protocol.replace(":", "") || "http");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "").toLowerCase();
}

export function isOriginAllowed(origin: string | null, project: Project, appOrigin: string): boolean {
  // Server-to-server calls without Origin header are allowed (they are not browser CORS calls)
  if (!origin) return true;

  const normOrigin = normalizeOrigin(origin);
  if (normOrigin === normalizeOrigin(appOrigin)) return true;

  const allowed = project.allowed_origins ?? [];
  // Empty allowlist defaults to open for fast onboarding unless developer restricts it
  if (allowed.length === 0) return true;

  for (const rawPattern of allowed) {
    const pattern = normalizeOrigin(rawPattern);
    if (!pattern) continue;
    if (pattern === "*") return true;
    if (pattern === normOrigin) return true;

    // Support wildcard subdomain patterns like https://*.example.com
    if (pattern.includes("*")) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\\\*/g, "[^/]+");
      if (new RegExp(`^${escaped}$`, "i").test(normOrigin)) return true;
    }
  }
  return false;
}

export function buildCorsHeaders(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin ?? "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-LeafAuth-Key",
    "Access-Control-Allow-Credentials": origin ? "true" : "false",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function jsonWithCors(
  body: unknown,
  options: { status?: number; origin?: string | null; headers?: Record<string, string> } = {},
) {
  const headers = {
    ...buildCorsHeaders(options.origin ?? null),
    ...(options.headers ?? {}),
  };
  return NextResponse.json(body, { status: options.status ?? 200, headers });
}

export function corsPreflight(req: NextRequest) {
  const origin = req.headers.get("origin");
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(origin),
  });
}
