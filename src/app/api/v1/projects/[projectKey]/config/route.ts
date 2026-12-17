import { NextRequest } from "next/server";
import { corsPreflight, getAppOrigin, isOriginAllowed, jsonWithCors } from "@/lib/cors";
import { dbQuery, eq } from "@/lib/db";
import { DEFAULT_AUTH_CONFIG, DEFAULT_THEME_CONFIG, type Project } from "@/lib/types";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectKey: string }> },
) {
  const origin = req.headers.get("origin");
  const { projectKey } = await context.params;

  const res = await dbQuery<Project>({
    table: "projects",
    action: "select",
    filters: [eq("publishable_key", projectKey)],
    maybeSingle: true,
  });

  if (res.error || !res.data) {
    return jsonWithCors({ error: "Project not found" }, { status: 404, origin });
  }

  const project = res.data;
  if (!isOriginAllowed(origin, project, getAppOrigin(req))) {
    return jsonWithCors(
      { error: `Origin '${origin}' is not allowed for this project` },
      { status: 403, origin },
    );
  }

  const authConfig = { ...DEFAULT_AUTH_CONFIG, ...(project.auth_config ?? {}) };
  const themeConfig = { ...DEFAULT_THEME_CONFIG, ...(project.theme_config ?? {}) };

  return jsonWithCors(
    {
      projectId: project.id,
      name: project.name,
      publishableKey: project.publishable_key,
      theme: themeConfig,
      auth: {
        enableEmailPassword: authConfig.enableEmailPassword,
        enableOtp: authConfig.enableOtp,
        enableEmailVerification: authConfig.enableEmailVerification,
        enablePasswordReset: authConfig.enablePasswordReset,
        enableGoogle: Boolean(authConfig.enableGoogle && (authConfig.googleClientId || process.env.GOOGLE_CLIENT_ID)),
        enableGithub: Boolean(authConfig.enableGithub && (authConfig.githubClientId || process.env.GITHUB_CLIENT_ID)),
        allowSignUp: authConfig.allowSignUp,
        sandboxEmailPreview: authConfig.sandboxEmailPreview,
      },
      jwksUrl: `${getAppOrigin(req)}/api/v1/projects/${project.publishable_key}/.well-known/jwks.json`,
    },
    { origin },
  );
}
