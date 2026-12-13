import { describe, expect, it } from 'vitest';
import { parseMoveText } from '../parseInput.ts';

describe('parseMoveText', () => {
  it('parses a full PGN with headers, comments, variations and NAGs', () => {
    const pgn = `[Event "Club Open"]
[Round "3"]
[White "Player A"]
[Black "?"]
[Date "2026.11.30"]
[Result "1-0"]

1. e4 {best by test} e5 2. Nf3 (2. f4 exf4) Nc6 $1 3. Bb5 a6 1-0`;
    const r = parseMoveText(pgn);
    expect(r.plies.map((p) => p.raw)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(r.metadata).toMatchObject({ event: 'Club Open', round: '3', white: 'Player A', black: null, date: '2026.11.30', result: '1-0' });
  });

  it('parses a loose typed list with kid notation, commas and "1..."', () => {
    const r = parseMoveText('1.e4, e5\n2) nf3 nc6\n3. bc4 1... bc5 4. 0-0 0-0 ½-½');
    expect(r.plies.map((p) => p.raw)).toEqual(['e4', 'e5', 'nf3', 'nc6', 'bc4', 'bc5', '0-0', '0-0']);
    expect(r.metadata.result).toBe('1/2-1/2');
  });

  it('does not mistake castling for a result', () => {
    const r = parseMoveText('e4 e5 Nf3 Nc6 Bc4 Bc5 0-0 0-1');
    expect(r.plies.at(-1)?.raw).toBe('0-0');
    expect(r.metadata.result).toBe('0-1');
  });
});
