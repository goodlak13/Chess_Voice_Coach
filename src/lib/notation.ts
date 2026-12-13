// Turns what a kid wrote on a scoresheet into a legal SAN move, or explains why it can't.
// Strategy: instead of rewriting the text into SAN and hoping, we generate every
// reasonable way each LEGAL move could be written ("keys") and look for the written
// text among them. That handles missing "x"/"+", lowercase piece letters, long
// algebraic, "e8Q", and 0-0 in one place.

import type { Move } from 'chess.js';
import { rankCandidates } from './similarity.ts';

export type ResolveStatus = 'exact' | 'normalized' | 'ambiguous' | 'illegal' | 'empty';

export interface Resolution {
  status: ResolveStatus;
  /** The legal SAN when status is exact or normalized. */
  san?: string;
  /** Matching moves (ambiguous) or similarity-ranked legal moves (illegal / empty). */
  candidates: string[];
  /** Human-readable explanation of what was fixed or why it failed. */
  note?: string;
}

const FIGURINES: Record<string, string> = {
  '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R',
  '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '',
};

/** Unicode/annotation cleanup that never changes meaning. */
export function cleanRaw(raw: string): string {
  let s = raw.normalize('NFKC').trim();
  s = s.replace(/[♔♚♕♛♖♜♗♝♘♞♙♟]/g, (c) => FIGURINES[c] ?? c);
  s = s.replace(/[×]/g, 'x').replace(/[–—−]/g, '-');
  s = s.replace(/\s*e\.?p\.?$/i, ''); // en passant suffix
  s = s.replace(/[!?]+$/g, ''); // annotations
  s = s.replace(/\s+/g, '');
  return s;
}

/** "0-0", "o-o", "00", "O-O-O+" → "O-O" / "O-O-O". */
export function castleKind(s: string): 'O-O' | 'O-O-O' | null {
  const m = /^[0oO]-?[0oO](-?[0oO])?[+#]?$/.exec(s);
  if (!m) return null;
  return m[1] ? 'O-O-O' : 'O-O';
}

const stripCheck = (san: string) => san.replace(/[+#]$/, '');

/** All the ways a legal move might reasonably be written, after punctuation is removed. */
export function moveKeys(m: Move): string[] {
  const promo = m.promotion ? m.promotion.toUpperCase() : '';
  const { from, to } = m;
  if (m.san.startsWith('O-O')) {
    return [stripCheck(m.san), `K${to}`, `K${from}${to}`, `${from}${to}`];
  }
  if (m.piece === 'p') {
    const keys = [`${from}${to}${promo}`];
    if (from[0] === to[0]) keys.push(`${to}${promo}`);
    else keys.push(`${from[0]}${to}${promo}`);
    return keys;
  }
  const P = m.piece.toUpperCase();
  return [`${P}${to}`, `${P}${from[0]}${to}`, `${P}${from[1]}${to}`, `${P}${from}${to}`, `${from}${to}`];
}

/**
 * Punctuation-free keys for the written text. Lowercase "b" is both a bishop and the
 * b-file, so it yields two keys; n/r/q/k can only be pieces, so they are upper-cased.
 */
export function rawKeys(cleaned: string): string[] {
  let s = cleaned.replace(/[xX:+#=\-()/]/g, '');
  if (!s) return [];
  // Leading "P" for pawn ("Pe4").
  if (/^[Pp][a-h]/.test(s) && s.length >= 3) s = s.slice(1);

  // Promotion piece at the end: "e8q", "e8Q", "exd8n".
  let promo = '';
  const pm = /^(.*[18])([qrbnQRBN])$/.exec(s);
  if (pm && pm[1].length >= 2) {
    s = pm[1];
    promo = pm[2].toUpperCase();
  }

  const first = s[0];
  const rest = s.slice(1).toLowerCase();
  if ('NRQK'.includes(first)) return [first + rest + promo];
  if ('nrqk'.includes(first)) return [first.toUpperCase() + rest + promo];
  if (first === 'B') return ['B' + rest + promo];
  if (first === 'b') return ['B' + rest + promo, 'b' + rest + promo];
  return [s.toLowerCase() + promo];
}

function uniqueSans(moves: Move[]): string[] {
  return [...new Set(moves.map((m) => m.san))];
}

/** Resolve one written move against the legal moves of the current position. */
export function resolveMove(raw: string, legal: Move[]): Resolution {
  const cleaned = cleanRaw(raw ?? '');
  if (!cleaned) {
    return { status: 'empty', candidates: rankCandidates('', legal), note: 'Missing move.' };
  }

  const exact = legal.find((m) => m.san === cleaned);
  if (exact) return { status: 'exact', san: exact.san, candidates: [] };

  const castle = castleKind(cleaned);
  if (castle) {
    const m = legal.find((x) => stripCheck(x.san) === castle);
    if (m) return { status: 'normalized', san: m.san, candidates: [], note: `"${raw}" read as ${m.san}` };
    return {
      status: 'illegal',
      candidates: rankCandidates(cleaned, legal),
      note: `${castle} is not legal here.`,
    };
  }

  const keys = rawKeys(cleaned);
  let matches = legal.filter((m) => moveKeys(m).some((k) => keys.includes(k)));

  // Missing piece letter: a bare square that no pawn can reach, but exactly one piece can.
  let addedPiece = false;
  if (matches.length === 0) {
    const sq = keys.map((k) => /^([a-h][1-8])$/.exec(k)?.[1]).find(Boolean);
    if (sq) {
      matches = legal.filter((m) => m.piece !== 'p' && m.to === sq);
      addedPiece = matches.length > 0;
    }
  }

  const sans = uniqueSans(matches);
  if (sans.length === 1) {
    const note = addedPiece ? `"${raw}" has no piece letter; only ${sans[0]} fits` : `"${raw}" read as ${sans[0]}`;
    return { status: 'normalized', san: sans[0], candidates: [], note };
  }
  if (sans.length > 1) {
    return { status: 'ambiguous', candidates: sans, note: `"${raw}" could be ${sans.join(' or ')}.` };
  }
  return { status: 'illegal', candidates: rankCandidates(cleaned, legal), note: `"${raw}" is not a legal move here.` };
}
