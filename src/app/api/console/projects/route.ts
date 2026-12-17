import { NextRequest, NextResponse } from "next/server";
import {
  generateApiKey,
  generateProjectKeyPair,
  newId,
  sha256Hex,
  slugify,
} from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { getCurrentDeveloper } from "@/lib/developer-auth";
import { DEFAULT_AUTH_CONFIG, DEFAULT_THEME_CONFIG, type Project } from "@/lib/types";

function sanitizeProject(p: Project) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    publishableKey: p.publishable_key,
    secretKeyPrefix: p.secret_key_prefix,
    allowedOrigins: p.allowed_origins ?? [],
    jwksKid: p.jwks_kid,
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

export async function GET() {
  const developer = await getCurrentDeveloper();
  if (!developer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const projRes = await dbQuery<Project[]>({
    table: "projects",
    action: "select",
    filters: [eq("developer_id", developer.id)],
    order: [{ column: "created_at", ascending: false }],
  });

  if (projRes.error) {
    return NextResponse.json({ error: projRes.error.message }, { status: 500 });
  }

  const projects = projRes.data ?? [];
  const enriched = await Promise.all(
    projects.map(async (p) => {
      const userCount = await dbQuery({
        table: "end_users",
        action: "count",
        filters: [eq("project_id", p.id)],
      });
      return {
        ...sanitizeProject(p),
        userCount: userCount.count ?? 0,
      };
    }),
  );

  return NextResponse.json({ projects: enriched });
}

export async function POST(req: NextRequest) {
  const developer = await getCurrentDeveloper();
  if (!developer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      allowedOrigins?: string[];
      accentColor?: string;
    };

    const name = (body.name ?? "").trim();
    if (!name || name.length < 2) {
      return NextResponse.json({ error: "Project name must be at least 2 characters" }, { status: 400 });
    }

    const baseSlug = slugify(name);
    const existingSlug = await dbQuery<{ id: string }>({
      table: "projects",
      action: "select",
      columns: "id",
      filters: [eq("developer_id", developer.id), eq("slug", baseSlug)],
      maybeSingle: true,
    });
    const slug = existingSlug.data ? `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}` : baseSlug;

    const keypair = await generateProjectKeyPair();
    const publishableKey = generateApiKey("pk_live_");
    const secretKey = generateApiKey("sk_live_");

    const origins = Array.isArray(body.allowedOrigins)
      ? body.allowedOrigins.map((s) => s.trim()).filter(Boolean)
      : ["http://localhost:3000", "http://localhost:5173"];

    const created = await dbQuery<Project>({
      table: "projects",
      action: "insert",
      data: {
        id: newId("prj"),
        developer_id: developer.id,
        name,
        slug,
        publishable_key: publishableKey,
        secret_key_hash: sha256Hex(secretKey),
        secret_key_prefix: `${secretKey.slice(0, 14)}...`,
        allowed_origins: origins,
        jwks_kid: keypair.kid,
        jwks_public_jwk: keypair.publicJwk,
        jwks_private_key_enc: keypair.privateKeyEnc,
        theme_config: {
          ...DEFAULT_THEME_CONFIG,
          brandName: name,
          accentColor: body.accentColor || DEFAULT_THEME_CONFIG.accentColor,
        },
        auth_config: DEFAULT_AUTH_CONFIG,
        oauth_secrets_enc: {},
      },
      single: true,
    });

    if (created.error || !created.data) {
      return NextResponse.json({ error: created.error?.message || "Failed to create project" }, { status: 500 });
    }

    return NextResponse.json(
      {
        project: { ...sanitizeProject(created.data), userCount: 0 },
        secretKey, // Shown once on creation
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 },
    );
  }
}
