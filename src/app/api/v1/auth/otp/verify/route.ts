import { NextRequest } from "next/server";
import { corsPreflight, getClientIp, jsonWithCors } from "@/lib/cors";
import { newId, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import {
  isValidEmail,
  issueUserSession,
  normalizeEmail,
  resolveProjectFromRequest,
  writeAuditLog,
} from "@/lib/project-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEFAULT_AUTH_CONFIG, type EndUser, type VerificationToken } from "@/lib/types";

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
      displayName?: string;
    };

    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) return jsonWithCors({ error }, { status: status ?? 401, origin });

    const email = normalizeEmail(body.email ?? "");
    const code = (body.code ?? "").trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return jsonWithCors({ error: "Valid email and 6-digit code are required" }, { status: 400, origin });
    }

    const rl = await checkRateLimit(`otp_verify:${project.id}:${getClientIp(req)}:${email}`, 10, 300);
    if (!rl.allowed) {
      return jsonWithCors({ error: `Too many attempts. Retry in ${rl.retryAfterSec}s.` }, { status: 429, origin });
    }

    const tokenHash = sha256Hex(`${project.id}:otp_signin:${email}:${code}`);
    const tokenRes = await dbQuery<VerificationToken>({
      table: "verification_tokens",
      action: "select",
      filters: [
        eq("project_id", project.id),
        eq("email", email),
        eq("type", "otp_signin"),
        eq("token_hash", tokenHash),
        isNull("used_at"),
        gt("expires_at", new Date().toISOString()),
      ],
      maybeSingle: true,
    });

    if (!tokenRes.data) {
      await writeAuditLog({
        projectId: project.id,
        event: "otp.verify.failed",
        status: "failure",
        req,
        details: { email },
      });
      return jsonWithCors({ error: "Invalid or expired verification code" }, { status: 401, origin });
    }

    // Consume token atomically
    await dbQuery({
      table: "verification_tokens",
      action: "update",
      filters: [eq("id", tokenRes.data.id)],
      data: { used_at: new Date().toISOString() },
    });

    let userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("project_id", project.id), eq("email", email)],
      maybeSingle: true,
    });

    const authConfig = { ...DEFAULT_AUTH_CONFIG, ...(project.auth_config ?? {}) };
    let user = userRes.data;

    if (!user) {
      if (!authConfig.allowSignUp) {
        return jsonWithCors({ error: "Account registration is disabled for this project" }, { status: 403, origin });
      }
      const created = await dbQuery<EndUser>({
        table: "end_users",
        action: "insert",
        data: {
          id: newId("usr"),
          project_id: project.id,
          email,
          display_name: body.displayName?.trim() || null,
          email_verified: true,
          metadata: {},
          app_metadata: { provider: "otp" },
          status: "active",
        },
        single: true,
      });
      if (created.error || !created.data) {
        return jsonWithCors({ error: "Failed to provision account" }, { status: 500, origin });
      }
      user = created.data;
    } else {
      if (user.status !== "active") {
        return jsonWithCors({ error: `Account is currently ${user.status}` }, { status: 403, origin });
      }
      if (!user.email_verified) {
        await dbQuery({
          table: "end_users",
          action: "update",
          filters: [eq("id", user.id)],
          data: { email_verified: true, updated_at: new Date().toISOString() },
        });
        user = { ...user, email_verified: true };
      }
    }

    const session = await issueUserSession(project, user, req);
    await writeAuditLog({
      projectId: project.id,
      userId: user.id,
      event: "user.signin",
      req,
      details: { method: "otp", email },
    });

    return jsonWithCors(session, { origin });
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
