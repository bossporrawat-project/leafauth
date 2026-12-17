import { NextRequest, NextResponse } from "next/server";
import { dbQuery, eq } from "@/lib/db";
import { getCurrentDeveloper } from "@/lib/developer-auth";
import { serializeEndUser } from "@/lib/project-auth";
import type { EndUser, Project } from "@/lib/types";

async function verifyOwnership(projectId: string, developerId: string) {
  const projRes = await dbQuery<Pick<Project, "id">>({
    table: "projects",
    action: "select",
    columns: "id",
    filters: [eq("id", projectId), eq("developer_id", developerId)],
    maybeSingle: true,
  });
  return Boolean(projRes.data);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, userId } = await context.params;
  if (!(await verifyOwnership(id, developer.id))) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = (await req.json()) as {
    status?: "active" | "banned" | "disabled";
    emailVerified?: boolean;
    revokeAllSessions?: boolean;
    appMetadata?: Record<string, unknown>;
  };

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };

  if (body.status && ["active", "banned", "disabled"].includes(body.status)) {
    patch.status = body.status;
  }
  if (typeof body.emailVerified === "boolean") {
    patch.email_verified = body.emailVerified;
  }
  if (body.appMetadata && typeof body.appMetadata === "object") {
    patch.app_metadata = body.appMetadata;
  }

  if (body.revokeAllSessions || body.status === "banned" || body.status === "disabled") {
    await dbQuery({
      table: "user_sessions",
      action: "update",
      filters: [eq("project_id", id), eq("user_id", userId)],
      data: { revoked_at: now },
    });
  }

  const updated = await dbQuery<EndUser>({
    table: "end_users",
    action: "update",
    filters: [eq("id", userId), eq("project_id", id)],
    data: patch,
    single: true,
  });

  if (updated.error || !updated.data) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ user: serializeEndUser(updated.data) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, userId } = await context.params;
  if (!(await verifyOwnership(id, developer.id))) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await dbQuery({
    table: "end_users",
    action: "delete",
    filters: [eq("id", userId), eq("project_id", id)],
  });

  return NextResponse.json({ deleted: true });
}
