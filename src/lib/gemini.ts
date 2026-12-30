export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

/**
 * Builds the Gemini `generateContent` endpoint URL.
 * Always pass the API key via the `x-goog-api-key` header (never in URLs).
 */
export function buildGeminiGenerateUrl(model = getGeminiModel()): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
}
