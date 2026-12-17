import { NextRequest, NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/cors";
import { decryptSecret, generateOpaqueToken, newId, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq, gt, isNull } from "@/lib/db";
import { normalizeEmail, writeAuditLog } from "@/lib/project-auth";
import type { EndUser, Project, UserIdentity, VerificationToken } from "@/lib/types";

function renderPopupBridgeHtml(payload: Record<string, unknown>, targetOrigin: string) {
  const safePayload = JSON.stringify(payload).replace(/</g, "\\u003c");
  const safeOrigin = JSON.stringify(targetOrigin);
  return `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>LeafAuth Sign In</title></head>
  <body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f8fafc;color:#0f172a;">
    <div style="text-align:center;">
      <p style="font-size:15px;font-weight:600;">Completing sign-in...</p>
      <p style="font-size:13px;color:#64748b;">You can close this window if it does not close automatically.</p>
    </div>
    <script>
      (function () {
        var msg = ${safePayload};
        var origin = ${safeOrigin};
        if (window.opener) {
          window.opener.postMessage(msg, origin || "*");
          setTimeout(function () { window.close(); }, 150);
        }
      })();
    </script>
  </body>
</html>`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (provider !== "google" && provider !== "github") {
    return NextResponse.json({ error: "Unsupported provider" }, { status: 400 });
  }

  const code = req.nextUrl.searchParams.get("code") || "";
  const state = req.nextUrl.searchParams.get("state") || "";
  const oauthError = req.nextUrl.searchParams.get("error");

  if (!state) {
    return NextResponse.json({ error: "Missing OAuth state" }, { status: 400 });
  }

  const stateRes = await dbQuery<VerificationToken>({
    table: "verification_tokens",
    action: "select",
    filters: [
      eq("type", "oauth_state"),
      eq("token_hash", sha256Hex(state)),
      isNull("used_at"),
      gt("expires_at", new Date().toISOString()),
    ],
    maybeSingle: true,
  });

  if (!stateRes.data) {
    return NextResponse.json({ error: "Invalid or expired OAuth state" }, { status: 400 });
  }

  const stateRow = stateRes.data;
  const payload = stateRow.payload as {
    provider: "google" | "github";
    projectKey: string;
    mode: "popup" | "redirect";
    redirectTo?: string;
    openerOrigin?: string;
  };

  await dbQuery({
    table: "verification_tokens",
    action: "update",
    filters: [eq("id", stateRow.id)],
    data: { used_at: new Date().toISOString() },
  });

  const targetOrigin = payload.openerOrigin || getAppOrigin(req);

  if (oauthError || !code) {
    const errMsg = oauthError || "Authorization was canceled";
    if (payload.mode === "redirect" && payload.redirectTo) {
      const url = new URL(payload.redirectTo);
      url.searchParams.set("leafauth_error", errMsg);
      return NextResponse.redirect(url.toString());
    }
    return new NextResponse(
      renderPopupBridgeHtml({ type: "leafauth:oauth", error: errMsg }, targetOrigin),
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  const projRes = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("id", stateRow.project_id)],
    maybeSingle: true,
  });

  if (!projRes.data) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const project = projRes.data;
  const callbackUrl = `${getAppOrigin(req)}/api/v1/auth/oauth/${provider}/callback`;

  try {
    let providerUserId = "";
    let email = "";
    let displayName: string | null = null;
    let avatarUrl: string | null = null;
    let profileData: Record<string, unknown> = {};

    if (provider === "google") {
      const clientId = project.auth_config?.googleClientId || process.env.GOOGLE_CLIENT_ID || "";
      const clientSecret = project.oauth_secrets_enc?.googleClientSecretEnc
        ? decryptSecret(project.oauth_secrets_enc.googleClientSecretEnc)
        : process.env.GOOGLE_CLIENT_SECRET || "";

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: callbackUrl,
          grant_type: "authorization_code",
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_description || "Google token exchange failed");
      }

      const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const profile = (await userInfoRes.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!profile.sub || !profile.email) {
        throw new Error("Google profile did not return email");
      }
      providerUserId = profile.sub;
      email = normalizeEmail(profile.email);
      displayName = profile.name ?? null;
      avatarUrl = profile.picture ?? null;
      profileData = profile as Record<string, unknown>;
    } else {
      const clientId = project.auth_config?.githubClientId || process.env.GITHUB_CLIENT_ID || "";
      const clientSecret = project.oauth_secrets_enc?.githubClientSecretEnc
        ? decryptSecret(project.oauth_secrets_enc.githubClientSecretEnc)
        : process.env.GITHUB_CLIENT_SECRET || "";

      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: callbackUrl,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_description || "GitHub token exchange failed");
      }

      const ghHeaders = {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "LeafAuth",
      };
      const [userRes, emailsRes] = await Promise.all([
        fetch("https://api.github.com/user", { headers: ghHeaders }),
        fetch("https://api.github.com/user/emails", { headers: ghHeaders }),
      ]);
      const ghUser = (await userRes.json()) as {
        id?: number;
        email?: string | null;
        name?: string | null;
        login?: string;
        avatar_url?: string | null;
      };
      const ghEmails = (await emailsRes.json().catch(() => [])) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;

      const primaryEmail =
        ghEmails.find((e) => e.primary && e.verified)?.email ||
        ghEmails.find((e) => e.verified)?.email ||
        ghUser.email ||
        "";

      if (!ghUser.id || !primaryEmail) {
        throw new Error("GitHub account did not expose a verified email");
      }

      providerUserId = String(ghUser.id);
      email = normalizeEmail(primaryEmail);
      displayName = ghUser.name || ghUser.login || null;
      avatarUrl = ghUser.avatar_url ?? null;
      profileData = ghUser as Record<string, unknown>;
    }

    // Lookup existing identity or email user within this project
    const idnRes = await dbQuery<UserIdentity>({
      table: "user_identities",
      action: "select",
      filters: [
        eq("project_id", project.id),
        eq("provider", provider),
        eq("provider_user_id", providerUserId),
      ],
      maybeSingle: true,
    });

    let user: EndUser | null = null;
    if (idnRes.data) {
      const uRes = await dbQuery<EndUser>({
        table: "end_users",
        action: "select",
        filters: [eq("id", idnRes.data.user_id)],
        maybeSingle: true,
      });
      user = uRes.data;
    }

    if (!user) {
      const byEmail = await dbQuery<EndUser>({
        table: "end_users",
        action: "select",
        filters: [eq("project_id", project.id), eq("email", email)],
        maybeSingle: true,
      });

      if (byEmail.data) {
        user = byEmail.data;
        await dbQuery({
          table: "end_users",
          action: "update",
          filters: [eq("id", user.id)],
          data: {
            email_verified: true,
            display_name: user.display_name || displayName,
            avatar_url: user.avatar_url || avatarUrl,
            updated_at: new Date().toISOString(),
          },
        });
      } else {
        const created = await dbQuery<EndUser>({
          table: "end_users",
          action: "insert",
          data: {
            id: newId("usr"),
            project_id: project.id,
            email,
            display_name: displayName,
            avatar_url: avatarUrl,
            email_verified: true,
            metadata: {},
            app_metadata: { provider },
            status: "active",
          },
          single: true,
        });
        if (!created.data) throw new Error("Failed to create OAuth user");
        user = created.data;
      }

      await dbQuery({
        table: "user_identities",
        action: "upsert",
        onConflict: "project_id,provider,provider_user_id",
        data: {
          id: newId("idn"),
          project_id: project.id,
          user_id: user.id,
          provider,
          provider_user_id: providerUserId,
          provider_email: email,
          profile_data: profileData,
        },
      });
    }

    const exchangeCode = generateOpaqueToken(32);
    await dbQuery({
      table: "verification_tokens",
      action: "insert",
      data: {
        id: newId("tok"),
        project_id: project.id,
        user_id: user.id,
        email: user.email,
        type: "oauth_exchange",
        token_hash: sha256Hex(exchangeCode),
        payload: { provider },
        expires_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      },
    });

    await writeAuditLog({
      projectId: project.id,
      userId: user.id,
      event: `oauth.${provider}.authenticated`,
      req,
      details: { email },
    });

    if (payload.mode === "redirect" && payload.redirectTo) {
      const url = new URL(payload.redirectTo);
      url.searchParams.set("leafauth_code", exchangeCode);
      return NextResponse.redirect(url.toString());
    }

    return new NextResponse(
      renderPopupBridgeHtml({ type: "leafauth:oauth", code: exchangeCode, provider }, targetOrigin),
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "OAuth callback failed";
    if (payload.mode === "redirect" && payload.redirectTo) {
      const url = new URL(payload.redirectTo);
      url.searchParams.set("leafauth_error", errMsg);
      return NextResponse.redirect(url.toString());
    }
    return new NextResponse(
      renderPopupBridgeHtml({ type: "leafauth:oauth", error: errMsg }, targetOrigin),
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}
