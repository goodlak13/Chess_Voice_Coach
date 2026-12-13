// Ranks legal moves by how likely they are to be what the handwriting meant.
// Weighted edit distance where look-alike characters (f/t, 3/5, 1/7, g/9 ...) are cheap to swap.

import type { Move } from 'chess.js';

const CONFUSABLE_PAIRS = [
  'ft', '35', '38', '58', '56', '68', '6b', '17', '1l', '1i', 'g9', 'gq', '9q', 'ec', 'ad', 'ao', 'bh',
  'hn', 'nr', 'bd', 'b8', 'br', '2z', '49', '0o', '0d', 'kr', 'qg', '4h', 'cg', 'uv', 'nm', 'cs', '7f',
];
const CONFUSABLE = new Set(CONFUSABLE_PAIRS.flatMap(([a, b]) => [a + b, b + a]));

const SUB_LOOKALIKE = 0.4;
const SUB_OTHER = 1;
const INDEL = 1;

export function charCost(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return 0;
  return CONFUSABLE.has(x + y) ? SUB_LOOKALIKE : SUB_OTHER;
}

/** Levenshtein with look-alike substitutions discounted. Case-insensitive. */
export function weightedDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j * INDEL);
  for (let i = 1; i <= m; i++) {
    const cur = [i * INDEL];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + INDEL, cur[j - 1] + INDEL, prev[j - 1] + charCost(a[i - 1], b[j - 1]));
    }
    prev = cur;
  }
  return prev[n];
}

const simplify = (s: string) => s.replace(/[x:+#=\-!?\s]/gi, '');

/** Score a legal move against the written text; lower is closer. */
export function scoreCandidate(written: string, m: Move): number {
  const w = simplify(written);
  if (!w) return 0;
  const forms = [simplify(m.san), `${m.from}${m.to}`, m.to];
  let best = Math.min(...forms.map((f) => weightedDistance(w, f)));

  // Same destination square or same piece is a strong hint the reading was close.
  const sq = /([a-h])([1-8])(?!.*[a-h][1-8])/i.exec(w);
  if (sq && sq[0].toLowerCase() === m.to) best -= 0.5;
  const piece = /^[NBRQK]/.exec(w)?.[0];
  if (piece && piece.toLowerCase() === m.piece) best -= 0.3;
  if (!piece && /^[a-h]/.test(w) && m.piece === 'p') best -= 0.1;
  return best;
}

/** Legal SANs ranked by similarity to what was written. Empty text → pawn moves and developing moves first, alphabetically. */
export function rankCandidates(written: string, legal: Move[], limit = 8): string[] {
  const scored = legal.map((m) => ({ san: m.san, score: scoreCandidate(written, m) }));
  scored.sort((a, b) => a.score - b.score || a.san.localeCompare(b.san));
  return [...new Set(scored.map((s) => s.san))].slice(0, limit);
}
