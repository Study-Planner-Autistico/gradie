import { useId, type ReactElement } from 'react';
import { Image } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { CoverCollection } from '../state/subjects';
import { COVER_ART, COVER_SWATCH, COVER_TITLE, type CoverColor, type CoverTheme } from './coverArt';

/**
 * Copertina disegnata nello stile dell'app (dec. 232, stile "storybook" dec. 223): colori piatti, bordo pieno e
 * spessore sotto come i pulsanti, dorso scuro a sinistra ed etichetta bianca nello stesso punto delle copertine di
 * prima (COVER_TITLE), così il nome resta dov'era. Vettoriale: nitida a ogni dimensione.
 */

// Spazio di disegno: metà delle copertine originali (420 x 572), stesso rapporto.
const W = 210;
const H = 286;
/** Spessore del bordo inferiore "3D". */
const LIP = 5;
/** Larghezza del dorso. */
const SPINE = 20;

/** Mescola #RRGGBB con il bianco (amount > 0) o con il nero (amount < 0). */
function mix(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const to = amount > 0 ? 255 : 0;
  const a = Math.abs(amount);
  const ch = (v: number) => Math.round(v + (to - v) * a);
  return `rgb(${ch((n >> 16) & 255)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

/**
 * Etichetta del tema in proporzione alla copertina: centrata dove stava (COVER_TITLE), ma almeno larga metà e alta
 * il 12% della copertina, perché alcune etichette di prima erano troppo piccole per il nome.
 */
export function labelBox(theme: CoverTheme, collection?: CoverCollection) {
  const b = COVER_TITLE[theme];
  // Le copertine classiche hanno l'etichetta già disegnata nell'immagine: il nome va lì.
  if (collection === 'classic') return b;
  const cx = (b.left + b.right) / 2;
  const cy = (b.top + b.bottom) / 2;
  const w = Math.max(b.right - b.left, 0.52);
  const h = Math.max(b.bottom - b.top, 0.12);
  return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
}

function star(x: number, y: number, r: number) {
  const k = r * 0.3;
  return `M${x} ${y - r} L${x + k} ${y - k} L${x + r} ${y} L${x + k} ${y + k} L${x} ${y + r} L${x - k} ${y + k} L${x - r} ${y} L${x - k} ${y - k} Z`;
}

/** La fantasia del tema, in una tinta più chiara (o più scura) dello stesso colore. */
function pattern(theme: CoverTheme, c: string): ReactElement[] {
  const lt = mix(c, 0.35);
  const dk = mix(c, -0.22);
  const out: ReactElement[] = [];
  switch (theme) {
    case 'stripes':
      for (let x = SPINE + 6; x < W; x += 22) out.push(<Rect key={x} x={x} y={0} width={11} height={H} fill={lt} />);
      break;
    case 'watercolor':
      [
        [70, 60, 48],
        [170, 40, 40],
        [150, 150, 58],
        [60, 220, 52],
        [180, 250, 44],
        [100, 130, 30],
      ].forEach(([x, y, r], i) => out.push(<Circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? lt : dk} opacity={0.55} />));
      break;
    case 'leopard':
      for (let y = 18, row = 0; y < H; y += 38, row++)
        for (let x = SPINE + 14 + (row % 2) * 18; x < W; x += 36) out.push(<Ellipse key={`${x}-${y}`} cx={x} cy={y} rx={11} ry={8} fill={lt} stroke={dk} strokeWidth={3} />);
      break;
    case 'plaid':
      for (let x = SPINE + 8; x < W; x += 40) out.push(<Rect key={`v${x}`} x={x} y={0} width={16} height={H} fill={lt} opacity={0.6} />);
      for (let y = 8; y < H; y += 40) {
        out.push(<Rect key={`h${y}`} x={SPINE} y={y} width={W} height={16} fill={lt} opacity={0.6} />);
        out.push(<Rect key={`l${y}`} x={SPINE} y={y + 22} width={W} height={3} fill={dk} />);
      }
      break;
    case 'zebra':
      for (let y = 10; y < H; y += 30)
        out.push(<Path key={y} d={`M${SPINE} ${y} q 25 -12 50 0 t 50 0 t 50 0 t 50 0`} fill="none" stroke={lt} strokeWidth={9} strokeLinecap="round" />);
      break;
    case 'spots':
      [
        [50, 40, 16],
        [120, 20, 10],
        [180, 70, 20],
        [70, 140, 12],
        [175, 170, 14],
        [50, 230, 20],
        [130, 250, 12],
        [190, 270, 9],
        [110, 190, 8],
      ].forEach(([x, y, r], i) => out.push(<Circle key={i} cx={x} cy={y} r={r} fill={lt} />));
      break;
    case 'polka':
      for (let y = 14, row = 0; y < H; y += 26, row++)
        for (let x = SPINE + 12 + (row % 2) * 13; x < W; x += 26) out.push(<Circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill="#FFFFFF" opacity={0.85} />);
      break;
    case 'stars':
      [
        [50, 30],
        [120, 50],
        [185, 25],
        [70, 110],
        [170, 120],
        [45, 180],
        [110, 200],
        [190, 230],
        [70, 262],
        [150, 270],
      ].forEach(([x, y], i) => out.push(<Path key={i} d={star(x, y, i % 3 ? 7 : 11)} fill="#FFF4D6" />));
      break;
  }
  return out;
}

export function CoverArtwork({ theme, color, width, height, label = true }: { theme: CoverTheme; color: CoverColor; width: number; height: number; label?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = COVER_SWATCH[color];
  const edge = mix(c, -0.3);
  const spine = mix(c, -0.55);
  const box = labelBox(theme);
  const lx = box.left * W;
  const lw = (box.right - box.left) * W;
  const ly = box.top * H;
  const lh = (box.bottom - box.top) * H;
  // Sotto i 40 px (miniature in chat) bordi e dettagli si perdono: solo colore, fantasia ed etichetta.
  const tiny = width < 40;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Defs>
        <ClipPath id={`cv${id}`}>
          <Rect x={2} y={2} width={W - 4} height={H - LIP - 3} rx={12} />
        </ClipPath>
      </Defs>
      {/* Spessore sotto, come i pulsanti tridimensionali. */}
      <Rect x={1} y={LIP} width={W - 2} height={H - LIP} rx={14} fill={edge} />
      <G clipPath={`url(#cv${id})`}>
        <Rect width={W} height={H} fill={c} />
        {pattern(theme, c)}
        <Rect x={0} y={0} width={SPINE} height={H} fill={spine} />
        <Rect x={SPINE} y={0} width={3} height={H} fill={edge} />
        {!tiny && [40, 90, 140, 190, 240].map((y) => <Rect key={y} x={6} y={y} width={8} height={4} rx={2} fill={mix(c, -0.35)} />)}
      </G>
      {!tiny && <Rect x={2} y={2} width={W - 4} height={H - LIP - 3} rx={12} fill="none" stroke={edge} strokeWidth={3} />}
      {label && (
        <>
          <Rect x={lx} y={ly + 3} width={lw} height={lh} rx={10} fill={edge} />
          <Rect x={lx} y={ly} width={lw} height={lh} rx={10} fill="#FFFFFF" stroke={edge} strokeWidth={2.5} />
        </>
      )}
    </Svg>
  );
}

/** Copertina di una delle due raccolte (dec. 233): disegnata (predefinita) o immagine classica. */
export function CoverPicture({ theme, color, collection, width, height }: { theme: CoverTheme; color: CoverColor; collection?: CoverCollection; width: number; height: number }) {
  if (collection === 'classic') return <Image source={COVER_ART[theme][color]} style={{ width, height }} resizeMode="stretch" accessibilityIgnoresInvertColors />;
  return <CoverArtwork theme={theme} color={color} width={width} height={height} />;
}
