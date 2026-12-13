import { useEffect, useState } from 'react';
import { InputPanel } from './components/InputPanel.tsx';
import { ReviewScreen } from './components/ReviewScreen.tsx';
import { SavedGames } from './components/SavedGames.tsx';
import { deleteGame, listGames, saveGame, type SavedGame } from './lib/db.ts';
import type { Draft } from './types.ts';

export function App() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [games, setGames] = useState<SavedGame[]>([]);
  const [flash, setFlash] = useState<string | null>(null);

  const refresh = () => listGames().then(setGames).catch((e) => setFlash(`Could not load saved games: ${e.message}`));
  useEffect(() => {
    refresh();
  }, []);

  async function onSave(d: Draft, pgn: string, sans: string[]) {
    await saveGame({ id: d.id, source: d.source, metadata: d.metadata, learnerColor: d.learnerColor!, sans, pgn });
    setDraft(null);
    setFlash('Game saved.');
    await refresh();
  }

  function onEdit(g: SavedGame) {
    setDraft({
      id: g.id,
      source: g.source,
      metadata: g.metadata,
      plies: g.sans.map((san) => ({ raw: san, confidence: 1, confirmed: true })),
      learnerColor: g.learnerColor,
      notes: null,
      photoUrl: null,
    });
  }

  return (
    <main>
      <header>
        <h1>Chess Voice Coach</h1>
        <span className="phase">Phase 1 · scoresheet → checked game</span>
      </header>
      {flash && (
        <p className="flash" onClick={() => setFlash(null)}>
          {flash}
        </p>
      )}
      {draft ? (
        <ReviewScreen draft={draft} onSave={onSave} onCancel={() => setDraft(null)} />
      ) : (
        <>
          <InputPanel
            onDraft={(d) => {
              setFlash(null);
              setDraft(d);
            }}
          />
          <SavedGames
            games={games}
            onEdit={onEdit}
            onDelete={async (g) => {
              await deleteGame(g.id);
              await refresh();
            }}
          />
        </>
      )}
    </main>
  );
}
