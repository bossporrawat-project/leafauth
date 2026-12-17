import { decryptSecret } from "./crypto";
import type { Project } from "./types";

export interface SendEmailInput {
  project: Project;
  to: string;
  subject: string;
  code: string;
  actionLabel: string;
  expiresMinutes: number;
}

export interface SendEmailResult {
  deliveredVia: "resend" | "sandbox";
  previewCode?: string;
}

export async function sendAuthEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const { project, to, subject, code, actionLabel, expiresMinutes } = input;
  const brandName = project.theme_config?.brandName || project.name;
  const accent = project.theme_config?.accentColor || "#0f766e";

  let apiKey = process.env.RESEND_API_KEY || "";
  if (project.oauth_secrets_enc?.resendApiKeyEnc) {
    try {
      apiKey = decryptSecret(project.oauth_secrets_enc.resendApiKeyEnc);
    } catch {
      // Fallback to platform key if project secret decryption fails
    }
  }

  const fromEmail =
    project.oauth_secrets_enc?.resendFromEmail ||
    process.env.RESEND_FROM_EMAIL ||
    `${brandName} <onboarding@resend.dev>`;

  if (apiKey) {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; color: #0f172a;">
        <h2 style="margin: 0 0 8px; font-size: 20px;">${brandName}</h2>
        <p style="margin: 0 0 24px; color: #475569; font-size: 14px;">${actionLabel}</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: ${accent}; font-family: ui-monospace, monospace;">${code}</div>
        </div>
        <p style="margin: 0; color: #64748b; font-size: 13px;">This code expires in ${expiresMinutes} minutes. If you did not request this, you can safely ignore this email.</p>
      </div>
    `;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
      }),
    });

    if (res.ok) {
      return { deliveredVia: "resend" };
    }
  }

  return {
    deliveredVia: "sandbox",
    previewCode: project.auth_config?.sandboxEmailPreview !== false ? code : undefined,
  };
}
