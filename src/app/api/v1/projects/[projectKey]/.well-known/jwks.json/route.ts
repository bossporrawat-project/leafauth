import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { dbQuery, eq } from "@/lib/db";
import type { Project } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectKey: string }> },
) {
  const origin = req.headers.get("origin");
  const { projectKey } = await context.params;

  const res = await dbQuery<Pick<Project, "jwks_public_jwk">>({
    table: "projects",
    action: "select",
    columns: "jwks_public_jwk",
    filters: [eq("publishable_key", projectKey)],
    maybeSingle: true,
  });

  if (res.error || !res.data?.jwks_public_jwk) {
    return jsonWithCors({ error: "JWKS not found" }, { status: 404, origin });
  }

  return jsonWithCors(
    { keys: [res.data.jwks_public_jwk] },
    {
      origin,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    },
  );
}
