import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { extractScoresheet, RateLimitedError, UpstreamError, type GeminiDeps } from './gemini.ts';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BODY_BYTES = 20 * 1024 * 1024; // Gemini inline-data limit is ~20 MB per request.

export function createApp(deps: GeminiDeps | null) {
  const app = new Hono();

  app.get('/api/health', (c) => c.json({ ok: true, gemini: Boolean(deps?.apiKey), model: deps?.model ?? null }));

  app.post(
    '/api/extract-scoresheet',
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'Image too large (max ~15 MB).' }, 413) }),
    async (c) => {
      if (!deps?.apiKey) return c.json({ error: 'GEMINI_API_KEY is not set in .env on the server.' }, 500);

      let body: { imageBase64?: unknown; mimeType?: unknown };
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: 'Expected JSON body.' }, 400);
      }
      const { imageBase64, mimeType } = body;
      if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
        return c.json({ error: 'imageBase64 is required.' }, 400);
      }
      if (typeof mimeType !== 'string' || !ALLOWED_MIME.has(mimeType)) {
        return c.json({ error: `Unsupported image type: ${String(mimeType)}` }, 400);
      }

      try {
        const result = await extractScoresheet(deps, { base64: imageBase64, mimeType });
        return c.json(result);
      } catch (err) {
        if (err instanceof RateLimitedError) {
          c.header('Retry-After', String(Math.ceil(err.retryAfterMs / 1000)));
          return c.json({ error: err.message, retryAfterMs: err.retryAfterMs }, 429);
        }
        if (err instanceof UpstreamError) return c.json({ error: err.message }, 502);
        if (err instanceof Error && err.message.startsWith('No moves')) return c.json({ error: err.message }, 422);
        console.error(err);
        return c.json({ error: 'Unexpected server error.' }, 500);
      }
    },
  );

  return app;
}
