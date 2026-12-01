import type { ReactNode } from 'react';
import Svg, { G } from 'react-native-svg';
import type { Pt, Stroke } from '../../state/whiteboard';
import type { QuickShape, QuickShapeKind } from './quickshape';
import { StrokeShape } from './StrokeSvg';

// Sul web niente Skia né Pencil: l'inchiostro resta in SVG e i tocchi passano tutti dal gestore della lavagna.
export type InkView = { tx: number; ty: number; S: number };
export type MovingInk = { strokes: Stroke[]; ax: number; ay: number; sx: number; sy: number; dx: number; dy: number };
export type LivePen = never;
export type PenCursor = never;
export type Hole = { x: number; y: number; w: number; h: number };

export type RelayPhase = 'start' | 'move' | 'end' | 'cancel';

export function usePen(_: {
  enabled: boolean;
  relay: boolean;
  cursor?: boolean;
  holes?: Hole[];
  view: InkView;
  onBegin: () => void;
  onUp: () => void;
  onStroke: (pts: Pt[], gen: number, snapped: boolean) => void;
  onRelay: (phase: RelayPhase, x: number, y: number) => void;
  recognize: (pts: Pt[]) => QuickShape | null;
  onSnap: (kind: QuickShapeKind) => void;
}) {
  return { pts: null, pending: null, at: null, down: { value: false }, clear: (_g: number) => {}, wrap: (children: ReactNode) => children };
}

export function InkCanvas({
  strokes,
  live,
  view,
  moving = null,
}: {
  strokes: Stroke[];
  live: Stroke | null;
  view: InkView;
  pen: LivePen | null;
  cursor?: PenCursor | null;
  moving?: MovingInk | null;
}) {
  return (
    <Svg pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} width="100%" height="100%">
      <G transform={`translate(${view.tx} ${view.ty}) scale(${view.S})`}>
        {strokes.map((s) => (
          <StrokeShape key={s.id} s={s} />
        ))}
        {moving && (
          <G transform={`translate(${moving.ax + moving.dx} ${moving.ay + moving.dy}) scale(${moving.sx} ${moving.sy}) translate(${-moving.ax} ${-moving.ay})`}>
            {moving.strokes.map((s) => (
              <StrokeShape key={s.id} s={s} />
            ))}
          </G>
        )}
        {live && <StrokeShape s={live} />}
      </G>
    </Svg>
  );
}
