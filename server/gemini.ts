import { EXTRACTION_PROMPT, EXTRACTION_SCHEMA, sanitizeExtraction, type ExtractionResult } from '../src/lib/extraction.ts';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiDeps {
  apiKey: string;
  model: string;
  maxRetries: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

/** Thrown when Gemini keeps answering 429 after our retries; the browser shows a countdown and retries. */
export class RateLimitedError extends Error {
  constructor(public retryAfterMs: number) {
    super(`Gemini rate limit hit; retry in ${Math.ceil(retryAfterMs / 1000)}s`);
  }
}

export class UpstreamError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Reads Retry-After header or Google's RetryInfo.retryDelay ("27s"). Falls back to exponential backoff. */
export function retryDelayMs(res: { headers: Headers }, body: unknown, attempt: number): number {
  const header = res.headers.get('retry-after');
  if (header && /^\d+(\.\d+)?$/.test(header)) return Math.round(Number(header) * 1000);
  const details = (body as { error?: { details?: Array<Record<string, unknown>> } })?.error?.details;
  const info = details?.find((d) => typeof d['@type'] === 'string' && (d['@type'] as string).endsWith('RetryInfo'));
  const delay = typeof info?.retryDelay === 'string' ? info.retryDelay : undefined;
  if (delay) {
    const m = /^(\d+(?:\.\d+)?)s$/.exec(delay);
    if (m) return Math.round(Number(m[1]) * 1000);
  }
  return Math.min(60_000, 2_000 * 2 ** attempt);
}

/** POST generateContent with retry on 429 and 503. */
export async function callGemini(deps: GeminiDeps, body: unknown): Promise<unknown> {
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;
  const url = `${API_BASE}/models/${encodeURIComponent(deps.model)}:generateContent`;

  for (let attempt = 0; ; attempt++) {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': deps.apiKey },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (res.ok) return json;

    if (res.status === 429 || res.status === 503) {
      const wait = retryDelayMs(res, json, attempt);
      if (attempt >= deps.maxRetries) throw new RateLimitedError(wait);
      deps.log?.(`Gemini ${res.status}; retry ${attempt + 1}/${deps.maxRetries} in ${wait}ms`);
      await sleep(wait);
      continue;
    }

    const msg = (json as { error?: { message?: string } })?.error?.message ?? text.slice(0, 300);
    throw new UpstreamError(res.status, `Gemini ${res.status}: ${msg}`);
  }
}

/** Pulls the JSON text out of a generateContent response. */
export function responseText(resp: unknown): string {
  const parts = (resp as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> })
    ?.candidates?.[0]?.content?.parts;
  const text = parts?.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('') ?? '';
  if (!text) throw new UpstreamError(502, 'Gemini returned no text (blocked or empty response).');
  return text;
}

export async function extractScoresheet(
  deps: GeminiDeps,
  image: { base64: string; mimeType: string },
): Promise<ExtractionResult> {
  const resp = await callGemini(deps, {
    contents: [
      {
        role: 'user',
        parts: [{ inline_data: { mime_type: image.mimeType, data: image.base64 } }, { text: EXTRACTION_PROMPT }],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_SCHEMA,
    },
  });
  const text = responseText(resp).trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UpstreamError(502, 'Gemini did not return valid JSON.');
  }
  return sanitizeExtraction(parsed);
}
