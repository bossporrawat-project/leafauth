import { NextRequest } from "next/server";
import { getAppOrigin, getClientIp, isOriginAllowed } from "./cors";
import { generateOpaqueToken, newId, sha256Hex, signProjectAccessToken } from "./crypto";
import { dbQuery, eq } from "./db";
import type { EndUser, Project, UserSession } from "./types";

export interface PublicEndUser {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  metadata: Record<string, unknown>;
  appMetadata: Record<string, unknown>;
  status: EndUser["status"];
  lastSignInAt: string | null;
  createdAt: string;
}

export function serializeEndUser(user: EndUser): PublicEndUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    avatarUrl: user.avatar_url,
    emailVerified: user.email_verified,
    metadata: user.metadata ?? {},
    appMetadata: user.app_metadata ?? {},
    status: user.status,
    lastSignInAt: user.last_sign_in_at,
    createdAt: user.created_at,
  };
}

export async function resolveProjectFromRequest(
  req: NextRequest,
  bodyProjectKey?: string,
): Promise<{ project: Project | null; error?: string; status?: number }> {
  const publishableKey =
    req.headers.get("x-leafauth-key") ||
    req.nextUrl.searchParams.get("projectKey") ||
    bodyProjectKey ||
    "";

  if (!publishableKey || !publishableKey.startsWith("pk_")) {
    return { project: null, error: "Missing or invalid project publishable key (pk_live_...)", status: 401 };
  }

  const res = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("publishable_key", publishableKey)],
    maybeSingle: true,
  });

  if (res.error || !res.data) {
    return { project: null, error: "Project not found for the provided publishable key", status: 404 };
  }

  const origin = req.headers.get("origin");
  const appOrigin = getAppOrigin(req);
  if (!isOriginAllowed(origin, res.data, appOrigin)) {
    return {
      project: null,
      error: `Origin '${origin}' is not allowed for this project. Add it to Allowed Origins in LeafAuth Dashboard.`,
      status: 403,
    };
  }

  return { project: res.data };
}

export async function issueUserSession(
  project: Project,
  user: EndUser,
  req: NextRequest,
  existingFamilyId?: string,
) {
  const sessionId = newId("ses");
  const familyId = existingFamilyId ?? newId("fam");
  const refreshToken = `rt_${generateOpaqueToken(36)}`;
  const refreshTokenHash = sha256Hex(refreshToken);
  const refreshTtl = Math.max(3600, project.auth_config?.refreshTokenTtlSec ?? 60 * 60 * 24 * 14);
  const refreshExpiresAt = new Date(Date.now() + refreshTtl * 1000).toISOString();

  const insertRes = await dbQuery<UserSession>({
    table: "user_sessions",
    action: "insert",
    data: {
      id: sessionId,
      project_id: project.id,
      user_id: user.id,
      family_id: familyId,
      refresh_token_hash: refreshTokenHash,
      ip_address: getClientIp(req),
      user_agent: req.headers.get("user-agent") ?? null,
      expires_at: refreshExpiresAt,
    },
    single: true,
  });

  if (insertRes.error) {
    throw new Error(insertRes.error.message);
  }

  const nowIso = new Date().toISOString();
  await dbQuery({
    table: "end_users",
    action: "update",
    filters: [eq("id", user.id)],
    data: { last_sign_in_at: nowIso, updated_at: nowIso },
  });

  const issuer = `${getAppOrigin(req)}/api/v1/projects/${project.publishable_key}`;
  const { token: accessToken, expiresIn } = await signProjectAccessToken(project, user, sessionId, issuer);

  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer" as const,
    expiresIn,
    refreshExpiresAt,
    sessionId,
    user: serializeEndUser({ ...user, last_sign_in_at: nowIso }),
  };
}

export async function writeAuditLog(params: {
  projectId: string;
  userId?: string | null;
  event: string;
  status?: "success" | "failure";
  req?: NextRequest;
  details?: Record<string, unknown>;
}) {
  await dbQuery({
    table: "audit_logs",
    action: "insert",
    data: {
      id: newId("log"),
      project_id: params.projectId,
      user_id: params.userId ?? null,
      event: params.event,
      status: params.status ?? "success",
      ip_address: params.req ? getClientIp(params.req) : null,
      user_agent: params.req ? params.req.headers.get("user-agent") : null,
      details: params.details ?? {},
    },
  }).catch(() => undefined);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
