import { NextRequest, NextResponse } from "next/server";
import { verifyPassword } from "@/lib/crypto";
import { dbQuery, eq } from "@/lib/db";
import { createDeveloperSession } from "@/lib/developer-auth";
import { isValidEmail, normalizeEmail } from "@/lib/project-auth";
import type { Developer } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";

    if (!isValidEmail(email) || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const res = await dbQuery<Developer>({
      table: "developers",
      action: "select",
      filters: [eq("email", email)],
      maybeSingle: true,
    });

    if (!res.data) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const valid = await verifyPassword(password, res.data.password_hash);
    if (!valid) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    await createDeveloperSession(res.data.id, req);

    const { password_hash: _pw, ...developer } = res.data;
    void _pw;
    return NextResponse.json({ developer });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 },
    );
  }
}
