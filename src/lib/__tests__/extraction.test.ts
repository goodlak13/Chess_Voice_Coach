import { describe, expect, it } from 'vitest';
import { sanitizeExtraction } from '../extraction.ts';

describe('sanitizeExtraction', () => {
  it('cleans model output: renumbers, scales percent confidence, drops blank rows, validates result', () => {
    const r = sanitizeExtraction({
      metadata: { white: ' A ', black: '', result: '½-½', round: 3 },
      moves: [
        { moveNumber: 1, white: 'e4', black: 'e5', whiteConfidence: 98, blackConfidence: 0.6 },
        { moveNumber: 2, white: null, black: null },
        { moveNumber: 2, white: 'Nf3', black: null, whiteConfidence: 'x' },
      ],
      notes: '',
    });
    expect(r.metadata).toMatchObject({ white: 'A', black: null, result: '1/2-1/2', round: null });
    expect(r.moves).toHaveLength(2);
    expect(r.moves[0]).toMatchObject({ moveNumber: 1, whiteConfidence: 0.98, blackConfidence: 0.6 });
    expect(r.moves[1]).toMatchObject({ moveNumber: 2, white: 'Nf3', black: null, whiteConfidence: 0.5, blackConfidence: 1 });
    expect(r.notes).toBeNull();
  });
  it('throws when there are no moves', () => {
    expect(() => sanitizeExtraction({ moves: [] })).toThrow(/No moves/);
    expect(() => sanitizeExtraction('nonsense')).toThrow();
  });
});
