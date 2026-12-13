import 'dotenv/config';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';

const port = Number(process.env.API_PORT ?? 8787);
const apiKey = process.env.GEMINI_API_KEY ?? '';

if (!apiKey) console.warn('[api] GEMINI_API_KEY is empty: photo extraction will fail. Pasted PGN still works.');

const app = createApp({
  apiKey,
  model: process.env.GEMINI_VISION_MODEL || 'gemini-flash-latest',
  maxRetries: Number(process.env.GEMINI_MAX_RETRIES ?? 3),
  log: (m) => console.log(`[api] ${m}`),
});

// Bind to localhost only: the browser reaches it through Vite's /api proxy.
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
  console.log(`[api] listening on http://127.0.0.1:${info.port}`);
});
