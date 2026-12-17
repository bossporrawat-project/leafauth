import { NextResponse } from "next/server";
import {
  generateApiKey,
  generateProjectKeyPair,
  hashPassword,
  newId,
  sha256Hex,
} from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { DEFAULT_AUTH_CONFIG, DEFAULT_THEME_CONFIG, type Project } from "@/lib/types";

const DEMO_DEV_EMAIL = "sandbox@leafauth.dev";
const DEMO_PROJECT_SLUG = "leafauth-live-sandbox";

export async function GET() {
  try {
    let devRes = await dbQuery<{ id: string }>({
      table: "developers",
      action: "select",
      columns: "id",
      filters: [eq("email", DEMO_DEV_EMAIL)],
      maybeSingle: true,
    });

    let devId = devRes.data?.id;
    if (!devId) {
      devId = newId("dev");
      const pwHash = await hashPassword(generateApiKey("sk_live_"));
      await dbQuery({
        table: "developers",
        action: "insert",
        data: {
          id: devId,
          email: DEMO_DEV_EMAIL,
          name: "LeafAuth Sandbox",
          password_hash: pwHash,
          plan: "pro",
        },
      });
    }

    const projRes = await dbQuery<Project>({
      table: "projects",
      action: "select",
      filters: [eq("developer_id", devId), eq("slug", DEMO_PROJECT_SLUG)],
      maybeSingle: true,
    });

    let project = projRes.data;
    if (!project) {
      const keypair = await generateProjectKeyPair();
      const pk = generateApiKey("pk_live_");
      const sk = generateApiKey("sk_live_");
      const created = await dbQuery<Project>({
        table: "projects",
        action: "insert",
        data: {
          id: newId("prj"),
          developer_id: devId,
          name: "LeafAuth Live Sandbox",
          slug: DEMO_PROJECT_SLUG,
          publishable_key: pk,
          secret_key_hash: sha256Hex(sk),
          secret_key_prefix: `${sk.slice(0, 14)}...`,
          allowed_origins: ["*"],
          jwks_kid: keypair.kid,
          jwks_public_jwk: keypair.publicJwk,
          jwks_private_key_enc: keypair.privateKeyEnc,
          theme_config: {
            ...DEFAULT_THEME_CONFIG,
            brandName: "Acme Cloud",
            tagline: "Live LeafAuth Drop-in Widget",
            accentColor: "#0f766e",
          },
          auth_config: {
            ...DEFAULT_AUTH_CONFIG,
            sandboxEmailPreview: true,
          },
          oauth_secrets_enc: {},
        },
        single: true,
      });
      project = created.data;
    }

    if (!project) {
      return NextResponse.json({ error: "Failed to initialize demo sandbox" }, { status: 500 });
    }

    return NextResponse.json({
      projectId: project.id,
      name: project.name,
      publishableKey: project.publishable_key,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Demo setup error" },
      { status: 500 },
    );
  }
}
