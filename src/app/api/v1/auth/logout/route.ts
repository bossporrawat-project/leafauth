import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { sha256Hex, verifyProjectAccessToken } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { resolveProjectFromRequest, writeAuditLog } from "@/lib/project-auth";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json().catch(() => ({}))) as {
      projectKey?: string;
      refreshToken?: string;
      allDevices?: boolean;
    };

    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) {
      return jsonWithCors({ error }, { status: status ?? 401, origin });
    }

    const now = new Date().toISOString();
    let userId: string | null = null;

    if (body.refreshToken) {
      const revoked = await dbQuery<{ user_id: string }[]>({
        table: "user_sessions",
        action: "update",
        columns: "user_id",
        filters: [eq("project_id", project.id), eq("refresh_token_hash", sha256Hex(body.refreshToken))],
        data: { revoked_at: now },
      });
      userId = revoked.data?.[0]?.user_id ?? null;
    }

    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const payload = await verifyProjectAccessToken(project, authHeader.slice(7));
        if (typeof payload.sub === "string") {
          userId = payload.sub;
          if (body.allDevices) {
            await dbQuery({
              table: "user_sessions",
              action: "update",
              filters: [eq("project_id", project.id), eq("user_id", userId)],
              data: { revoked_at: now },
            });
          } else if (typeof payload.sid === "string") {
            await dbQuery({
              table: "user_sessions",
              action: "update",
              filters: [eq("project_id", project.id), eq("id", payload.sid)],
              data: { revoked_at: now },
            });
          }
        }
      } catch {
        // Ignore expired access token on logout
      }
    }

    if (userId) {
      await writeAuditLog({
        projectId: project.id,
        userId,
        event: body.allDevices ? "user.logout_all" : "user.logout",
        req,
      });
    }

    return jsonWithCors({ success: true }, { origin });
  } catch (err) {
    return jsonWithCors(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400, origin },
    );
  }
}
