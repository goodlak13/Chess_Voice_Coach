// Replays the written moves with chess.js, stopping at the first one that can't be resolved.

import { Chess } from 'chess.js';
import type { ExtractedMoveRow, Color } from './extraction.ts';
import { resolveMove, type ResolveStatus } from './notation.ts';

export const LOW_CONFIDENCE = 0.7;

/** One half-move as written on the sheet. */
export interface Ply {
  raw: string;
  confidence: number; // 0..1; 1 for typed/pasted moves
  /** True once the parent has edited or confirmed this move. */
  confirmed?: boolean;
}

export type PlyStatus = ResolveStatus | 'unchecked';

export interface PlyCheck {
  index: number;
  moveNumber: number;
  color: Color;
  raw: string;
  confidence: number;
  lowConfidence: boolean;
  status: PlyStatus;
  san?: string;
  note?: string;
  candidates: string[];
  /** Position before this ply (only for checked plies and the first error). */
  fenBefore?: string;
  /** From/to squares of the resolved move, for board highlights. */
  from?: string;
  to?: string;
}

export interface GameCheck {
  plies: PlyCheck[];
  /** Index of the first illegal / ambiguous / empty ply, or null if the whole game is legal. */
  firstErrorIndex: number | null;
  sans: string[];
  finalFen: string;
  /** Legal and no low-confidence moves left unconfirmed. */
  needsReview: number[];
}

export const plyMoveNumber = (i: number) => Math.floor(i / 2) + 1;
export const plyColor = (i: number): Color => (i % 2 === 0 ? 'white' : 'black');

/** Flatten scoresheet rows into plies. A missing white move mid-game becomes an empty ply so it's visible. */
export function rowsToPlies(rows: ExtractedMoveRow[]): Ply[] {
  const plies: Ply[] = [];
  rows.forEach((r, i) => {
    const last = i === rows.length - 1;
    plies.push({ raw: r.white ?? '', confidence: r.white === null ? 0 : r.whiteConfidence });
    if (r.black !== null || !last) {
      plies.push({ raw: r.black ?? '', confidence: r.black === null ? 0 : r.blackConfidence });
    }
  });
  // Drop trailing empties (blank cells after the last written move).
  while (plies.length && !plies[plies.length - 1].raw.trim()) plies.pop();
  return plies;
}

export function validateGame(plies: Ply[], threshold = LOW_CONFIDENCE): GameCheck {
  const chess = new Chess();
  const out: PlyCheck[] = [];
  const sans: string[] = [];
  let firstErrorIndex: number | null = null;

  plies.forEach((p, index) => {
    const base = {
      index,
      moveNumber: plyMoveNumber(index),
      color: plyColor(index),
      raw: p.raw,
      confidence: p.confidence,
      lowConfidence: !p.confirmed && p.confidence < threshold,
    };
    if (firstErrorIndex !== null) {
      out.push({ ...base, status: 'unchecked', candidates: [] });
      return;
    }
    const fenBefore = chess.fen();
    const legal = chess.moves({ verbose: true });
    const r = resolveMove(p.raw, legal);
    if (r.san) {
      const mv = chess.move(r.san);
      sans.push(mv.san);
      out.push({ ...base, status: r.status, san: mv.san, note: r.note, candidates: [], fenBefore, from: mv.from, to: mv.to });
    } else {
      firstErrorIndex = index;
      out.push({ ...base, status: r.status, note: r.note, candidates: r.candidates, fenBefore });
    }
  });

  const needsReview = out.filter((c) => c.lowConfidence && c.status !== 'unchecked').map((c) => c.index);
  return { plies: out, firstErrorIndex, sans, finalFen: chess.fen(), needsReview };
}
