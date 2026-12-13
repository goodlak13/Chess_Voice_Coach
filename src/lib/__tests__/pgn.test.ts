import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildPgn, guessLearnerColor, pgnDate } from '../pgn.ts';
import type { GameMetadata } from '../extraction.ts';

const meta: GameMetadata = { white: 'Sam Lee', black: 'Alex Kim', event: 'Winter Scholastic', round: '2', date: '2026-12-06', result: '1-0' };

describe('buildPgn', () => {
  it('writes headers and moves that chess.js can load back', () => {
    const pgn = buildPgn(meta, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'], 'white');
    expect(pgn).toContain('[Event "Winter Scholastic"]');
    expect(pgn).toContain('[Date "2026.12.06"]');
    expect(pgn).toContain('[LearnerColor "white"]');
    const c = new Chess();
    c.loadPgn(pgn);
    expect(c.isCheckmate()).toBe(true);
    expect(c.getHeaders().Result).toBe('1-0');
  });
  it('throws on an illegal SAN rather than saving a bad game', () => {
    expect(() => buildPgn(meta, ['e4', 'e4'], 'white')).toThrow();
  });
});

describe('pgnDate', () => {
  it('normalizes dates', () => {
    expect(pgnDate('2026-12-6')).toBe('2026.12.06');
    expect(pgnDate('Dec 6')).toBe('????.??.??');
    expect(pgnDate(null)).toBe('????.??.??');
  });
});

describe('guessLearnerColor', () => {
  it('matches a locally stored name to one side', () => {
    expect(guessLearnerColor(meta, 'sam')).toBe('white');
    expect(guessLearnerColor(meta, 'Alex')).toBe('black');
    expect(guessLearnerColor(meta, '')).toBeNull();
    expect(guessLearnerColor(meta, 'Jordan')).toBeNull();
  });
});
