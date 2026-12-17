import { NextRequest } from "next/server";
import { corsPreflight, getClientIp, jsonWithCors } from "@/lib/cors";
import { generateOtpCode, newId, sha256Hex } from "@/lib/crypto";
import { dbQuery } from "@/lib/db";
import { sendAuthEmail } from "@/lib/email";
import { isValidEmail, normalizeEmail, resolveProjectFromRequest, writeAuditLog } from "@/lib/project-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEFAULT_AUTH_CONFIG } from "@/lib/types";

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
    if (!authConfig.enableOtp) {
      return jsonWithCors({ error: "OTP magic code sign-in is disabled for this project" }, { status: 403, origin });
    }

    const email = normalizeEmail(body.email ?? "");
    if (!isValidEmail(email)) {
      return jsonWithCors({ error: "Please enter a valid email address" }, { status: 400, origin });
    }

    const rl = await checkRateLimit(`otp:${project.id}:${getClientIp(req)}:${email}`, 6, 300);
    if (!rl.allowed) {
      return jsonWithCors(
        { error: `Too many OTP requests. Retry in ${rl.retryAfterSec}s.` },
        { status: 429, origin },
      );
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await dbQuery({
      table: "verification_tokens",
      action: "insert",
      data: {
        id: newId("tok"),
        project_id: project.id,
        email,
        type: "otp_signin",
        token_hash: sha256Hex(`${project.id}:otp_signin:${email}:${code}`),
        expires_at: expiresAt,
      },
    });

    const delivery = await sendAuthEmail({
      project,
      to: email,
      subject: `Your sign-in code for ${project.theme_config?.brandName || project.name}`,
      code,
      actionLabel: "Enter this 6-digit one-time code to sign in:",
      expiresMinutes: 10,
    });

    await writeAuditLog({
      projectId: project.id,
      event: "otp.requested",
      req,
      details: { email, deliveredVia: delivery.deliveredVia },
    });

    return jsonWithCors(
      {
        sent: true,
        deliveredVia: delivery.deliveredVia,
        expiresInSec: 600,
        ...(delivery.previewCode ? { sandboxPreviewCode: delivery.previewCode } : {}),
      },
      { origin },
    );
  } catch (err) {
    return jsonWithCors({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400, origin });
  }
}
