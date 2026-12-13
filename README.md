# Chess Voice Coach

Turns a handwritten chess scoresheet into a checked game, analyzes it with Stockfish, and runs a push-to-talk voice coaching session. Local-only web app, $0 running cost. See `Chess Voice Coach - Project Brief.md` (kept in the Claude project) for the settled decisions.

**Current phase: 1 — Scoresheet → checked PGN.**

## What Phase 1 does

1. **Input**: take a photo with the phone camera, choose a JPG/PNG/HEIC/WebP file, or paste a PGN / typed move list.
2. **Read**: the photo goes to the local Node proxy, which calls Gemini (free tier) with a JSON schema and returns `{ metadata, moves[{ moveNumber, white, black, whiteConfidence, blackConfidence }], notes }`.
3. **Check**: every move is replayed with chess.js. Kid notation is fixed automatically (missing `x`/`+`, `0-0`/`o-o`, lowercase piece letters, missing piece letter when only one piece fits, long algebraic, `e8Q`). The first illegal, ambiguous or blank move stops the replay.
4. **Correct**: the board shows the position before the bad move, the handwritten reading, and legal moves ranked by look-alike similarity (`Nf5` → `Nf6`, `Nt3` → `Nf3`). Low-confidence reads are highlighted even when legal. Edit, insert or delete any move; everything after it re-checks.
5. **Save**: pick the player's color (auto-picked if a locally stored name matches one side), then the game is saved to IndexedDB as PGN. Saved games can be viewed, downloaded, re-edited or deleted.

## Setup

Requires Node 20+.

```bash
npm install
cp .env.example .env      # then paste your key into GEMINI_API_KEY
npm run dev               # web on http://localhost:5173, API proxy on 127.0.0.1:8787
```

Get a free Gemini key at https://aistudio.google.com/apikey. Pasted PGN works without a key.

**Phone camera:** Vite listens on your LAN, so open `http://<laptop-ip>:5173` on a phone on the same Wi-Fi. "Take photo" opens the rear camera on most phones. (iOS Safari allows the camera on plain http for file inputs; if a browser refuses, use "Choose file" with a photo you already took.)

## Scripts

| Command | What |
|---|---|
| `npm run dev` | Vite + API proxy together |
| `npm test` | Vitest: notation, similarity ranking, validation, PGN, parsing, IndexedDB, proxy retry/routes |
| `npm run build` | Type-check browser + server, then Vite build |

## Layout

```
server/            Hono proxy: holds GEMINI_API_KEY, calls Gemini, retries 429s
  app.ts           routes: GET /api/health, POST /api/extract-scoresheet
  gemini.ts        REST call, Retry-After / RetryInfo handling, response parsing
src/lib/
  extraction.ts    shared schema + prompt + sanitizer for model output
  notation.ts      kid-notation → legal SAN (matches against legal-move "keys")
  similarity.ts    look-alike weighted edit distance for candidate ranking
  validate.ts      replay with chess.js, first error, low-confidence list
  parseInput.ts    pasted PGN / loose move list parser
  pgn.ts           PGN builder, learner-color guess
  db.ts            IndexedDB (idb) game store
  api.ts, image.ts browser-side upload helpers (downscale, 429 countdown)
src/components/    InputPanel, ReviewScreen, Board, MetadataForm, SavedGames
```

## Notes

- **Keys** live only in `.env` on the proxy; the browser never sees them. The proxy binds to 127.0.0.1.
- **Rate limits:** the proxy retries Gemini 429/503s (default 3, honouring `Retry-After`/`RetryInfo`). If it still can't, the browser shows a countdown and retries; it never fails silently.
- **Model:** `GEMINI_VISION_MODEL` defaults to `gemini-flash-latest`; pin a specific model id there if the alias changes behaviour.
- **Privacy:** the scoresheet photo itself goes to Gemini, so any names written on it are visible to Google. Names are kept locally only after that. If you'd rather not send them, cover the name boxes before taking the photo. The learner name used for color detection is stored in `localStorage` and never sent anywhere.
