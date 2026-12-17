import { NextResponse } from "next/server";
import { clearDeveloperSession } from "@/lib/developer-auth";

export async function POST() {
  await clearDeveloperSession();
  return NextResponse.json({ success: true });
}
