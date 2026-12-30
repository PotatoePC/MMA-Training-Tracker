import { NextResponse } from "next/server";
import { clearStravaCookies } from "@/lib/strava";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  clearStravaCookies(response);
  return response;
}
