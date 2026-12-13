import { sanitizeExtraction, type ExtractionResult } from './extraction.ts';

export interface ExtractOptions {
  /** Called while waiting out a rate limit so the UI can show a countdown. */
  onWait?: (secondsLeft: number) => void;
  signal?: AbortSignal;
  maxClientRetries?: number;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

/** Sends the photo to the local proxy. On 429 it waits (visibly) and retries rather than failing silently. */
export async function extractScoresheet(
  image: { base64: string; mimeType: string },
  opts: ExtractOptions = {},
): Promise<ExtractionResult> {
  const maxRetries = opts.maxClientRetries ?? 3;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('/api/extract-scoresheet', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ imageBase64: image.base64, mimeType: image.mimeType }),
      signal: opts.signal,
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return sanitizeExtraction(body);

    if (res.status === 429 && attempt < maxRetries) {
      const waitMs = Number(body.retryAfterMs) || 30_000;
      for (let left = Math.ceil(waitMs / 1000); left > 0; left--) {
        opts.onWait?.(left);
        await sleep(1000, opts.signal);
      }
      opts.onWait?.(0);
      continue;
    }
    throw new Error(body.error || `Request failed (${res.status})`);
  }
}
