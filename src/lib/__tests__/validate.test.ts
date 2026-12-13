import { describe, expect, it } from 'vitest';
import { rowsToPlies, validateGame, type Ply } from '../validate.ts';

const plies = (...raws: string[]): Ply[] => raws.map((raw) => ({ raw, confidence: 1 }));

describe('validateGame', () => {
  it('replays a full kid-notation game to legal SAN', () => {
    const g = validateGame(plies('e4', 'e5', 'nf3', 'nc6', 'bc4', 'bc5', '0-0', 'nf6', 'd3', 'o-o'));
    expect(g.firstErrorIndex).toBeNull();
    expect(g.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6', 'd3', 'O-O']);
    expect(g.plies.every((p) => p.status === 'exact' || p.status === 'normalized')).toBe(true);
  });

  it('stops at the first illegal move and leaves later moves unchecked', () => {
    const g = validateGame(plies('e4', 'e5', 'Nf5', 'Nc6', 'Bc4'));
    expect(g.firstErrorIndex).toBe(2);
    expect(g.plies[2]).toMatchObject({ status: 'illegal', moveNumber: 2, color: 'white' });
    expect(g.plies[2].candidates[0]).toBe('Nf3');
    expect(g.plies[2].fenBefore).toContain('4p3/4P3'); // position after 1.e4 e5
    expect(g.plies[3].status).toBe('unchecked');
    expect(g.plies[4].status).toBe('unchecked');
    expect(g.sans).toEqual(['e4', 'e5']);
  });

  it('re-validates the rest after the parent fixes a move', () => {
    const input = plies('e4', 'e5', 'Nf5', 'Nc6', 'Bc4');
    input[2] = { raw: 'Nf3', confidence: 1, confirmed: true };
    const g = validateGame(input);
    expect(g.firstErrorIndex).toBeNull();
    expect(g.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  });

  it('highlights low-confidence moves even when legal, until confirmed', () => {
    const input: Ply[] = [
      { raw: 'e4', confidence: 0.95 },
      { raw: 'e5', confidence: 0.4 },
    ];
    let g = validateGame(input);
    expect(g.firstErrorIndex).toBeNull();
    expect(g.plies[1].lowConfidence).toBe(true);
    expect(g.needsReview).toEqual([1]);
    input[1] = { ...input[1], confirmed: true };
    g = validateGame(input);
    expect(g.needsReview).toEqual([]);
  });

  it('flags an ambiguous move as the first error', () => {
    const g = validateGame(plies('d4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6', 'Nd2'));
    expect(g.firstErrorIndex).toBe(6);
    expect(g.plies[6].status).toBe('ambiguous');
  });
});

describe('rowsToPlies', () => {
  it('flattens rows, keeps a mid-game blank and drops trailing blanks', () => {
    const p = rowsToPlies([
      { moveNumber: 1, white: 'e4', black: 'e5', whiteConfidence: 1, blackConfidence: 0.8 },
      { moveNumber: 2, white: null, black: 'Nc6', whiteConfidence: 1, blackConfidence: 1 },
      { moveNumber: 3, white: 'Bc4', black: null, whiteConfidence: 0.9, blackConfidence: 1 },
    ]);
    expect(p.map((x) => x.raw)).toEqual(['e4', 'e5', '', 'Nc6', 'Bc4']);
    expect(p[1].confidence).toBe(0.8);
    expect(validateGame(p).plies[2].status).toBe('empty');
  });
});
