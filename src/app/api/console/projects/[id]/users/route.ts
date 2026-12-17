import { NextRequest, NextResponse } from "next/server";
import { dbQuery, eq, ilike } from "@/lib/db";
import { getCurrentDeveloper } from "@/lib/developer-auth";
import { serializeEndUser } from "@/lib/project-auth";
import type { EndUser, Project } from "@/lib/types";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const developer = await getCurrentDeveloper();
  if (!developer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const projRes = await dbQuery<Pick<Project, "id">>({
    table: "projects",
    action: "select",
    columns: "id",
    filters: [eq("id", id), eq("developer_id", developer.id)],
    maybeSingle: true,
  });
  if (!projRes.data) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const filters = [eq("project_id", id)];
  if (q) {
    filters.push(ilike("email", `%${q}%`));
  }

  const usersRes = await dbQuery<EndUser[]>({
    table: "end_users",
    action: "select",
    filters,
    order: [{ column: "created_at", ascending: false }],
    limit: 100,
  });

  if (usersRes.error) {
    return NextResponse.json({ error: usersRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    users: (usersRes.data ?? []).map(serializeEndUser),
  });
}
