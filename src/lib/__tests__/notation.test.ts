import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { castleKind, cleanRaw, resolveMove } from '../notation.ts';

function legalAfter(...sans: string[]) {
  const c = new Chess();
  sans.forEach((s) => c.move(s));
  return c.moves({ verbose: true });
}

const start = legalAfter();

describe('cleanRaw / castleKind', () => {
  it('strips annotations, figurines and en passant suffixes', () => {
    expect(cleanRaw(' Nf3!? ')).toBe('Nf3');
    expect(cleanRaw('♘f3')).toBe('Nf3');
    expect(cleanRaw('exd6 e.p.')).toBe('exd6');
    expect(cleanRaw('e×d5')).toBe('exd5');
  });
  it('recognises kid castling', () => {
    for (const s of ['0-0', 'o-o', 'O-O', '00', '0-0+']) expect(castleKind(s)).toBe('O-O');
    for (const s of ['0-0-0', 'o-o-o', '000']) expect(castleKind(s)).toBe('O-O-O');
    expect(castleKind('0-1')).toBeNull();
  });
});

describe('resolveMove', () => {
  it('accepts exact SAN', () => {
    expect(resolveMove('e4', start)).toMatchObject({ status: 'exact', san: 'e4' });
    expect(resolveMove('Nf3', start)).toMatchObject({ status: 'exact', san: 'Nf3' });
  });

  it('upper-cases lowercase piece letters and squares', () => {
    expect(resolveMove('nf3', start)).toMatchObject({ status: 'normalized', san: 'Nf3' });
    expect(resolveMove('NF3', start)).toMatchObject({ status: 'normalized', san: 'Nf3' });
    expect(resolveMove('E4', start)).toMatchObject({ status: 'normalized', san: 'e4' });
  });

  it('adds a missing piece letter when only one piece can reach the square', () => {
    expect(resolveMove('f3', legalAfter('e4', 'e5'))).toMatchObject({ status: 'exact', san: 'f3' }); // pawn f2-f3 exists
    // c2-c4 is legal, so a bare "c4" stays a pawn move: pieces are only tried when no pawn can go there.
    expect(resolveMove('c4', legalAfter('e4', 'e5', 'Nf3', 'Nc6'))).toMatchObject({ status: 'exact', san: 'c4' });
    // No pawn can reach b5; only the f1 bishop can.
    const r2 = resolveMove('b5', legalAfter('e4', 'e5', 'Nf3', 'Nc6', 'a3', 'a6'));
    expect(r2).toMatchObject({ status: 'normalized', san: 'Bb5' });
    expect(r2.note).toMatch(/no piece letter/);
  });

  it('adds a missing x for captures', () => {
    const legal = legalAfter('e4', 'd5');
    expect(resolveMove('ed5', legal)).toMatchObject({ status: 'normalized', san: 'exd5' });
    const legal2 = legalAfter('e4', 'e5', 'Nf3', 'Nc6', 'd4', 'd6', 'd5', 'Nb4');
    expect(resolveMove('Nxe5', legal2)).toMatchObject({ status: 'exact', san: 'Nxe5' });
    expect(resolveMove('Ne5', legal2)).toMatchObject({ status: 'normalized', san: 'Nxe5' });
    expect(resolveMove('ne5', legal2)).toMatchObject({ status: 'normalized', san: 'Nxe5' });
  });

  it('adds a missing + / # and tolerates an extra one', () => {
    const legal = legalAfter('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6');
    expect(resolveMove('Qxf7', legal)).toMatchObject({ status: 'normalized', san: 'Qxf7#' });
    expect(resolveMove('qf7', legal)).toMatchObject({ status: 'normalized', san: 'Qxf7#' });
    expect(resolveMove('Nc3+', legal)).toMatchObject({ status: 'normalized', san: 'Nc3' });
  });

  it('handles 0-0 and o-o-o', () => {
    const legal = legalAfter('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5');
    expect(resolveMove('0-0', legal)).toMatchObject({ status: 'normalized', san: 'O-O' });
    expect(resolveMove('o-o', legal)).toMatchObject({ status: 'normalized', san: 'O-O' });
    expect(resolveMove('0-0-0', legal).status).toBe('illegal');
  });

  it('treats lowercase b as bishop or b-pawn, whichever is legal', () => {
    // b-pawn capture written without x: 1.b4 a5 2.bxa5
    expect(resolveMove('ba5', legalAfter('b4', 'a5'))).toMatchObject({ status: 'normalized', san: 'bxa5' });
    // bishop written in lowercase
    expect(resolveMove('bc4', legalAfter('e4', 'e5'))).toMatchObject({ status: 'normalized', san: 'Bc4' });
  });

  it('accepts long algebraic and promotions without "="', () => {
    expect(resolveMove('e2-e4', start)).toMatchObject({ status: 'normalized', san: 'e4' });
    expect(resolveMove('Ng1-f3', start)).toMatchObject({ status: 'normalized', san: 'Nf3' });
    const c = new Chess('8/4P3/8/8/8/8/k7/7K w - - 0 1');
    const legal = c.moves({ verbose: true });
    expect(resolveMove('e8Q', legal)).toMatchObject({ status: 'normalized', san: 'e8=Q' });
    expect(resolveMove('e8q', legal)).toMatchObject({ status: 'normalized', san: 'e8=Q' });
    expect(resolveMove('e8=N', legal)).toMatchObject({ status: 'exact', san: 'e8=N' });
  });

  it('reports ambiguity instead of guessing', () => {
    // Both knights can reach d2 after 1.d4 d5 2.Nf3 Nf6 3.e3 e6 (Nb1-d2 and Nf3-d2).
    const legal = legalAfter('d4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6');
    const r = resolveMove('Nd2', legal);
    expect(r.status).toBe('ambiguous');
    expect(r.candidates.sort()).toEqual(['Nbd2', 'Nfd2']);
    expect(resolveMove('Nbd2', legal)).toMatchObject({ status: 'exact', san: 'Nbd2' });
  });

  it('flags illegal moves with similarity-ranked candidates (Nf5 → Nf3)', () => {
    const r = resolveMove('Nf5', start);
    expect(r.status).toBe('illegal');
    expect(r.candidates[0]).toBe('Nf3');
    expect(r.candidates.length).toBeGreaterThan(1);
  });

  it('ranks look-alike handwriting first (Nt3 → Nf3, e5 → e3/e4)', () => {
    expect(resolveMove('Nt3', start).candidates[0]).toBe('Nf3');
    // 5 and 3 look alike, so e3 ranks first; same-file pawn pushes follow.
    const c = resolveMove('e5', start).candidates;
    expect(c[0]).toBe('e3');
    expect(c.slice(0, 4)).toContain('e4');
  });

  it('marks blanks as empty with candidates', () => {
    const r = resolveMove('', start);
    expect(r.status).toBe('empty');
    expect(r.candidates.length).toBeGreaterThan(0);
  });
});
