import { useEffect, useState } from 'react';
import type { Color, GameMetadata } from '../lib/extraction.ts';
import { guessLearnerColor } from '../lib/pgn.ts';

interface Props {
  metadata: GameMetadata;
  onChange: (m: GameMetadata) => void;
  learnerColor: Color | null;
  onLearnerColor: (c: Color) => void;
}

// Stored only in this browser, used to auto-detect the learner's color. Never sent to any API.
const LEARNER_NAME_KEY = 'cvc.learnerName';

const FIELDS: Array<[keyof GameMetadata, string]> = [
  ['white', 'White'],
  ['black', 'Black'],
  ['event', 'Event'],
  ['round', 'Round'],
  ['date', 'Date'],
];

export function MetadataForm({ metadata, onChange, learnerColor, onLearnerColor }: Props) {
  const [learnerName, setLearnerName] = useState(() => localStorage.getItem(LEARNER_NAME_KEY) ?? '');

  useEffect(() => {
    localStorage.setItem(LEARNER_NAME_KEY, learnerName);
  }, [learnerName]);

  // Auto-pick the color when the saved learner name matches exactly one player.
  useEffect(() => {
    if (learnerColor) return;
    const guess = guessLearnerColor(metadata, learnerName);
    if (guess) onLearnerColor(guess);
  }, [metadata.white, metadata.black, learnerName]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack">
      <h3>Game details</h3>
      <div className="grid-form">
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input value={metadata[key] ?? ''} onChange={(e) => onChange({ ...metadata, [key]: e.target.value || null })} />
          </label>
        ))}
        <label>
          Result
          <select
            value={metadata.result ?? '*'}
            onChange={(e) => onChange({ ...metadata, result: e.target.value as GameMetadata['result'] })}
          >
            <option value="1-0">1-0 (White won)</option>
            <option value="0-1">0-1 (Black won)</option>
            <option value="1/2-1/2">½-½ (Draw)</option>
            <option value="*">* (Unknown)</option>
          </select>
        </label>
      </div>

      <fieldset className={learnerColor ? '' : 'needs-answer'}>
        <legend>Which color did the player have?</legend>
        {(['white', 'black'] as const).map((c) => (
          <label key={c} className="inline">
            <input type="radio" name="learnerColor" checked={learnerColor === c} onChange={() => onLearnerColor(c)} />
            {c === 'white' ? `White${metadata.white ? ` (${metadata.white})` : ''}` : `Black${metadata.black ? ` (${metadata.black})` : ''}`}
          </label>
        ))}
        <label className="muted small">
          Player's name as written on sheets (kept in this browser only; used to pick the color automatically):
          <input value={learnerName} onChange={(e) => setLearnerName(e.target.value)} placeholder="e.g. first name" />
        </label>
      </fieldset>
    </div>
  );
}
