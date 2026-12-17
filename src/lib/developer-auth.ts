import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { generateOpaqueToken, newId, sha256Hex } from "./crypto";
import { dbQuery, eq, gt, isNull } from "./db";
import { getClientIp } from "./cors";
import type { Developer } from "./types";

export const DEV_SESSION_COOKIE = "leafauth_dev_session";
const DEV_SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days

export async function createDeveloperSession(developerId: string, req: NextRequest) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + DEV_SESSION_TTL_SEC * 1000).toISOString();

  await dbQuery({
    table: "developer_sessions",
    action: "insert",
    data: {
      id: newId("dses"),
      developer_id: developerId,
      token_hash: tokenHash,
      ip_address: getClientIp(req),
      user_agent: req.headers.get("user-agent") ?? null,
      expires_at: expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(DEV_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DEV_SESSION_TTL_SEC,
  });

  return { expiresAt };
}

export async function clearDeveloperSession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(DEV_SESSION_COOKIE)?.value;
  if (rawToken) {
    await dbQuery({
      table: "developer_sessions",
      action: "update",
      filters: [eq("token_hash", sha256Hex(rawToken))],
      data: { revoked_at: new Date().toISOString() },
    });
  }
  cookieStore.delete(DEV_SESSION_COOKIE);
}

export async function getCurrentDeveloper(): Promise<Omit<Developer, "password_hash"> | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(DEV_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const sessionRes = await dbQuery<{ developer_id: string }>({
    table: "developer_sessions",
    action: "select",
    columns: "developer_id",
    filters: [
      eq("token_hash", sha256Hex(rawToken)),
      isNull("revoked_at"),
      gt("expires_at", new Date().toISOString()),
    ],
    maybeSingle: true,
  });

  if (sessionRes.error || !sessionRes.data) return null;

  const devRes = await dbQuery<Omit<Developer, "password_hash">>({
    table: "developers",
    action: "select",
    columns: "id,email,name,plan,created_at,updated_at",
    filters: [eq("id", sessionRes.data.developer_id)],
    maybeSingle: true,
  });

  if (devRes.error || !devRes.data) return null;
  return devRes.data;
}
