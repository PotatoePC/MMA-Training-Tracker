import { NextResponse } from "next/server";
import type { CardioSessionData, RunKind, TrainingSession } from "./types";

export const STRAVA_COOKIES = {
  accessToken: "strava_access_token",
  refreshToken: "strava_refresh_token",
  expiresAt: "strava_expires_at",
  athleteName: "strava_athlete_name",
  oauthState: "strava_oauth_state",
} as const;

const STRAVA_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days
const STRAVA_OAUTH_STATE_MAX_AGE_SECONDS = 60 * 10; // 10 minutes
const STRAVA_AUTH_URL = "https://www.strava.com/oauth/authorize";
const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
const STRAVA_ACTIVITIES_URL = "https://www.strava.com/api/v3/athlete/activities";

export interface StravaAthlete {
  id?: number;
  firstname?: string;
  lastname?: string;
  username?: string;
}

export interface StravaTokenResponse {
  token_type: string;
  expires_at: number; // Unix timestamp in seconds
  expires_in: number;
  refresh_token: string;
  access_token: string;
  athlete?: StravaAthlete;
}

export interface StravaActivity {
  id: number;
  name: string;
  type?: string;
  sport_type?: string;
  distance?: number; // meters
  moving_time: number; // seconds
  elapsed_time?: number;
  total_elevation_gain?: number; // meters
  start_date: string;
  start_date_local: string;
  workout_type?: number | null;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  description?: string | null;
}

export class StravaApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "StravaApiError";
    this.status = status;
  }
}

const RUN_MODE_TYPES: Record<string, string> = {
  Run: "Run",
  TrailRun: "Trail Run",
  VirtualRun: "Virtual Run",
  Walk: "Walk",
  Hike: "Hike",
};

const STRICT_RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

const OTHER_CARDIO_TYPES: Record<string, string> = {
  Ride: "Ride",
  VirtualRide: "Virtual Ride",
  Rowing: "Rowing",
  Swim: "Swim",
  Elliptical: "Elliptical",
  Workout: "Workout",
};

export function getStravaCookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

export function isStravaConfigured(): boolean {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  return Boolean(clientId && clientSecret);
}

function getStravaCredentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new StravaApiError("Strava integration is not configured.", 503);
  }
  return { clientId, clientSecret };
}

export function getAppBaseUrl(reqUrl: string): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, "");
  }
  return new URL(reqUrl).origin;
}

export function getStravaRedirectUri(reqUrl: string): string {
  return `${getAppBaseUrl(reqUrl)}/api/strava/callback`;
}

export function buildStravaAuthUrl(redirectUri: string, state: string): string {
  const { clientId } = getStravaCredentials();
  const url = new URL(STRAVA_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "activity:read_all");
  url.searchParams.set("state", state);
  return url.toString();
}

export function formatStravaAthleteName(athlete?: StravaAthlete): string | null {
  if (!athlete) return null;
  const fullName = [athlete.firstname, athlete.lastname]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  if (fullName) return fullName;
  const username = athlete.username?.trim();
  return username || null;
}

export async function exchangeStravaCode(code: string): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = getStravaCredentials();
  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    throw new StravaApiError("Failed to exchange Strava authorization code.", res.status);
  }

  return (await res.json()) as StravaTokenResponse;
}

export async function refreshStravaToken(refreshToken: string): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = getStravaCredentials();
  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new StravaApiError("Failed to refresh Strava access token.", res.status);
  }

  return (await res.json()) as StravaTokenResponse;
}

export async function fetchStravaActivities(
  accessToken: string,
  perPage = 30
): Promise<StravaActivity[]> {
  const clamped = Math.min(100, Math.max(1, Math.round(perPage)));
  const url = new URL(STRAVA_ACTIVITIES_URL);
  url.searchParams.set("per_page", String(clamped));

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new StravaApiError("Failed to fetch Strava activities.", res.status);
  }

  const data = await res.json();
  if (!Array.isArray(data)) {
    throw new StravaApiError("Unexpected Strava activities response.", 502);
  }

  return data as StravaActivity[];
}

export function setStravaOAuthStateCookie(response: NextResponse, state: string): void {
  response.cookies.set(
    STRAVA_COOKIES.oauthState,
    state,
    getStravaCookieOptions(STRAVA_OAUTH_STATE_MAX_AGE_SECONDS)
  );
}

export function clearStravaOAuthStateCookie(response: NextResponse): void {
  response.cookies.set(STRAVA_COOKIES.oauthState, "", getStravaCookieOptions(0));
}

export function setStravaTokenCookies(
  response: NextResponse,
  tokens: StravaTokenResponse,
  fallbackAthleteName?: string | null
): void {
  const opts = getStravaCookieOptions(STRAVA_TOKEN_MAX_AGE_SECONDS);
  response.cookies.set(STRAVA_COOKIES.accessToken, tokens.access_token, opts);
  response.cookies.set(STRAVA_COOKIES.refreshToken, tokens.refresh_token, opts);
  response.cookies.set(STRAVA_COOKIES.expiresAt, String(tokens.expires_at), opts);

  const athleteName = formatStravaAthleteName(tokens.athlete) ?? fallbackAthleteName ?? null;
  if (athleteName) {
    response.cookies.set(STRAVA_COOKIES.athleteName, athleteName, opts);
  }
}

export function clearStravaCookies(response: NextResponse): void {
  const clearOpts = getStravaCookieOptions(0);
  for (const name of Object.values(STRAVA_COOKIES)) {
    response.cookies.set(name, "", clearOpts);
  }
}

function inferRunKind(activity: StravaActivity, distanceKm?: number): RunKind {
  // Strava workout_type for runs: 1 = race, 2 = long run, 3 = workout
  if (activity.workout_type === 1) return "race";
  if (activity.workout_type === 2) return "long";

  const text = `${activity.name ?? ""} ${activity.description ?? ""}`.toLowerCase();

  if (/\b(race|parkrun|time\s*trial|tt|competition|meet)\b/.test(text)) {
    return "race";
  }
  if (/\b(intervals?|repeats?|fartlek|track|vo2|sprints?|hill\s*reps?|400m|800m|1k\s*reps?)\b/.test(text)) {
    return "intervals";
  }
  if (/\b(tempo|threshold|progression|cruise|steady\s*state|lt)\b/.test(text)) {
    return "tempo";
  }
  if (/\b(recovery|shakeout|shake-out|cool\s*down)\b/.test(text)) {
    return "recovery";
  }
  if (/\b(long\s*run|long|lsd)\b/.test(text)) {
    return "long";
  }
  if (/\b(easy|base|z2|zone\s*2|aerobic)\b/.test(text)) {
    return "easy";
  }

  if (activity.workout_type === 3) return "intervals";

  if (distanceKm !== undefined && distanceKm >= 14) {
    return "long";
  }

  return "easy";
}

function buildActivityNotes(activity: StravaActivity, defaultLabel: string): string | undefined {
  const parts: string[] = [];
  const trimmedName = activity.name?.trim();
  if (trimmedName && trimmedName.toLowerCase() !== defaultLabel.toLowerCase()) {
    parts.push(trimmedName);
  }
  const trimmedDesc = activity.description?.trim();
  if (trimmedDesc) {
    parts.push(trimmedDesc);
  }
  return parts.length > 0 ? parts.join(" — ") : undefined;
}

export function mapStravaActivityToSession(activity: StravaActivity): TrainingSession | null {
  const rawType = activity.sport_type || activity.type || "";
  const runLabel = RUN_MODE_TYPES[rawType];
  const otherLabel = OTHER_CARDIO_TYPES[rawType];

  if (!runLabel && !otherLabel) {
    return null;
  }

  const runMode = Boolean(runLabel);
  const isRun = STRICT_RUN_TYPES.has(rawType);
  const cardioType = runLabel ?? otherLabel;

  const rawSeconds = Number.isFinite(activity.moving_time) ? activity.moving_time : 0;
  const durationSeconds = Math.max(0, Math.round(rawSeconds));
  const durationMinutes = Math.round((durationSeconds / 60) * 100) / 100;

  const distanceKm =
    typeof activity.distance === "number" && activity.distance > 0
      ? Math.round((activity.distance / 1000) * 100) / 100
      : undefined;

  const avgHeartRate =
    typeof activity.average_heartrate === "number" && activity.average_heartrate > 0
      ? Math.round(activity.average_heartrate)
      : undefined;

  const elevationGainM =
    typeof activity.total_elevation_gain === "number" && activity.total_elevation_gain > 0
      ? Math.round(activity.total_elevation_gain)
      : undefined;

  const cadenceSpm =
    typeof activity.average_cadence === "number" && activity.average_cadence > 0
      ? Math.round(activity.average_cadence * (isRun ? 2 : 1))
      : undefined;

  const dateSource = activity.start_date_local || activity.start_date || new Date().toISOString();
  const date = dateSource.slice(0, 10);
  const createdAt = activity.start_date || new Date().toISOString();
  const notes = buildActivityNotes(activity, cardioType);

  const cardio: CardioSessionData = {
    cardioType,
    durationMinutes,
    durationSeconds,
    runMode,
    ...(runMode ? { runKind: inferRunKind(activity, distanceKm) } : {}),
    ...(distanceKm !== undefined ? { distanceKm } : {}),
    ...(avgHeartRate !== undefined ? { avgHeartRate } : {}),
    ...(elevationGainM !== undefined ? { elevationGainM } : {}),
    ...(cadenceSpm !== undefined ? { cadenceSpm } : {}),
    stravaActivityId: activity.id,
    source: "strava",
    ...(notes ? { notes } : {}),
  };

  return {
    id: `strava-${activity.id}`,
    date,
    type: "cardio",
    createdAt,
    cardio,
  };
}
