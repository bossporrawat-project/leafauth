import { NextRequest, NextResponse } from "next/server";
import { encryptSecret, generateApiKey, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import { getCurrentDeveloper } from "@/lib/developer-auth";
import {
  DEFAULT_AUTH_CONFIG,
  DEFAULT_THEME_CONFIG,
  type AuditLog,
  type AuthConfig,
  type OAuthSecretsEnc,
  type Project,
  type ThemeConfig,
} from "@/lib/types";

function sanitizeProject(p: Project) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    publishableKey: p.publishable_key,
    secretKeyPrefix: p.secret_key_prefix,
    allowedOrigins: p.allowed_origins ?? [],
    jwksKid: p.jwks_kid,
    jwksPublicJwk: p.jwks_public_jwk,
    themeConfig: { ...DEFAULT_THEME_CONFIG, ...(p.theme_config ?? {}) },
    authConfig: { ...DEFAULT_AUTH_CONFIG, ...(p.auth_config ?? {}) },
    secretsStatus: {
      hasGoogleSecret: Boolean(p.oauth_secrets_enc?.googleClientSecretEnc),
      hasGithubSecret: Boolean(p.oauth_secrets_enc?.githubClientSecretEnc),
      hasResendApiKey: Boolean(p.oauth_secrets_enc?.resendApiKeyEnc),
      resendFromEmail: p.oauth_secrets_enc?.resendFromEmail ?? "",
    },
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const projRes = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("id", id), eq("developer_id", developer.id)],
    maybeSingle: true,
  });

  if (!projRes.data) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [usersCount, verifiedCount, activeSessionsCount, logsRes] = await Promise.all([
    dbQuery({ table: "end_users", action: "count", filters: [eq("project_id", id)] }),
    dbQuery({
      table: "end_users",
      action: "count",
      filters: [eq("project_id", id), eq("email_verified", true)],
    }),
    dbQuery({
      table: "user_sessions",
      action: "count",
      filters: [eq("project_id", id), isNull("revoked_at"), gt("expires_at", new Date().toISOString())],
    }),
    dbQuery<AuditLog[]>({
      table: "audit_logs",
      action: "select",
      filters: [eq("project_id", id)],
      order: [{ column: "created_at", ascending: false }],
      limit: 25,
    }),
  ]);

  return NextResponse.json({
    project: sanitizeProject(projRes.data),
    stats: {
      totalUsers: usersCount.count ?? 0,
      verifiedUsers: verifiedCount.count ?? 0,
      activeSessions: activeSessionsCount.count ?? 0,
    },
    auditLogs: logsRes.data ?? [],
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const existingRes = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("id", id), eq("developer_id", developer.id)],
    maybeSingle: true,
  });
  if (!existingRes.data) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const existing = existingRes.data;
  const body = (await req.json()) as {
    name?: string;
    allowedOrigins?: string[];
    themeConfig?: Partial<ThemeConfig>;
    authConfig?: Partial<AuthConfig>;
    googleClientSecret?: string;
    githubClientSecret?: string;
    resendApiKey?: string;
    resendFromEmail?: string;
    rotateSecretKey?: boolean;
  };

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let rotatedSecretKey: string | undefined;

  if (body.name && body.name.trim().length >= 2) {
    patch.name = body.name.trim();
  }
  if (Array.isArray(body.allowedOrigins)) {
    patch.allowed_origins = body.allowedOrigins.map((o) => o.trim()).filter(Boolean);
  }
  if (body.themeConfig) {
    patch.theme_config = {
      ...DEFAULT_THEME_CONFIG,
      ...(existing.theme_config ?? {}),
      ...body.themeConfig,
    };
  }
  if (body.authConfig) {
    patch.auth_config = {
      ...DEFAULT_AUTH_CONFIG,
      ...(existing.auth_config ?? {}),
      ...body.authConfig,
    };
  }

  const nextSecrets: OAuthSecretsEnc = { ...(existing.oauth_secrets_enc ?? {}) };
  let secretsChanged = false;
  if (typeof body.googleClientSecret === "string" && body.googleClientSecret.trim()) {
    nextSecrets.googleClientSecretEnc = encryptSecret(body.googleClientSecret.trim());
    secretsChanged = true;
  }
  if (typeof body.githubClientSecret === "string" && body.githubClientSecret.trim()) {
    nextSecrets.githubClientSecretEnc = encryptSecret(body.githubClientSecret.trim());
    secretsChanged = true;
  }
  if (typeof body.resendApiKey === "string" && body.resendApiKey.trim()) {
    nextSecrets.resendApiKeyEnc = encryptSecret(body.resendApiKey.trim());
    secretsChanged = true;
  }
  if (typeof body.resendFromEmail === "string") {
    nextSecrets.resendFromEmail = body.resendFromEmail.trim();
    secretsChanged = true;
  }
  if (secretsChanged) {
    patch.oauth_secrets_enc = nextSecrets;
  }

  if (body.rotateSecretKey) {
    rotatedSecretKey = generateApiKey("sk_live_");
    patch.secret_key_hash = sha256Hex(rotatedSecretKey);
    patch.secret_key_prefix = `${rotatedSecretKey.slice(0, 14)}...`;
  }

  const updated = await dbQuery<Project>({
    table: "projects",
    action: "update",
    filters: [eq("id", id), eq("developer_id", developer.id)],
    data: patch,
    single: true,
  });

  if (updated.error || !updated.data) {
    return NextResponse.json({ error: updated.error?.message || "Failed to update project" }, { status: 500 });
  }

  return NextResponse.json({
    project: sanitizeProject(updated.data),
    ...(rotatedSecretKey ? { secretKey: rotatedSecretKey } : {}),
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  await dbQuery({
    table: "projects",
    action: "delete",
    filters: [eq("id", id), eq("developer_id", developer.id)],
  });

  return NextResponse.json({ deleted: true });
}
