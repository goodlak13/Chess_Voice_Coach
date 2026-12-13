import { useRef, useState } from 'react';
import { extractScoresheet } from '../lib/api.ts';
import { prepareImage, type PreparedImage } from '../lib/image.ts';
import { parseMoveText } from '../lib/parseInput.ts';
import { rowsToPlies } from '../lib/validate.ts';
import type { Draft } from '../types.ts';

interface Props {
  onDraft: (d: Draft) => void;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

export function InputPanel({ onDraft }: Props) {
  const [tab, setTab] = useState<'photo' | 'paste'>('photo');
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStatus('Preparing photo…');
    try {
      setImage(await prepareImage(file));
      setStatus(null);
    } catch (e) {
      setStatus(null);
      setError(`Could not read that image: ${(e as Error).message}`);
    }
  }

  async function readScoresheet() {
    if (!image) return;
    setBusy(true);
    setError(null);
    setStatus('Reading the scoresheet with Gemini… (usually 5–20 s)');
    abortRef.current = new AbortController();
    try {
      const result = await extractScoresheet(image, {
        signal: abortRef.current.signal,
        onWait: (s) =>
          setStatus(s > 0 ? `Gemini free-tier limit hit. Retrying in ${s}s…` : 'Retrying…'),
      });
      onDraft({
        source: 'photo',
        metadata: result.metadata,
        plies: rowsToPlies(result.moves),
        learnerColor: null,
        notes: result.notes,
        photoUrl: image.previewUrl,
      });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  function checkPasted() {
    const parsed = parseMoveText(text);
    if (parsed.plies.length === 0) {
      setError('No moves found. Paste a PGN or a list like "1. e4 e5 2. Nf3 Nc6".');
      return;
    }
    setError(null);
    onDraft({ source: 'paste', metadata: parsed.metadata, plies: parsed.plies, learnerColor: null, notes: null, photoUrl: null });
  }

  return (
    <section className="card">
      <div className="tabs">
        <button className={tab === 'photo' ? 'active' : ''} onClick={() => setTab('photo')}>
          Scoresheet photo
        </button>
        <button className={tab === 'paste' ? 'active' : ''} onClick={() => setTab('paste')}>
          Paste PGN / moves
        </button>
      </div>

      {tab === 'photo' ? (
        <div className="stack">
          <p className="muted">One scoresheet per photo. Lay it flat, fill the frame, avoid shadows.</p>
          <div className="row">
            <label className="button">
              Take photo
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <label className="button secondary">
              Choose file
              <input type="file" accept={ACCEPT} hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
          </div>
          {image && (
            <>
              {image.mimeType.startsWith('image/hei') ? (
                <p className="muted">HEIC photo selected (no preview in this browser; it will still be read).</p>
              ) : (
                <img className="preview" src={image.previewUrl} alt="Scoresheet preview" />
              )}
              <div className="row">
                <button onClick={readScoresheet} disabled={busy}>
                  Read scoresheet
                </button>
                {busy && (
                  <button className="secondary" onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="stack">
          <textarea
            rows={10}
            placeholder={'[White "…"]\n\n1. e4 e5 2. nf3 nc6 3. Bc4 0-0 …'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row">
            <button onClick={checkPasted} disabled={!text.trim()}>
              Check moves
            </button>
          </div>
        </div>
      )}

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
