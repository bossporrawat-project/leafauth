import { NextRequest } from "next/server";
import { corsPreflight, getClientIp, jsonWithCors } from "@/lib/cors";
import { generateOtpCode, hashPassword, newId, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { sendAuthEmail } from "@/lib/email";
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
      displayName?: string;
      metadata?: Record<string, unknown>;
    };

    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) {
      return jsonWithCors({ error }, { status: status ?? 401, origin });
    }

    const authConfig = { ...DEFAULT_AUTH_CONFIG, ...(project.auth_config ?? {}) };
    if (!authConfig.allowSignUp || !authConfig.enableEmailPassword) {
      return jsonWithCors({ error: "Email/password sign-up is disabled for this project" }, { status: 403, origin });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimit(`signup:${project.id}:${ip}`, 15, 300);
    if (!rl.allowed) {
      return jsonWithCors(
        { error: `Too many sign-up attempts. Please retry in ${rl.retryAfterSec}s.` },
        { status: 429, origin },
      );
    }

    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";
    const displayName = body.displayName?.trim() || null;

    if (!isValidEmail(email)) {
      return jsonWithCors({ error: "Please enter a valid email address" }, { status: 400, origin });
    }
    if (password.length < 8) {
      return jsonWithCors({ error: "Password must be at least 8 characters" }, { status: 400, origin });
    }

    const existing = await dbQuery<{ id: string }>({
      table: "end_users",
      action: "select",
      columns: "id",
      filters: [eq("project_id", project.id), eq("email", email)],
      maybeSingle: true,
    });

    if (existing.data) {
      return jsonWithCors({ error: "An account with this email already exists" }, { status: 409, origin });
    }

    const passwordHash = await hashPassword(password);
    const userId = newId("usr");

    const createRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "insert",
      data: {
        id: userId,
        project_id: project.id,
        email,
        display_name: displayName,
        password_hash: passwordHash,
        email_verified: false,
        metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
        app_metadata: { provider: "email" },
        status: "active",
      },
      single: true,
    });

    if (createRes.error || !createRes.data) {
      return jsonWithCors({ error: createRes.error?.message || "Failed to create account" }, { status: 500, origin });
    }

    const user = createRes.data;
    let verificationPreview: { deliveredVia: "resend" | "sandbox"; previewCode?: string } | undefined;

    if (authConfig.enableEmailVerification) {
      const code = generateOtpCode();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await dbQuery({
        table: "verification_tokens",
        action: "insert",
        data: {
          id: newId("tok"),
          project_id: project.id,
          user_id: user.id,
          email,
          type: "email_verify",
          token_hash: sha256Hex(`${project.id}:email_verify:${email}:${code}`),
          expires_at: expiresAt,
        },
      });
      verificationPreview = await sendAuthEmail({
        project,
        to: email,
        subject: `Verify your email for ${project.theme_config?.brandName || project.name}`,
        code,
        actionLabel: "Use this 6-digit verification code to verify your email address:",
        expiresMinutes: 15,
      });
    }

    const session = await issueUserSession(project, user, req);
    await writeAuditLog({
      projectId: project.id,
      userId: user.id,
      event: "user.signup",
      req,
      details: { method: "password", email },
    });

    return jsonWithCors(
      {
        ...session,
        emailVerificationSent: Boolean(verificationPreview),
        ...(verificationPreview?.previewCode ? { sandboxPreviewCode: verificationPreview.previewCode } : {}),
      },
      { status: 201, origin },
    );
  } catch (err) {
    return jsonWithCors(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400, origin },
    );
  }
}
