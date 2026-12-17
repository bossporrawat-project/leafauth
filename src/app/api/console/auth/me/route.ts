import { NextResponse } from "next/server";
import { getCurrentDeveloper } from "@/lib/developer-auth";

export async function GET() {
  const developer = await getCurrentDeveloper();
  if (!developer) {
    return NextResponse.json({ developer: null }, { status: 401 });
  }
  return NextResponse.json({ developer });
}
