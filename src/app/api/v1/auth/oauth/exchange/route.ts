import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import { issueUserSession, resolveProjectFromRequest } from "@/lib/project-auth";
import type { EndUser, VerificationToken } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as { projectKey?: string; code?: string };
    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) return jsonWithCors({ error }, { status: status ?? 401, origin });

    const code = (body.code ?? "").trim();
    if (!code) return jsonWithCors({ error: "code is required" }, { status: 400, origin });

    const tokRes = await dbQuery<VerificationToken>({
      table: "verification_tokens",
      action: "select",
      filters: [
        eq("project_id", project.id),
        eq("type", "oauth_exchange"),
        eq("token_hash", sha256Hex(code)),
        isNull("used_at"),
        gt("expires_at", new Date().toISOString()),
      ],
      maybeSingle: true,
    });

    if (!tokRes.data || !tokRes.data.user_id) {
      return jsonWithCors({ error: "Invalid or expired OAuth exchange code" }, { status: 401, origin });
    }

    await dbQuery({
      table: "verification_tokens",
      action: "update",
      filters: [eq("id", tokRes.data.id)],
      data: { used_at: new Date().toISOString() },
    });

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("id", tokRes.data.user_id), eq("project_id", project.id)],
      maybeSingle: true,
    });

    if (!userRes.data || userRes.data.status !== "active") {
      return jsonWithCors({ error: "Account is unavailable" }, { status: 403, origin });
    }

    const session = await issueUserSession(project, userRes.data, req);
    return jsonWithCors(session, { origin });
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
