import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board.tsx';
import { MetadataForm } from './MetadataForm.tsx';
import type { Color, GameMetadata } from '../lib/extraction.ts';
import { validateGame, type GameCheck, type Ply, type PlyCheck } from '../lib/validate.ts';
import { buildPgn } from '../lib/pgn.ts';
import type { Draft } from '../types.ts';

interface Props {
  draft: Draft;
  onSave: (d: Draft, pgn: string, sans: string[]) => Promise<void>;
  onCancel: () => void;
}

const START_FEN = new Chess().fen();

function cellClass(c: PlyCheck, selected: boolean): string {
  const cls = ['ply', `ply-${c.status}`];
  if (c.lowConfidence) cls.push('ply-low');
  if (selected) cls.push('ply-selected');
  return cls.join(' ');
}

function describe(c: PlyCheck): string {
  switch (c.status) {
    case 'exact':
      return 'Legal.';
    case 'normalized':
      return `Fixed notation: ${c.note ?? ''}`;
    case 'ambiguous':
      return `${c.note ?? 'Ambiguous.'} Pick the right one.`;
    case 'illegal':
      return `${c.note ?? 'Illegal.'} Closest legal moves are listed first.`;
    case 'empty':
      return 'Missing move. Pick what was played.';
    case 'unchecked':
      return 'Not checked yet: fix the first problem above it.';
  }
}

export function ReviewScreen({ draft, onSave, onCancel }: Props) {
  const [plies, setPlies] = useState<Ply[]>(draft.plies);
  const [metadata, setMetadata] = useState<GameMetadata>(draft.metadata);
  const [learnerColor, setLearnerColor] = useState<Color | null>(draft.learnerColor);
  const [selected, setSelected] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showPhoto, setShowPhoto] = useState(true);

  const check: GameCheck = useMemo(() => validateGame(plies), [plies]);

  // Jump to the first problem whenever it moves (after a fix the rest of the game re-validates).
  useEffect(() => {
    if (check.firstErrorIndex !== null) setSelected(check.firstErrorIndex);
    else if (check.needsReview.length) setSelected(check.needsReview[0]);
  }, [check.firstErrorIndex, check.needsReview.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = selected !== null ? check.plies[selected] : undefined;
  useEffect(() => setTyped(sel?.raw ?? ''), [selected, sel?.raw]);

  const boardFen = sel?.fenBefore ?? (sel ? START_FEN : check.finalFen);
  const isError = sel ? ['illegal', 'ambiguous', 'empty'].includes(sel.status) : false;

  function update(i: number, patch: Partial<Ply>) {
    setPlies((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  }
  function setMove(i: number, raw: string) {
    update(i, { raw: raw.trim(), confidence: 1, confirmed: true });
  }
  function insertBefore(i: number) {
    setPlies((ps) => [...ps.slice(0, i), { raw: '', confidence: 0 }, ...ps.slice(i)]);
    setSelected(i);
  }
  function remove(i: number) {
    setPlies((ps) => ps.filter((_, j) => j !== i));
    setSelected(null);
  }
  function addAtEnd() {
    setPlies((ps) => [...ps, { raw: '', confidence: 0 }]);
    setSelected(plies.length);
  }

  const canSave = check.firstErrorIndex === null && plies.length > 0 && learnerColor !== null;

  async function save() {
    if (!canSave || !learnerColor) return;
    setSaving(true);
    setSaveError(null);
    try {
      const pgn = buildPgn(metadata, check.sans, learnerColor);
      await onSave({ ...draft, plies, metadata, learnerColor }, pgn, check.sans);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  // Rows of [white, black] for the move table.
  const rows: Array<[PlyCheck, PlyCheck | undefined]> = [];
  for (let i = 0; i < check.plies.length; i += 2) rows.push([check.plies[i], check.plies[i + 1]]);

  const summary =
    check.firstErrorIndex !== null
      ? `Problem at move ${check.plies[check.firstErrorIndex].moveNumber}${
          check.plies[check.firstErrorIndex].color === 'black' ? '…' : '.'
        } Fix it and the rest re-checks automatically.`
      : `All ${check.sans.length} moves are legal.${
          check.needsReview.length ? ` ${check.needsReview.length} low-confidence move(s) are highlighted; worth a glance.` : ''
        }`;

  return (
    <div className="review">
      <section className="card">
        <div className="row spread">
          <h2>Check the moves</h2>
          <button className="secondary" onClick={onCancel}>
            Back
          </button>
        </div>
        <p className={check.firstErrorIndex !== null ? 'error' : 'ok'}>{summary}</p>
        {draft.notes && <p className="muted">Reader note: {draft.notes}</p>}
        <p className="legend">
          <span className="ply ply-normalized">fixed notation</span>
          <span className="ply ply-low">low confidence</span>
          <span className="ply ply-illegal">needs fixing</span>
          <span className="ply ply-unchecked">not checked yet</span>
        </p>
      </section>

      <div className="review-grid">
        <section className="card">
          <Board fen={boardFen} orientation={learnerColor ?? 'white'} from={sel?.from} to={sel?.to} error={isError} />
          {sel && (
            <div className="editor stack">
              <h3>
                Move {sel.moveNumber}
                {sel.color === 'white' ? '.' : '…'} ({sel.color})
              </h3>
              <p>
                Written: <code>{sel.raw || '(blank)'}</code>
                {draft.source === 'photo' && <span className="muted"> · read confidence {Math.round(sel.confidence * 100)}%</span>}
                {sel.san && sel.san !== sel.raw && (
                  <>
                    {' '}
                    → <strong>{sel.san}</strong>
                  </>
                )}
              </p>
              <p className="muted">{describe(sel)}</p>

              {sel.candidates.length > 0 && (
                <div className="candidates">
                  {sel.candidates.map((san) => (
                    <button key={san} className="chip" onClick={() => setMove(sel.index, san)}>
                      {san}
                    </button>
                  ))}
                </div>
              )}

              {sel.status !== 'unchecked' && (
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (typed.trim()) setMove(sel.index, typed);
                  }}
                >
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Corrected move" />
                  <button type="submit">Apply</button>
                </form>
              )}

              <div className="row">
                {sel.lowConfidence && sel.san && (
                  <button className="secondary" onClick={() => update(sel.index, { confirmed: true })}>
                    Looks right
                  </button>
                )}
                <button className="secondary" onClick={() => insertBefore(sel.index)} title="The sheet skipped a move">
                  Insert missing move before
                </button>
                <button className="danger" onClick={() => remove(sel.index)} title="Extra or duplicated move">
                  Delete move
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          {draft.photoUrl && (
            <div className="stack">
              <button className="link" onClick={() => setShowPhoto((v) => !v)}>
                {showPhoto ? 'Hide' : 'Show'} scoresheet photo
              </button>
              {showPhoto && (
                <a href={draft.photoUrl} target="_blank" rel="noreferrer">
                  <img className="preview small" src={draft.photoUrl} alt="Scoresheet" />
                </a>
              )}
            </div>
          )}
          <table className="moves">
            <tbody>
              {rows.map(([w, b]) => (
                <tr key={w.index}>
                  <td className="num">{w.moveNumber}.</td>
                  {[w, b].map((c, k) =>
                    c ? (
                      <td key={k}>
                        <button className={cellClass(c, c.index === selected)} onClick={() => setSelected(c.index)} title={c.note}>
                          {c.san ?? (c.raw || '—')}
                        </button>
                      </td>
                    ) : (
                      <td key={k} />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <button className="secondary" onClick={addAtEnd}>
            Add move at end
          </button>
        </section>
      </div>

      <section className="card">
        <MetadataForm metadata={metadata} onChange={setMetadata} learnerColor={learnerColor} onLearnerColor={setLearnerColor} />
        <div className="row">
          <button onClick={save} disabled={!canSave || saving}>
            {saving ? 'Saving…' : 'Save game'}
          </button>
          {!canSave && (
            <span className="muted">
              {check.firstErrorIndex !== null ? 'Fix the highlighted move first.' : learnerColor === null ? 'Choose which color the player had.' : ''}
            </span>
          )}
        </div>
        {saveError && <p className="error">{saveError}</p>}
      </section>
    </div>
  );
}
