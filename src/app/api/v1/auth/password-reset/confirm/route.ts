import { NextRequest } from "next/server";
import { corsPreflight, jsonWithCors } from "@/lib/cors";
import { hashPassword, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import { isValidEmail, normalizeEmail, resolveProjectFromRequest, writeAuditLog } from "@/lib/project-auth";
import type { EndUser, VerificationToken } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as {
      projectKey?: string;
      email?: string;
      code?: string;
      newPassword?: string;
    };
    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) return jsonWithCors({ error }, { status: status ?? 401, origin });

    const email = normalizeEmail(body.email ?? "");
    const code = (body.code ?? "").trim();
    const newPassword = body.newPassword ?? "";

    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return jsonWithCors({ error: "Valid email and 6-digit code are required" }, { status: 400, origin });
    }
    if (newPassword.length < 8) {
      return jsonWithCors({ error: "New password must be at least 8 characters" }, { status: 400, origin });
    }

    const tokenHash = sha256Hex(`${project.id}:password_reset:${email}:${code}`);
    const tokenRes = await dbQuery<VerificationToken>({
      table: "verification_tokens",
      action: "select",
      filters: [
        eq("project_id", project.id),
        eq("email", email),
        eq("type", "password_reset"),
        eq("token_hash", tokenHash),
        isNull("used_at"),
        gt("expires_at", new Date().toISOString()),
      ],
      maybeSingle: true,
    });

    if (!tokenRes.data) {
      return jsonWithCors({ error: "Invalid or expired reset code" }, { status: 400, origin });
    }

    const now = new Date().toISOString();
    const passwordHash = await hashPassword(newPassword);

    await dbQuery({
      table: "verification_tokens",
      action: "update",
      filters: [eq("id", tokenRes.data.id)],
      data: { used_at: now },
    });

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "update",
      filters: [eq("project_id", project.id), eq("email", email)],
      data: { password_hash: passwordHash, email_verified: true, updated_at: now },
      single: true,
    });

    if (userRes.data) {
      // Revoke all existing sessions on password change
      await dbQuery({
        table: "user_sessions",
        action: "update",
        filters: [eq("project_id", project.id), eq("user_id", userRes.data.id)],
        data: { revoked_at: now },
      });

      await writeAuditLog({
        projectId: project.id,
        userId: userRes.data.id,
        event: "password_reset.completed",
        req,
        details: { email },
      });
    }

    return jsonWithCors({ reset: true }, { origin });
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
