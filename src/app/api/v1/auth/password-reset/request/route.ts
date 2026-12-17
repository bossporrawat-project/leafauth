import { NextRequest } from "next/server";
import { corsPreflight, getClientIp, jsonWithCors } from "@/lib/cors";
import { generateOtpCode, newId, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { sendAuthEmail } from "@/lib/email";
import { isValidEmail, normalizeEmail, resolveProjectFromRequest, writeAuditLog } from "@/lib/project-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEFAULT_AUTH_CONFIG, type EndUser } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  try {
    const body = (await req.json()) as { projectKey?: string; email?: string };
    const { project, error, status } = await resolveProjectFromRequest(req, body.projectKey);
    if (!project) return jsonWithCors({ error }, { status: status ?? 401, origin });

    const authConfig = { ...DEFAULT_AUTH_CONFIG, ...(project.auth_config ?? {}) };
    if (!authConfig.enablePasswordReset) {
      return jsonWithCors({ error: "Password reset is disabled for this project" }, { status: 403, origin });
    }

    const email = normalizeEmail(body.email ?? "");
    if (!isValidEmail(email)) {
      return jsonWithCors({ error: "Valid email is required" }, { status: 400, origin });
    }

    const rl = await checkRateLimit(`pwreset:${project.id}:${getClientIp(req)}:${email}`, 5, 300);
    if (!rl.allowed) {
      return jsonWithCors({ error: `Too many reset requests. Retry in ${rl.retryAfterSec}s.` }, { status: 429, origin });
    }

    const userRes = await dbQuery<EndUser>({
      table: "end_users",
      action: "select",
      filters: [eq("project_id", project.id), eq("email", email)],
      maybeSingle: true,
    });

    if (!userRes.data) {
      // Avoid account enumeration when sandbox preview is off
      return jsonWithCors({ sent: true }, { origin });
    }

    const code = generateOtpCode();
    await dbQuery({
      table: "verification_tokens",
      action: "insert",
      data: {
        id: newId("tok"),
        project_id: project.id,
        user_id: userRes.data.id,
        email,
        type: "password_reset",
        token_hash: sha256Hex(`${project.id}:password_reset:${email}:${code}`),
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      },
    });

    const delivery = await sendAuthEmail({
      project,
      to: email,
      subject: `Reset your password for ${project.theme_config?.brandName || project.name}`,
      code,
      actionLabel: "Enter this 6-digit code to reset your password:",
      expiresMinutes: 15,
    });

    await writeAuditLog({
      projectId: project.id,
      userId: userRes.data.id,
      event: "password_reset.requested",
      req,
      details: { email },
    });

    return jsonWithCors(
      {
        sent: true,
        deliveredVia: delivery.deliveredVia,
        ...(delivery.previewCode ? { sandboxPreviewCode: delivery.previewCode } : {}),
      },
      { origin },
    );
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
