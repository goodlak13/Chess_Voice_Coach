import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteGame, getGame, listGames, saveGame } from '../db.ts';

const meta = { white: 'A', black: 'B', event: null, round: '1', date: null, result: '1-0' as const };

describe('IndexedDB game store', () => {
  it('saves, updates, lists newest first, and deletes', async () => {
    const g1 = await saveGame({ source: 'paste', metadata: meta, learnerColor: 'white', sans: ['e4'], pgn: '1. e4 *' });
    await new Promise((r) => setTimeout(r, 2));
    const g2 = await saveGame({ source: 'photo', metadata: meta, learnerColor: 'black', sans: ['d4'], pgn: '1. d4 *' });
    expect((await listGames()).map((g) => g.id)).toEqual([g2.id, g1.id]);

    const updated = await saveGame({ ...g1, sans: ['e4', 'e5'] });
    expect(updated.id).toBe(g1.id);
    expect(updated.createdAt).toBe(g1.createdAt);
    expect((await getGame(g1.id))?.sans).toEqual(['e4', 'e5']);

    await deleteGame(g1.id);
    expect((await listGames()).map((g) => g.id)).toEqual([g2.id]);
  });
});
