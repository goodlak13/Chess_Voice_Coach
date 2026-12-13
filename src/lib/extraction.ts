// Shared between the browser and the Node proxy: the shape Gemini must return,
// the JSON schema we send it, and a sanitizer that never trusts the model output.

export type Color = 'white' | 'black';

export interface ExtractedMoveRow {
  moveNumber: number;
  white: string | null;
  black: string | null;
  whiteConfidence: number; // 0..1
  blackConfidence: number; // 0..1
}

export interface GameMetadata {
  white: string | null;
  black: string | null;
  event: string | null;
  round: string | null;
  date: string | null; // as written, or YYYY.MM.DD if the model can tell
  result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
}

export interface ExtractionResult {
  metadata: GameMetadata;
  moves: ExtractedMoveRow[];
  notes: string | null; // anything the model wants to flag (smudges, crossed-out moves)
}

/** Gemini structured-output schema (OpenAPI subset). */
export const EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    metadata: {
      type: 'OBJECT',
      properties: {
        white: { type: 'STRING', nullable: true },
        black: { type: 'STRING', nullable: true },
        event: { type: 'STRING', nullable: true },
        round: { type: 'STRING', nullable: true },
        date: { type: 'STRING', nullable: true },
        result: { type: 'STRING', nullable: true, enum: ['1-0', '0-1', '1/2-1/2', '*'] },
      },
    },
    moves: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          moveNumber: { type: 'INTEGER' },
          white: { type: 'STRING', nullable: true },
          black: { type: 'STRING', nullable: true },
          whiteConfidence: { type: 'NUMBER' },
          blackConfidence: { type: 'NUMBER' },
        },
        required: ['moveNumber', 'white', 'black', 'whiteConfidence', 'blackConfidence'],
        propertyOrdering: ['moveNumber', 'white', 'whiteConfidence', 'black', 'blackConfidence'],
      },
    },
    notes: { type: 'STRING', nullable: true },
  },
  required: ['metadata', 'moves'],
  propertyOrdering: ['metadata', 'moves', 'notes'],
} as const;

export const EXTRACTION_PROMPT = `You are reading a photo of ONE handwritten chess tournament scoresheet, written by a scholastic (child) player.

Transcribe the moves exactly as written. Do NOT fix, guess or "improve" moves to make them legal; a separate checker does that.
- One row per move number. "white" is the left/White column, "black" the right/Black column.
- Copy each move's characters as written (e.g. "nf3", "0-0", "exd5", "Bb5+", "e8Q"). Use null for an empty cell.
- Stop at the last written move. Ignore blank rows.
- whiteConfidence / blackConfidence: 0..1, how sure you are you read that cell correctly. Use < 0.7 when letters or digits are unclear, overwritten or crossed out. Use 1 for null cells.
- metadata: copy player names, event, round, date and result if visible; otherwise null. Result must be one of 1-0, 0-1, 1/2-1/2, * or null.
- notes: one short sentence on anything odd (crossed-out moves, arrows, two moves in one box), else null.`;

const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

function str(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length ? t.slice(0, 200) : null;
}

function conf(v: unknown, cell: string | null): number {
  if (cell === null) return 1;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 0.5;
  // Some models answer in percent.
  const scaled = n > 1 ? n / 100 : n;
  return Math.min(1, Math.max(0, scaled));
}

function result(v: unknown): GameMetadata['result'] {
  const s = str(v)?.replace(/½/g, '1/2').replace(/\s/g, '');
  return s && RESULTS.has(s) ? (s as GameMetadata['result']) : null;
}

/** Turn arbitrary model JSON into a safe ExtractionResult. Throws if there are no moves at all. */
export function sanitizeExtraction(raw: unknown): ExtractionResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const md = (obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {}) as Record<string, unknown>;
  const rowsIn = Array.isArray(obj.moves) ? obj.moves : [];

  const moves: ExtractedMoveRow[] = [];
  for (const r of rowsIn) {
    if (!r || typeof r !== 'object') continue;
    const row = r as Record<string, unknown>;
    const white = str(row.white);
    const black = str(row.black);
    if (white === null && black === null) continue;
    moves.push({
      moveNumber: moves.length + 1, // renumber; kids skip or repeat numbers
      white,
      black,
      whiteConfidence: conf(row.whiteConfidence, white),
      blackConfidence: conf(row.blackConfidence, black),
    });
  }
  if (moves.length === 0) throw new Error('No moves found on the scoresheet.');

  return {
    metadata: {
      white: str(md.white),
      black: str(md.black),
      event: str(md.event),
      round: str(md.round),
      date: str(md.date),
      result: result(md.result),
    },
    moves,
    notes: str(obj.notes),
  };
}
