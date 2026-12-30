import { NextResponse } from "next/server";
import type { ExerciseMode } from "@/lib/types";
import { epley1RM } from "@/lib/formulas";
import { buildGeminiGenerateUrl, getGeminiModel } from "@/lib/gemini";
import {
  formatPredictionHeadline,
  roundHoldSeconds,
  type AiProvider,
  type AiStatus,
  type ExercisePrediction,
} from "@/lib/predictor";

export const dynamic = "force-dynamic";

const AI_TIMEOUT_MS = 10_000;

interface PredictRequestBody {
  exerciseName: string;
  mode: ExerciseMode;
  targetDate: string;
  directHistory?: unknown;
  relatedHistory?: unknown;
  baselinePrediction: ExercisePrediction;
}

interface RawAiResult {
  suggestedWeightKg?: unknown;
  suggestedReps?: unknown;
  suggestedTimeSeconds?: unknown;
  adjustmentPct?: unknown;
  reason?: unknown;
}

function getConfiguredProvider(): { provider: AiProvider; apiKey: string } | null {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) return { provider: "gemini", apiKey: geminiKey };

  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) return { provider: "deepseek", apiKey: deepseekKey };

  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseJsonLoose(text: string): RawAiResult | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as RawAiResult;
    }
  } catch {
    return null;
  }
  return null;
}

function buildPrompt(body: PredictRequestBody): string {
  const {
    exerciseName,
    mode,
    targetDate,
    directHistory,
    relatedHistory,
    baselinePrediction,
  } = body;

  const isIso = mode === "isometric";
  const schemaDesc = isIso
    ? `{"suggestedWeightKg": number, "suggestedTimeSeconds": integer, "adjustmentPct": number, "reason": string}`
    : `{"suggestedWeightKg": number, "suggestedReps": integer, "adjustmentPct": number, "reason": string}`;

  return [
    `You are a concise, evidence-based strength coach for an MMA athlete who trains near or to muscular failure on every working set.`,
    `Predict the athlete's optimal target working set for today (${targetDate}).`,
    `Rules:`,
    `- Account for time since the last direct session: 0-1d = slight residual fatigue, 2-7d = prime supercompensation (+1.5% to +2.5%), 8-14d = solid recovery, 15-28d = mild detraining, 29-59d = moderate layoff, 60+d = extended break.`,
    `- Account for carryover from related exercises trained since the last direct session (e.g. bench press gains support dips; pull-up gains support rows). Positive related trends offset long layoffs.`,
    `- Round weights cleanly (>=40kg to nearest 2.5kg, <40kg to nearest 1.25kg; use 0 for bodyweight). Round isometric holds to nearest 5 seconds.`,
    `- Keep "reason" concise (max 140 chars), practical, and human-readable.`,
    `- Output ONLY valid JSON matching: ${schemaDesc}`,
    ``,
    `Exercise: ${exerciseName}`,
    `Mode: ${mode}`,
    `Local baseline prediction: ${JSON.stringify(baselinePrediction)}`,
    `Direct exercise history (recent): ${JSON.stringify(directHistory ?? [])}`,
    `Related exercises history & deltas: ${JSON.stringify(relatedHistory ?? [])}`,
  ].join("\n");
}

function sanitizeAiPrediction(
  raw: RawAiResult,
  baseline: ExercisePrediction,
  provider: AiProvider
): ExercisePrediction | null {
  const mode = baseline.mode;

  const rawWeight =
    typeof raw.suggestedWeightKg === "number" && Number.isFinite(raw.suggestedWeightKg)
      ? raw.suggestedWeightKg
      : baseline.suggestedWeightKg;

  // Allow 0 (bodyweight) or clamp sensibly around realistic loads
  let suggestedWeightKg = clamp(Math.round(rawWeight * 100) / 100, 0, 500);
  if (baseline.suggestedWeightKg > 0 && suggestedWeightKg > 0) {
    suggestedWeightKg = clamp(
      suggestedWeightKg,
      baseline.suggestedWeightKg * 0.7,
      baseline.suggestedWeightKg * 1.3
    );
    const step = suggestedWeightKg >= 40 ? 2.5 : 1.25;
    suggestedWeightKg = Math.round(suggestedWeightKg / step) * step;
    suggestedWeightKg = Math.round(suggestedWeightKg * 100) / 100;
  }

  const rawAdj =
    typeof raw.adjustmentPct === "number" && Number.isFinite(raw.adjustmentPct)
      ? raw.adjustmentPct
      : baseline.adjustmentPct;
  const adjustmentPct = Math.round(clamp(rawAdj, -25, 20) * 10) / 10;

  const rawReason =
    typeof raw.reason === "string" && raw.reason.trim().length > 0
      ? raw.reason.trim().slice(0, 220)
      : baseline.reason;

  let suggestedReps: number | undefined;
  let suggestedTimeSeconds: number | undefined;
  let projected1RM = baseline.projected1RM;

  if (mode === "isometric") {
    const fallbackSec = baseline.suggestedTimeSeconds ?? 30;
    const rawSec =
      typeof raw.suggestedTimeSeconds === "number" &&
      Number.isFinite(raw.suggestedTimeSeconds)
        ? raw.suggestedTimeSeconds
        : fallbackSec;
    suggestedTimeSeconds = roundHoldSeconds(clamp(rawSec, 5, 3600));
  } else {
    const fallbackReps = baseline.suggestedReps ?? 5;
    const rawReps =
      typeof raw.suggestedReps === "number" && Number.isFinite(raw.suggestedReps)
        ? raw.suggestedReps
        : fallbackReps;
    suggestedReps = Math.round(clamp(rawReps, 1, 100));
    if (suggestedWeightKg > 0) {
      projected1RM =
        Math.round(epley1RM(suggestedWeightKg, suggestedReps) * 10) / 10;
    } else {
      projected1RM = undefined;
    }
  }

  const headline = formatPredictionHeadline(
    mode,
    suggestedWeightKg,
    suggestedReps,
    suggestedTimeSeconds
  );

  return {
    ...baseline,
    hasHistory: baseline.hasHistory || suggestedWeightKg > 0 || (suggestedTimeSeconds ?? 0) > 0,
    headline,
    suggestedWeightKg,
    suggestedReps,
    suggestedTimeSeconds,
    projected1RM,
    adjustmentPct,
    reason: rawReason,
    source: "ai",
    aiProvider: provider,
  };
}

async function callGemini(apiKey: string, prompt: string): Promise<RawAiResult | null> {
  const url = buildGeminiGenerateUrl(getGeminiModel());

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    }),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`Gemini API returned ${res.status}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return parseJsonLoose(text);
}

async function callDeepSeek(apiKey: string, prompt: string): Promise<RawAiResult | null> {
  const model = process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content: "You are a strength coach. Always respond with valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`DeepSeek API returned ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content ?? "";
  return parseJsonLoose(text);
}

export async function GET() {
  const config = getConfiguredProvider();
  const status: AiStatus = config
    ? { configured: true, provider: config.provider }
    : { configured: false, provider: null };
  return NextResponse.json(status);
}

export async function POST(request: Request) {
  let body: PredictRequestBody;
  try {
    body = (await request.json()) as PredictRequestBody;
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body.exerciseName !== "string" ||
    !body.exerciseName.trim() ||
    !body.baselinePrediction ||
    (body.mode !== "reps" && body.mode !== "isometric")
  ) {
    return NextResponse.json(
      { error: "invalid_request" },
      { status: 400 }
    );
  }

  const config = getConfiguredProvider();
  if (!config) {
    return NextResponse.json({
      error: "not_configured",
      fallback: body.baselinePrediction,
    });
  }

  const prompt = buildPrompt(body);

  try {
    const raw =
      config.provider === "gemini"
        ? await callGemini(config.apiKey, prompt)
        : await callDeepSeek(config.apiKey, prompt);

    if (!raw) {
      return NextResponse.json(
        {
          error: "invalid_model_output",
          fallback: body.baselinePrediction,
        },
        { status: 502 }
      );
    }

    const prediction = sanitizeAiPrediction(
      raw,
      body.baselinePrediction,
      config.provider
    );
    if (!prediction) {
      return NextResponse.json(
        {
          error: "invalid_model_output",
          fallback: body.baselinePrediction,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      prediction,
      provider: config.provider,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to contact AI provider";
    return NextResponse.json(
      {
        error: "ai_error",
        message,
        fallback: body.baselinePrediction,
      },
      { status: 502 }
    );
  }
}
