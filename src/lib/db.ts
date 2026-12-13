// IndexedDB storage. Phase 2+ will add stores (analyses, summaries) with a version bump.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Color, GameMetadata } from './extraction.ts';

export interface SavedGame {
  id: string;
  createdAt: number;
  updatedAt: number;
  source: 'photo' | 'paste';
  metadata: GameMetadata;
  learnerColor: Color;
  sans: string[];
  pgn: string;
}

interface CoachDB extends DBSchema {
  games: { key: string; value: SavedGame; indexes: { byCreatedAt: number } };
}

const DB_NAME = 'chess-voice-coach';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<CoachDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<CoachDB>> {
  dbPromise ??= openDB<CoachDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      const games = db.createObjectStore('games', { keyPath: 'id' });
      games.createIndex('byCreatedAt', 'createdAt');
    },
  });
  return dbPromise;
}

export async function saveGame(game: Omit<SavedGame, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<SavedGame> {
  const db = await getDb();
  const now = Date.now();
  const existing = game.id ? await db.get('games', game.id) : undefined;
  const record: SavedGame = {
    ...game,
    id: game.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.put('games', record);
  return record;
}

export async function listGames(): Promise<SavedGame[]> {
  const db = await getDb();
  return (await db.getAllFromIndex('games', 'byCreatedAt')).reverse();
}

export async function getGame(id: string): Promise<SavedGame | undefined> {
  return (await getDb()).get('games', id);
}

export async function deleteGame(id: string): Promise<void> {
  await (await getDb()).delete('games', id);
}
