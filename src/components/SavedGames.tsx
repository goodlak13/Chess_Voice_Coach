import { useState } from 'react';
import type { SavedGame } from '../lib/db.ts';

interface Props {
  games: SavedGame[];
  onEdit: (g: SavedGame) => void;
  onDelete: (g: SavedGame) => void;
}

function download(g: SavedGame) {
  const blob = new Blob([g.pgn], { type: 'application/x-chess-pgn' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const round = g.metadata.round ? `round-${g.metadata.round}` : g.id.slice(0, 8);
  a.download = `game-${round}.pgn`.replace(/[^\w.-]+/g, '_');
  a.click();
  URL.revokeObjectURL(a.href);
}

export function SavedGames({ games, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  if (games.length === 0) return null;
  return (
    <section className="card">
      <h2>Saved games ({games.length})</h2>
      <ul className="games">
        {games.map((g) => (
          <li key={g.id}>
            <div className="row spread">
              <div>
                <strong>
                  {g.metadata.white ?? '?'} vs {g.metadata.black ?? '?'}
                </strong>{' '}
                <span className="muted">
                  {g.metadata.event ? `${g.metadata.event} · ` : ''}
                  {g.metadata.round ? `R${g.metadata.round} · ` : ''}
                  {Math.ceil(g.sans.length / 2)} moves · {g.metadata.result ?? '*'} · player had {g.learnerColor}
                </span>
              </div>
              <div className="row">
                <button className="secondary" onClick={() => setOpen(open === g.id ? null : g.id)}>
                  PGN
                </button>
                <button className="secondary" onClick={() => download(g)}>
                  Download
                </button>
                <button className="secondary" onClick={() => onEdit(g)}>
                  Edit
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm('Delete this game?')) onDelete(g);
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
            {open === g.id && <pre className="pgn">{g.pgn}</pre>}
          </li>
        ))}
      </ul>
    </section>
  );
}
