import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isStravaConfigured, STRAVA_COOKIES } from "@/lib/strava";

export async function GET() {
  const configured = isStravaConfigured();
  if (!configured) {
    return NextResponse.json(
      { configured: false, connected: false, athleteName: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const cookieStore = await cookies();
  const hasAccessToken = Boolean(cookieStore.get(STRAVA_COOKIES.accessToken)?.value);
  const hasRefreshToken = Boolean(cookieStore.get(STRAVA_COOKIES.refreshToken)?.value);
  const connected = hasAccessToken || hasRefreshToken;
  const athleteName = connected
    ? (cookieStore.get(STRAVA_COOKIES.athleteName)?.value ?? null)
    : null;

  return NextResponse.json(
    { configured, connected, athleteName },
    { headers: { "Cache-Control": "no-store" } }
  );
}
