import { Chess } from 'chess.js';
import type { Color, GameMetadata } from './extraction.ts';

/** PGN date wants YYYY.MM.DD; accept ISO or as-written and fall back to "????.??.??". */
export function pgnDate(date: string | null): string {
  if (!date) return '????.??.??';
  const iso = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(date.trim());
  if (iso) return `${iso[1]}.${iso[2].padStart(2, '0')}.${iso[3].padStart(2, '0')}`;
  return '????.??.??';
}

export function buildPgn(meta: GameMetadata, sans: string[], learnerColor: Color | null): string {
  const chess = new Chess();
  for (const san of sans) chess.move(san); // throws if not legal: callers pass validated SANs only
  chess.setHeader('Event', meta.event || '?');
  chess.setHeader('Site', '?');
  chess.setHeader('Date', pgnDate(meta.date));
  chess.setHeader('Round', meta.round || '?');
  chess.setHeader('White', meta.white || '?');
  chess.setHeader('Black', meta.black || '?');
  chess.setHeader('Result', meta.result || '*');
  if (learnerColor) chess.setHeader('LearnerColor', learnerColor);
  return chess.pgn({ maxWidth: 80 });
}

/** Guess the learner's color by matching a locally stored learner name against the player names. */
export function guessLearnerColor(meta: GameMetadata, learnerName: string): Color | null {
  const name = learnerName.trim().toLowerCase();
  if (name.length < 2) return null;
  const w = meta.white?.toLowerCase().includes(name) ?? false;
  const b = meta.black?.toLowerCase().includes(name) ?? false;
  if (w && !b) return 'white';
  if (b && !w) return 'black';
  return null;
}
