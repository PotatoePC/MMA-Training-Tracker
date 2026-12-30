import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  buildStravaAuthUrl,
  getAppBaseUrl,
  getStravaRedirectUri,
  isStravaConfigured,
  setStravaOAuthStateCookie,
} from "@/lib/strava";

export async function GET(request: Request) {
  if (!isStravaConfigured()) {
    return NextResponse.redirect(`${getAppBaseUrl(request.url)}/?strava=not_configured`);
  }

  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = getStravaRedirectUri(request.url);
  const authUrl = buildStravaAuthUrl(redirectUri, state);

  const response = NextResponse.redirect(authUrl);
  setStravaOAuthStateCookie(response, state);
  return response;
}
