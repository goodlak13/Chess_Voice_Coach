// Parses a pasted PGN or a loose typed move list ("1. e4 e5 2. nf3 nc6 ...").
// Moves are NOT validated here; they go through the same notation checker as photo moves.

import type { GameMetadata } from './extraction.ts';
import type { Ply } from './validate.ts';

export interface ParsedText {
  metadata: GameMetadata;
  plies: Ply[];
}

const RESULT_TOKEN = /^(1-0|0-1|1\/2-1\/2|½-½|\*)$/;

function stripNested(text: string, open: string, close: string): string {
  let out = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === open) depth++;
    else if (ch === close && depth > 0) depth--;
    else if (depth === 0) out += ch;
  }
  return out;
}

export function parseMoveText(text: string): ParsedText {
  const metadata: GameMetadata = { white: null, black: null, event: null, round: null, date: null, result: null };
  const tags: Record<string, string> = {};
  let body = text.replace(/\[\s*(\w+)\s+"([^"]*)"\s*\]/g, (_, k: string, v: string) => {
    tags[k.toLowerCase()] = v.trim();
    return ' ';
  });
  const tag = (k: string) => {
    const v = tags[k];
    return v && !/^\?+$/.test(v) && !/^\?{4}\.\?\?\.\?\?$/.test(v) ? v : null;
  };
  metadata.white = tag('white');
  metadata.black = tag('black');
  metadata.event = tag('event');
  metadata.round = tag('round');
  metadata.date = tag('date');

  body = body.replace(/\{[^}]*\}/g, ' '); // comments
  body = body.replace(/;[^\n]*/g, ' '); // rest-of-line comments
  body = stripNested(body, '(', ')'); // variations
  body = body.replace(/\$\d+/g, ' '); // NAGs
  body = body.replace(/\b\d+\s*(\.{1,3}|…|\))/g, ' '); // move numbers: "1.", "1...", "12)"

  const plies: Ply[] = [];
  let result: GameMetadata['result'] = null;
  for (const token of body.split(/[\s,]+/)) {
    const t = token.trim();
    if (!t) continue;
    if (RESULT_TOKEN.test(t)) {
      result = (t === '½-½' ? '1/2-1/2' : t) as GameMetadata['result'];
      continue;
    }
    if (/^\.+$/.test(t)) continue;
    plies.push({ raw: t, confidence: 1 });
  }
  const tagResult = tag('result');
  metadata.result = (tagResult && RESULT_TOKEN.test(tagResult) ? tagResult : result) as GameMetadata['result'];
  return { metadata, plies };
}
