import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { verifyProjectAccessToken } from "@/lib/crypto";
import { dbQuery, eq, isNull } from "@/lib/db";
import { resolveProjectFromRequest, serializeEndUser } from "@/lib/project-auth";
import type { EndUser, Project } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

async function authenticateBearer(req: NextRequest, project: Project) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { user: null, error: "Missing Authorization Bearer token", status: 401 };
  }

  try {
    const payload = await verifyProjectAccessToken(project, authHeader.slice(7));
    if (typeof payload.sub !== "string") {
      return { user: null, error: "Invalid token subject", status: 401 };
    }

    if (typeof payload.sid === "string") {
      const sesRes = await dbQuery<{ id: string }>({
        table: "user_sessions",
        action: "select",
        columns: "id",
        filters: [eq("id", payload.sid), eq("project_id", project.id), isNull("revoked_at")],
        maybeSingle: true,
      });
      if (!sesRes.data) {
        return { user: null, error: "Session has been revoked", status: 401 };
      }
    }

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("id", payload.sub), eq("project_id", project.id)],
      maybeSingle: true,
    });

    if (!userRes.data) {
      return { user: null, error: "User not found", status: 404 };
    }
    if (userRes.data.status !== "active") {
      return { user: null, error: `Account is ${userRes.data.status}`, status: 403 };
    }

    return { user: userRes.data, payload };
  } catch {
    return { user: null, error: "Invalid or expired access token", status: 401 };
  }
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");
  const { project, error, status } = await resolveProjectFromRequest(req);
  if (!project) {
    return jsonWithCors({ error }, { status: status ?? 401, origin });
  }

  const auth = await authenticateBearer(req, project);
  if (!auth.user) {
    return jsonWithCors({ error: auth.error }, { status: auth.status ?? 401, origin });
  }

  return jsonWithCors({ user: serializeEndUser(auth.user) }, { origin });
}

export async function PATCH(req: NextRequest) {
  const origin = req.headers.get("origin");
  const { project, error, status } = await resolveProjectFromRequest(req);
  if (!project) {
    return jsonWithCors({ error }, { status: status ?? 401, origin });
  }

  const auth = await authenticateBearer(req, project);
  if (!auth.user) {
    return jsonWithCors({ error: auth.error }, { status: auth.status ?? 401, origin });
  }

  const body = (await req.json()) as {
    displayName?: string | null;
    avatarUrl?: string | null;
    metadata?: Record<string, unknown>;
  };

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.displayName !== undefined) patch.display_name = body.displayName?.trim() || null;
  if (body.avatarUrl !== undefined) patch.avatar_url = body.avatarUrl?.trim() || null;
  if (body.metadata && typeof body.metadata === "object") {
    patch.metadata = { ...(auth.user.metadata ?? {}), ...body.metadata };
  }

  const updated = await dbQuery<EndUser>({
    table: "end_users",
    action: "update",
    filters: [eq("id", auth.user.id), eq("project_id", project.id)],
    data: patch,
    single: true,
  });

  if (updated.error || !updated.data) {
    return jsonWithCors({ error: "Failed to update profile" }, { status: 500, origin });
  }

  return jsonWithCors({ user: serializeEndUser(updated.data) }, { origin });
}
