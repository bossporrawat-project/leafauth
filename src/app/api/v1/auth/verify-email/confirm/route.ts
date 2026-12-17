import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import {
  isValidEmail,
  normalizeEmail,
  resolveProjectFromRequest,
  serializeEndUser,
  writeAuditLog,
} from "@/lib/project-auth";
import type { EndUser, VerificationToken } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as { projectKey?: string; email?: string; code?: string };
    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) return jsonWithCors({ error }, { status: status ?? 401, origin });

    const email = normalizeEmail(body.email ?? "");
    const code = (body.code ?? "").trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return jsonWithCors({ error: "Valid email and 6-digit code are required" }, { status: 400, origin });
    }

    const tokenHash = sha256Hex(`${project.id}:email_verify:${email}:${code}`);
    const tokenRes = await dbQuery<VerificationToken>({
      table: "verification_tokens",
      action: "select",
      filters: [
        eq("project_id", project.id),
        eq("email", email),
        eq("type", "email_verify"),
        eq("token_hash", tokenHash),
        isNull("used_at"),
        gt("expires_at", new Date().toISOString()),
      ],
      maybeSingle: true,
    });

    if (!tokenRes.data) {
      return jsonWithCors({ error: "Invalid or expired verification code" }, { status: 400, origin });
    }

    const now = new Date().toISOString();
    await dbQuery({
      table: "verification_tokens",
      action: "update",
      filters: [eq("id", tokenRes.data.id)],
      data: { used_at: now },
    });

    const updated = await dbQuery<EndUser>({
      table: "end_users",
      action: "update",
      filters: [eq("project_id", project.id), eq("email", email)],
      data: { email_verified: true, updated_at: now },
      single: true,
    });

    if (updated.data) {
      await writeAuditLog({
        projectId: project.id,
        userId: updated.data.id,
        event: "user.email_verified",
        req,
        details: { email },
      });
    }

    return jsonWithCors(
      { verified: true, user: updated.data ? serializeEndUser(updated.data) : null },
      { origin },
    );
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
