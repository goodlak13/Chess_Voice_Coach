import { describe, expect, it, vi } from 'vitest';
import { callGemini, extractScoresheet, RateLimitedError, retryDelayMs, UpstreamError } from '../gemini.ts';
import { createApp } from '../app.ts';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const okBody = (payload: unknown) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
});

const rate429 = () =>
  json(429, { error: { code: 429, details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }] } });

describe('retryDelayMs', () => {
  it('prefers Retry-After, then RetryInfo, then backoff', () => {
    expect(retryDelayMs({ headers: new Headers({ 'retry-after': '3' }) }, null, 0)).toBe(3000);
    expect(retryDelayMs({ headers: new Headers() }, { error: { details: [{ '@type': 'x.RetryInfo', retryDelay: '7s' }] } }, 0)).toBe(7000);
    expect(retryDelayMs({ headers: new Headers() }, null, 2)).toBe(8000);
  });
});

describe('callGemini', () => {
  it('waits and retries on 429, then succeeds', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(rate429()).mockResolvedValueOnce(json(200, { ok: 1 }));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const out = await callGemini({ apiKey: 'k', model: 'm', maxRetries: 2, fetch, sleep }, {});
    expect(out).toEqual({ ok: 1 });
    expect(sleep).toHaveBeenCalledWith(7000);
    expect(fetch.mock.calls[0][1].headers['x-goog-api-key']).toBe('k');
  });

  it('gives up with RateLimitedError carrying the wait time', async () => {
    const fetch = vi.fn().mockImplementation(async () => rate429());
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(callGemini({ apiKey: 'k', model: 'm', maxRetries: 1, fetch, sleep }, {})).rejects.toBeInstanceOf(RateLimitedError);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('surfaces other upstream errors', async () => {
    const fetch = vi.fn().mockResolvedValue(json(400, { error: { message: 'bad key' } }));
    await expect(callGemini({ apiKey: 'k', model: 'm', maxRetries: 1, fetch }, {})).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe('extractScoresheet', () => {
  it('sends the image + schema and sanitizes the reply', async () => {
    const payload = { metadata: { white: 'A' }, moves: [{ moveNumber: 1, white: 'e4', black: 'e5', whiteConfidence: 1, blackConfidence: 1 }] };
    const fetch = vi.fn().mockResolvedValue(json(200, okBody(payload)));
    const r = await extractScoresheet({ apiKey: 'k', model: 'm', maxRetries: 0, fetch }, { base64: 'AAAA', mimeType: 'image/jpeg' });
    expect(r.moves[0].white).toBe('e4');
    const sent = JSON.parse(fetch.mock.calls[0][1].body);
    expect(sent.contents[0].parts[0].inline_data).toEqual({ mime_type: 'image/jpeg', data: 'AAAA' });
    expect(sent.generationConfig.responseMimeType).toBe('application/json');
  });
});

describe('HTTP routes', () => {
  const body = (o: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
  const img = 'A'.repeat(200);

  it('reports health without leaking the key', async () => {
    const res = await createApp({ apiKey: 'secret', model: 'm', maxRetries: 0 }).request('/api/health');
    const j = await res.json();
    expect(j).toEqual({ ok: true, gemini: true, model: 'm' });
  });

  it('rejects bad input', async () => {
    const app = createApp({ apiKey: 'k', model: 'm', maxRetries: 0 });
    expect((await app.request('/api/extract-scoresheet', body({ imageBase64: img, mimeType: 'application/pdf' }))).status).toBe(400);
    expect((await app.request('/api/extract-scoresheet', body({ mimeType: 'image/png' }))).status).toBe(400);
  });

  it('returns 500 with a clear message when no key is configured', async () => {
    const res = await createApp({ apiKey: '', model: 'm', maxRetries: 0 }).request('/api/extract-scoresheet', body({ imageBase64: img, mimeType: 'image/png' }));
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: string }).error).toMatch(/GEMINI_API_KEY/);
  });

  it('passes a 429 through with retryAfterMs so the browser can count down', async () => {
    const fetch = vi.fn().mockImplementation(async () => rate429());
    const app = createApp({ apiKey: 'k', model: 'm', maxRetries: 0, fetch });
    const res = await app.request('/api/extract-scoresheet', body({ imageBase64: img, mimeType: 'image/png' }));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('7');
    expect(((await res.json()) as { retryAfterMs: number }).retryAfterMs).toBe(7000);
  });
});
