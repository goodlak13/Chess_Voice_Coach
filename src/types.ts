import type { GameMetadata } from './lib/extraction.ts';
import type { Color } from './lib/extraction.ts';
import type { Ply } from './lib/validate.ts';

/** A game being checked, before it is saved. */
export interface Draft {
  id?: string; // set when re-editing a saved game
  source: 'photo' | 'paste';
  metadata: GameMetadata;
  plies: Ply[];
  learnerColor: Color | null;
  notes: string | null;
  photoUrl: string | null;
}
