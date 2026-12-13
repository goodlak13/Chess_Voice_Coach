import type { CSSProperties } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Color } from '../lib/extraction.ts';

interface Props {
  fen: string;
  orientation: Color;
  from?: string;
  to?: string;
  /** Red tint on the board when the move here is the one that failed. */
  error?: boolean;
}

export function Board({ fen, orientation, from, to, error }: Props) {
  const squareStyles: Record<string, CSSProperties> = {};
  if (from) squareStyles[from] = { background: 'rgba(255, 210, 0, 0.45)' };
  if (to) squareStyles[to] = { background: 'rgba(255, 210, 0, 0.6)' };
  return (
    <div className={`board ${error ? 'board-error' : ''}`}>
      <Chessboard
        options={{
          id: 'review-board',
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          squareStyles,
          arrows: from && to ? [{ startSquare: from, endSquare: to, color: 'rgba(0, 120, 255, 0.7)' }] : [],
          animationDurationInMs: 150,
        }}
      />
    </div>
  );
}
