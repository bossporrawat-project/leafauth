import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { sha256Hex } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { issueUserSession, resolveProjectFromRequest, writeAuditLog } from "@/lib/project-auth";
import type { EndUser, UserSession } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as { projectKey?: string; refreshToken?: string };
    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) {
      return jsonWithCors({ error }, { status: status ?? 401, origin });
    }

    const refreshToken = body.refreshToken?.trim();
    if (!refreshToken) {
      return jsonWithCors({ error: "refreshToken is required" }, { status: 400, origin });
    }

    const tokenHash = sha256Hex(refreshToken);
    const sessionRes = await dbQuery<UserSession>({
      table: "user_sessions",
      action: "select",
      filters: [eq("project_id", project.id), eq("refresh_token_hash", tokenHash)],
      maybeSingle: true,
    });

    const existing = sessionRes.data;
    if (!existing) {
      return jsonWithCors({ error: "Invalid refresh token" }, { status: 401, origin });
    }

    // Reuse detection: if a previously rotated/revoked token is replayed, revoke entire family!
    if (existing.revoked_at) {
      await dbQuery({
        table: "user_sessions",
        action: "update",
        filters: [eq("family_id", existing.family_id)],
        data: { revoked_at: new Date().toISOString() },
      });
      await writeAuditLog({
        projectId: project.id,
        userId: existing.user_id,
        event: "session.reuse_detected",
        status: "failure",
        req,
        details: { familyId: existing.family_id },
      });
      return jsonWithCors(
        { error: "Refresh token reuse detected. All sessions in this family have been revoked." },
        { status: 401, origin },
      );
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      return jsonWithCors({ error: "Refresh token expired" }, { status: 401, origin });
    }

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("id", existing.user_id), eq("project_id", project.id)],
      maybeSingle: true,
    });

    if (!userRes.data || userRes.data.status !== "active") {
      return jsonWithCors({ error: "Account is no longer active" }, { status: 403, origin });
    }

    // Rotate: revoke current refresh token and issue a fresh pair in the same family
    await dbQuery({
      table: "user_sessions",
      action: "update",
      filters: [eq("id", existing.id)],
      data: { revoked_at: new Date().toISOString() },
    });

    const rotated = await issueUserSession(project, userRes.data, req, existing.family_id);
    return jsonWithCors(rotated, { origin });
  } catch (err) {
    return jsonWithCors(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400, origin },
    );
  }
}
