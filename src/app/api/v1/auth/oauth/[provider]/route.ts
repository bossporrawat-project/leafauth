import { NextRequest, NextResponse } from "next/server";
import { getAppOrigin, isOriginAllowed } from "@/lib/cors";
import { generateOpaqueToken, newId, sha256Hex } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import type { Project } from "@/lib/types";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (provider !== "google" && provider !== "github") {
    return NextResponse.json({ error: "Unsupported OAuth provider" }, { status: 400 });
  }

  const projectKey = req.nextUrl.searchParams.get("projectKey") || "";
  const mode = req.nextUrl.searchParams.get("mode") === "redirect" ? "redirect" : "popup";
  const redirectTo = req.nextUrl.searchParams.get("redirectTo") || "";
  const openerOrigin = req.nextUrl.searchParams.get("openerOrigin") || "";

  const res = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("publishable_key", projectKey)],
    maybeSingle: true,
  });

  if (res.error || !res.data) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const project = res.data;
  const appOrigin = getAppOrigin(req);

  if (openerOrigin && !isOriginAllowed(openerOrigin, project, appOrigin)) {
    return NextResponse.json({ error: `Origin '${openerOrigin}' is not allowed` }, { status: 403 });
  }

  const clientId =
    provider === "google"
      ? project.auth_config?.googleClientId || process.env.GOOGLE_CLIENT_ID
      : project.auth_config?.githubClientId || process.env.GITHUB_CLIENT_ID;

  const enabled =
    provider === "google" ? project.auth_config?.enableGoogle : project.auth_config?.enableGithub;

  if (!enabled || !clientId) {
    return NextResponse.json(
      { error: `${provider} OAuth is not configured for this project. Configure Client ID & Secret in LeafAuth Dashboard.` },
      { status: 400 },
    );
  }

  const state = generateOpaqueToken(24);
  const callbackUrl = `${appOrigin}/api/v1/auth/oauth/${provider}/callback`;

  await dbQuery({
    table: "verification_tokens",
    action: "insert",
    data: {
      id: newId("tok"),
      project_id: project.id,
      email: `oauth:${provider}`,
      type: "oauth_state",
      token_hash: sha256Hex(state),
      payload: {
        provider,
        projectKey: project.publishable_key,
        mode,
        redirectTo,
        openerOrigin: openerOrigin || appOrigin,
      },
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    },
  });

  if (provider === "google") {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    });
    return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: "read:user user:email",
    state,
  });
  return NextResponse.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
}
