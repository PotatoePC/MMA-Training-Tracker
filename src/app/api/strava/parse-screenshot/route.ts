import { NextResponse } from "next/server";
import type { CardioSessionData, RunKind, RunSplit } from "@/lib/types";
import { generateId } from "@/lib/formulas";
import { buildGeminiGenerateUrl, getGeminiModel } from "@/lib/gemini";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const GEMINI_TIMEOUT_MS = 20_000;
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
]);
const VALID_RUN_KINDS = new Set<RunKind>([
  "easy",
  "tempo",
  "intervals",
  "long",
  "race",
  "recovery",
]);

interface RawParsedSplit {
  label?: unknown;
  distanceKm?: unknown;
  durationSeconds?: unknown;
}

interface RawParsedScreenshot {
  cardioType?: unknown;
  runMode?: unknown;
  runKind?: unknown;
  distanceKm?: unknown;
  durationSeconds?: unknown;
  avgHeartRate?: unknown;
  elevationGainM?: unknown;
  cadenceSpm?: unknown;
  splits?: unknown;
  notes?: unknown;
  detectedDate?: unknown;
  summary?: unknown;
}

function getGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseJsonLoose(text: string): RawParsedScreenshot | null {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as RawParsedScreenshot;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as RawParsedScreenshot;
    } catch {
      return null;
    }
  }
}

function sanitizeParsed(raw: RawParsedScreenshot): {
  cardio: Partial<CardioSessionData>;
  detectedDate?: string;
  summary?: string;
} {
  const cardio: Partial<CardioSessionData> = {
    source: "strava",
  };

  if (typeof raw.cardioType === "string" && raw.cardioType.trim()) {
    cardio.cardioType = raw.cardioType.trim().slice(0, 60);
  }

  if (typeof raw.runMode === "boolean") {
    cardio.runMode = raw.runMode;
  }

  if (
    typeof raw.runKind === "string" &&
    VALID_RUN_KINDS.has(raw.runKind as RunKind)
  ) {
    cardio.runKind = raw.runKind as RunKind;
  }

  const dist = toFiniteNumber(raw.distanceKm);
  if (dist !== undefined && dist > 0) {
    cardio.distanceKm = Math.round(clamp(dist, 0.05, 500) * 100) / 100;
  }

  const durSec = toFiniteNumber(raw.durationSeconds);
  if (durSec !== undefined && durSec > 0) {
    const cleanSec = Math.round(clamp(durSec, 1, 86400));
    cardio.durationSeconds = cleanSec;
    cardio.durationMinutes = Math.round((cleanSec / 60) * 100) / 100;
  }

  const hr = toFiniteNumber(raw.avgHeartRate);
  if (hr !== undefined && hr >= 35 && hr <= 240) {
    cardio.avgHeartRate = Math.round(hr);
  }

  const elev = toFiniteNumber(raw.elevationGainM);
  if (elev !== undefined && elev >= 0 && elev <= 15000) {
    cardio.elevationGainM = Math.round(elev);
  }

  const cad = toFiniteNumber(raw.cadenceSpm);
  if (cad !== undefined && cad >= 40 && cad <= 260) {
    cardio.cadenceSpm = Math.round(cad);
  }

  if (Array.isArray(raw.splits)) {
    const cleanSplits: RunSplit[] = [];
    for (const item of raw.splits.slice(0, 30)) {
      if (!item || typeof item !== "object") continue;
      const r = item as RawParsedSplit;
      const splitSec = toFiniteNumber(r.durationSeconds);
      if (splitSec === undefined || splitSec <= 0) continue;
      const splitDist = toFiniteNumber(r.distanceKm);
      const split: RunSplit = {
        id: generateId(),
        label:
          typeof r.label === "string" && r.label.trim()
            ? r.label.trim().slice(0, 30)
            : `Split ${cleanSplits.length + 1}`,
        durationSeconds: Math.round(clamp(splitSec, 1, 36000)),
      };
      if (splitDist !== undefined && splitDist > 0) {
        split.distanceKm = Math.round(clamp(splitDist, 0.05, 100) * 100) / 100;
      }
      cleanSplits.push(split);
    }
    if (cleanSplits.length > 0) {
      cardio.splits = cleanSplits;
    }
  }

  if (typeof raw.notes === "string" && raw.notes.trim()) {
    cardio.notes = raw.notes.trim().slice(0, 400);
  }

  let detectedDate: string | undefined;
  if (
    typeof raw.detectedDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.detectedDate.trim())
  ) {
    detectedDate = raw.detectedDate.trim();
  }

  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? raw.summary.trim().slice(0, 140)
      : undefined;

  return { cardio, detectedDate, summary };
}

export async function GET() {
  return NextResponse.json(
    { configured: Boolean(getGeminiKey()) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "not_configured",
        message: "Add GEMINI_API_KEY in .env.local to scan Strava screenshots.",
      },
      { status: 200 }
    );
  }

  let base64Data = "";
  let mimeType = "image/jpeg";

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("image");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "invalid_request", message: "No image file provided." },
          { status: 400 }
        );
      }
      if (file.size === 0 || file.size > MAX_BYTES) {
        return NextResponse.json(
          {
            error: "invalid_file_size",
            message: "Image must be between 1 byte and 8 MB.",
          },
          { status: 400 }
        );
      }
      const normalizedMime = (file.type || "image/jpeg").toLowerCase();
      if (!ALLOWED_MIME.has(normalizedMime)) {
        return NextResponse.json(
          {
            error: "unsupported_type",
            message: "Upload a PNG, JPEG, WebP, or HEIC screenshot.",
          },
          { status: 400 }
        );
      }
      mimeType = normalizedMime === "image/jpg" ? "image/jpeg" : normalizedMime;
      const buffer = Buffer.from(await file.arrayBuffer());
      base64Data = buffer.toString("base64");
    } else {
      const body = (await request.json()) as {
        imageBase64?: string;
        mimeType?: string;
      };
      if (!body.imageBase64 || typeof body.imageBase64 !== "string") {
        return NextResponse.json(
          { error: "invalid_request", message: "No image data provided." },
          { status: 400 }
        );
      }
      const rawMime = (body.mimeType || "image/jpeg").toLowerCase();
      mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      base64Data = body.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, "");
    }
  } catch {
    return NextResponse.json(
      { error: "invalid_request", message: "Could not read uploaded image." },
      { status: 400 }
    );
  }

  const prompt = [
    "Extract workout/running statistics from this Strava (or fitness app) screenshot into strict JSON.",
    "Rules:",
    "- Convert all units to METRIC: miles -> km (multiply by 1.60934), feet -> meters (multiply by 0.3048).",
    "- Prefer Moving Time over Elapsed Time when both are shown.",
    "- If cadence is shown per-foot (e.g., 85 rpm on a run), double it to steps per minute (spm); if already ~150-200 spm, keep as-is.",
    "- Only include fields clearly visible in the screenshot; omit or set null for anything missing. Do not guess.",
    "- Return ONLY a JSON object with keys:",
    "  cardioType (string, e.g. 'Outdoor Run', 'Morning Run', '5k Run', 'Trail Run', 'Cycling'),",
    "  runMode (boolean, true for runs/walks/hikes, false for cycling/rowing/swim/other),",
    "  runKind (one of 'easy'|'tempo'|'intervals'|'long'|'race'|'recovery' if inferable, else null),",
    "  distanceKm (number, km),",
    "  durationSeconds (integer, total seconds),",
    "  avgHeartRate (integer bpm, optional),",
    "  elevationGainM (integer meters, optional),",
    "  cadenceSpm (integer spm, optional),",
    "  splits (array of { label, distanceKm, durationSeconds } if a splits table is visible, else []),",
    "  notes (short activity title or subtitle from screenshot if any),",
    "  detectedDate (YYYY-MM-DD if full date is clearly visible, else null),",
    "  summary (1 short sentence summarizing what was read).",
  ].join("\n");

  const endpoint = buildGeminiGenerateUrl(getGeminiModel());

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          error: "gemini_error",
          message: `Gemini request failed (${res.status}). Check your GEMINI_API_KEY.`,
        },
        { status: 502 }
      );
    }

    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const parsed = parseJsonLoose(rawText);

    if (!parsed) {
      return NextResponse.json(
        {
          error: "parse_error",
          message: "Could not read workout stats from that screenshot.",
        },
        { status: 422 }
      );
    }

    const result = sanitizeParsed(parsed);
    return NextResponse.json({
      ok: true,
      cardio: result.cardio,
      detectedDate: result.detectedDate,
      summary: result.summary,
    });
  } catch {
    return NextResponse.json(
      {
        error: "timeout_or_network",
        message: "Timed out contacting Gemini. Please try again.",
      },
      { status: 504 }
    );
  }
}
