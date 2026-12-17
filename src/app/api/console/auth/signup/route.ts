import { NextRequest, NextResponse } from "next/server";
import {
  generateApiKey,
  generateProjectKeyPair,
  hashPassword,
  newId,
  sha256Hex,
  slugify,
} from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { createDeveloperSession } from "@/lib/developer-auth";
import { isValidEmail, normalizeEmail } from "@/lib/project-auth";
import { DEFAULT_AUTH_CONFIG, DEFAULT_THEME_CONFIG, type Developer } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { name?: string; email?: string; password?: string };
    const name = (body.name ?? "").trim();
    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";

    if (!name || name.length < 2) {
      return NextResponse.json({ error: "Please enter your name (at least 2 characters)" }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    const existing = await dbQuery<{ id: string }>({
      table: "developers",
      action: "select",
      columns: "id",
      filters: [eq("email", email)],
      maybeSingle: true,
    });
    if (existing.data) {
      return NextResponse.json({ error: "A developer account with this email already exists" }, { status: 409 });
    }

    const devId = newId("dev");
    const passwordHash = await hashPassword(password);

    const created = await dbQuery<Omit<Developer, "password_hash">>({
      table: "developers",
      action: "insert",
      columns: "id,email,name,plan,created_at,updated_at",
      data: {
        id: devId,
        email,
        name,
        password_hash: passwordHash,
        plan: "free",
      },
      single: true,
    });

    if (created.error || !created.data) {
      return NextResponse.json({ error: created.error?.message || "Failed to register" }, { status: 500 });
    }

    // Auto-provision a starter project so the developer has a copy-paste snippet immediately
    const keypair = await generateProjectKeyPair();
    const publishableKey = generateApiKey("pk_live_");
    const secretKey = generateApiKey("sk_live_");
    await dbQuery({
      table: "projects",
      action: "insert",
      data: {
        id: newId("prj"),
        developer_id: devId,
        name: "My First App",
        slug: slugify("My First App"),
        publishable_key: publishableKey,
        secret_key_hash: sha256Hex(secretKey),
        secret_key_prefix: `${secretKey.slice(0, 14)}...`,
        allowed_origins: ["http://localhost:3000", "http://localhost:5173"],
        jwks_kid: keypair.kid,
        jwks_public_jwk: keypair.publicJwk,
        jwks_private_key_enc: keypair.privateKeyEnc,
        theme_config: { ...DEFAULT_THEME_CONFIG, brandName: "My First App" },
        auth_config: DEFAULT_AUTH_CONFIG,
        oauth_secrets_enc: {},
      },
    });

    await createDeveloperSession(devId, req);

    return NextResponse.json({ developer: created.data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 },
    );
  }
}
