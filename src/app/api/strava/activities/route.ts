import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  clearStravaCookies,
  fetchStravaActivities,
  formatStravaAthleteName,
  isStravaConfigured,
  mapStravaActivityToSession,
  refreshStravaToken,
  setStravaTokenCookies,
  STRAVA_COOKIES,
  StravaApiError,
  type StravaTokenResponse,
} from "@/lib/strava";

const TOKEN_EXPIRY_BUFFER_SECONDS = 60;

export async function GET(request: Request) {
  if (!isStravaConfigured()) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const cookieStore = await cookies();
  let accessToken = cookieStore.get(STRAVA_COOKIES.accessToken)?.value ?? "";
  const refreshToken = cookieStore.get(STRAVA_COOKIES.refreshToken)?.value ?? "";
  const expiresAtRaw = cookieStore.get(STRAVA_COOKIES.expiresAt)?.value;
  let athleteName = cookieStore.get(STRAVA_COOKIES.athleteName)?.value ?? null;

  if (!accessToken && !refreshToken) {
    return NextResponse.json({ error: "not_connected" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawPerPage = Number(searchParams.get("per_page") ?? "30");
  const perPage = Number.isFinite(rawPerPage)
    ? Math.min(100, Math.max(1, Math.round(rawPerPage)))
    : 30;

  let refreshedTokens: StravaTokenResponse | null = null;

  const expiresAtSec = expiresAtRaw ? Number(expiresAtRaw) : 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const needsRefresh =
    !accessToken || !Number.isFinite(expiresAtSec) || expiresAtSec <= nowSec + TOKEN_EXPIRY_BUFFER_SECONDS;

  if (needsRefresh) {
    if (!refreshToken) {
      const res = NextResponse.json({ error: "not_connected" }, { status: 401 });
      clearStravaCookies(res);
      return res;
    }

    try {
      refreshedTokens = await refreshStravaToken(refreshToken);
      accessToken = refreshedTokens.access_token;
      athleteName = formatStravaAthleteName(refreshedTokens.athlete) ?? athleteName;
    } catch {
      const res = NextResponse.json({ error: "not_connected" }, { status: 401 });
      clearStravaCookies(res);
      return res;
    }
  }

  try {
    let rawActivities;
    try {
      rawActivities = await fetchStravaActivities(accessToken, perPage);
    } catch (err) {
      // Retry once if the token was revoked early and we haven't refreshed yet.
      if (
        err instanceof StravaApiError &&
        err.status === 401 &&
        !refreshedTokens &&
        refreshToken
      ) {
        try {
          refreshedTokens = await refreshStravaToken(refreshToken);
          accessToken = refreshedTokens.access_token;
          athleteName = formatStravaAthleteName(refreshedTokens.athlete) ?? athleteName;
          rawActivities = await fetchStravaActivities(accessToken, perPage);
        } catch {
          const res = NextResponse.json({ error: "not_connected" }, { status: 401 });
          clearStravaCookies(res);
          return res;
        }
      } else {
        throw err;
      }
    }

    const activities = rawActivities
      .map(mapStravaActivityToSession)
      .filter((session): session is NonNullable<typeof session> => session !== null);

    const response = NextResponse.json(
      { activities, athleteName },
      { headers: { "Cache-Control": "no-store" } }
    );

    if (refreshedTokens) {
      setStravaTokenCookies(response, refreshedTokens, athleteName);
    }

    return response;
  } catch (err) {
    if (err instanceof StravaApiError && err.status === 401) {
      const res = NextResponse.json({ error: "not_connected" }, { status: 401 });
      clearStravaCookies(res);
      return res;
    }
    return NextResponse.json({ error: "strava_api_error" }, { status: 502 });
  }
}
