import { NextRequest } from "next/server";
import { corsPreflight, getClientIp, jsonWithCors } from "@/lib/cors";
import { verifyPassword } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import {
  isValidEmail,
  issueUserSession,
  normalizeEmail,
  resolveProjectFromRequest,
  writeAuditLog,
} from "@/lib/project-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEFAULT_AUTH_CONFIG, type EndUser } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as {
      projectKey?: string;
      email?: string;
      password?: string;
    };

    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) {
      return jsonWithCors({ error }, { status: status ?? 401, origin });
    }

    const authConfig = { ...DEFAULT_AUTH_CONFIG, ...(project.auth_config ?? {}) };
    if (!authConfig.enableEmailPassword) {
      return jsonWithCors({ error: "Email/password sign-in is disabled for this project" }, { status: 403, origin });
    }

    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";
    if (!isValidEmail(email) || !password) {
      return jsonWithCors({ error: "Email and password are required" }, { status: 400, origin });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimit(`signin:${project.id}:${ip}:${email}`, 12, 300);
    if (!rl.allowed) {
      return jsonWithCors(
        { error: `Too many sign-in attempts. Please retry in ${rl.retryAfterSec}s.` },
        { status: 429, origin },
      );
    }

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("project_id", project.id), eq("email", email)],
      maybeSingle: true,
    });

    const user = userRes.data;
    if (!user || !user.password_hash) {
      await writeAuditLog({
        projectId: project.id,
        event: "user.signin.failed",
        status: "failure",
        req,
        details: { email, reason: "invalid_credentials" },
      });
      return jsonWithCors({ error: "Invalid email or password" }, { status: 401, origin });
    }

    if (user.status !== "active") {
      return jsonWithCors({ error: `This account is currently ${user.status}` }, { status: 403, origin });
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      await writeAuditLog({
        projectId: project.id,
        userId: user.id,
        event: "user.signin.failed",
        status: "failure",
        req,
        details: { email, reason: "wrong_password" },
      });
      return jsonWithCors({ error: "Invalid email or password" }, { status: 401, origin });
    }

    const session = await issueUserSession(project, user, req);
    await writeAuditLog({
      projectId: project.id,
      userId: user.id,
      event: "user.signin",
      req,
      details: { method: "password", email },
    });

    return jsonWithCors(session, { origin });
  } catch (err) {
    return jsonWithCors(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400, origin },
    );
  }
}
