import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  clearStravaOAuthStateCookie,
  exchangeStravaCode,
  getAppBaseUrl,
  isStravaConfigured,
  setStravaTokenCookies,
  STRAVA_COOKIES,
} from "@/lib/strava";

function statesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl(request.url);
  const redirectWithCleanup = (status: "connected" | "error" | "not_configured") => {
    const res = NextResponse.redirect(`${baseUrl}/?strava=${status}`);
    clearStravaOAuthStateCookie(res);
    return res;
  };

  if (!isStravaConfigured()) {
    return redirectWithCleanup("not_configured");
  }

  const { searchParams } = new URL(request.url);
  const error = searchParams.get("error");
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (error || !code || !state) {
    return redirectWithCleanup("error");
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STRAVA_COOKIES.oauthState)?.value;

  if (!expectedState || !statesMatch(state, expectedState)) {
    return redirectWithCleanup("error");
  }

  try {
    const tokens = await exchangeStravaCode(code);
    const response = redirectWithCleanup("connected");
    setStravaTokenCookies(response, tokens);
    return response;
  } catch {
    return redirectWithCleanup("error");
  }
}
