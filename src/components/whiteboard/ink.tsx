import { Circle, Canvas as SkiaCanvas, DashPathEffect, Group, Path, Skia } from '@shopify/react-native-skia';
import { memo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureStateManager, PointerType, usePanGesture } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import type { Pt, Stroke } from '../../state/whiteboard';
import { dashArray, strokeGeometry } from './geometry';
import { HOLD_MS, HOLD_TOLERANCE, holdTransform, type QuickShape, type QuickShapeKind } from './quickshape';
import { strokeOpacity } from './StrokeSvg';

/** Trasformazione della lavagna: punto del foglio → schermo = (p * S) + (tx, ty). */
/** Tratti in anteprima: scalati attorno a (ax, ay) e poi traslati di (dx, dy). */
export type MovingInk = { strokes: Stroke[]; ax: number; ay: number; sx: number; sy: number; dx: number; dy: number };
export type InkView = { tx: number; ty: number; S: number };
export type LivePen = { pts: SharedValue<number[]>; pending: SharedValue<{ g: number; pts: number[] }[]> } & Pick<Stroke, 'tool' | 'color' | 'width' | 'style'>;
/** Cerchio della gomma che segue la Pencil: centro sullo schermo (x < 0 = nascosto) e raggio. */
export type PenCursor = { at: SharedValue<{ x: number; y: number }>; r: number; color: string; fill: string };

const STYLUS = PointerType.STYLUS;

/**
 * Apple Pencil (dec. 166): il tratto si disegna sul thread dell'interfaccia, senza passare da React,
 * con la pressione. Il dito non passa di qui e resta al gestore di tocchi della lavagna.
 * Si segue un solo tocco, quello della penna: il palmo appoggiato prima o durante il tratto non lo sposta né lo interrompe (dec. 234).
 * `pts`: punti del tratto in corso, piatti (x, y, pressione) in unità del foglio.
 */
export type RelayPhase = 'start' | 'move' | 'end' | 'cancel';
/** Rettangolo sullo schermo, relativo alla lavagna. */
export type Hole = { x: number; y: number; w: number; h: number };
/** Tratti finiti che la lavagna non mostra ancora: restano disegnati qui finché React non li ha sulla lavagna. */
type Pending = { g: number; pts: number[] }[];

const PAD = Platform.OS === 'ios' && Platform.isPad;

/** Punti piatti (x, y, pressione) → punti del tratto. */
function unflat(flat: number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < flat.length; i += 3) out.push({ x: flat[i], y: flat[i + 1], p: flat[i + 2] });
  return out;
}
const NONE = -1;

export function usePen({
  enabled,
  relay,
  cursor = false,
  view,
  onBegin,
  onUp,
  onStroke,
  onRelay,
  recognize,
  onSnap,
  holes = [],
}: {
  enabled: boolean;
  /** Zone in cui la Pencil non scrive ma tocca (note audio e loro x, x della selezione, testo in scrittura). */
  holes?: Hole[];
  /** I punti della Pencil vanno al gestore della lavagna invece che all'inchiostro dal vivo (gomma, righello, testo, forme, selezione). */
  relay: boolean;
  /** Cerchio della gomma che segue la penna sul thread dell'interfaccia, senza aspettare React. */
  cursor?: boolean;
  view: InkView;
  /** La Pencil ha toccato il foglio: arriva subito, prima di qualsiasi movimento. */
  onBegin: () => void;
  /** Tutte le dita e la penna si sono alzate: fino ad allora i tocchi sulla lavagna sono del palmo e non contano. */
  onUp: () => void;
  /** Tratto finito; `gen` va ripassato a `clear` quando il tratto è sulla lavagna. `snapped`: è una forma veloce, già pulita. */
  onStroke: (pts: Pt[], gen: number, snapped: boolean) => void;
  /** Forme veloci (dec. 247): riconosce il tratto tenuto fermo; null = resta com'è. */
  recognize: (pts: Pt[]) => QuickShape | null;
  /** Il tratto in corso è diventato una forma. */
  onSnap: (kind: QuickShapeKind) => void;
  /** Coordinate sullo schermo, relative alla lavagna. */
  onRelay: (phase: RelayPhase, x: number, y: number) => void;
}) {
  const pts = useSharedValue<number[]>([]);
  const pending = useSharedValue<Pending>([]);
  const relayOn = useSharedValue(relay);
  const cursorOn = useSharedValue(cursor);
  // La Pencil è appoggiata: scritto all'istante sul thread dell'interfaccia, il gestore della lavagna lo legge
  // prima di prendere lo stesso tocco per uno scorrimento (il foglio si spostava un po' all'inizio).
  const down = useSharedValue(false);
  // Tocco della penna (id) e tocchi sicuramente di dita (appoggiati da soli): gli altri tocchi non spostano il tratto.
  const penId = useSharedValue(NONE);
  const fingers = useSharedValue<number[]>([]);
  // Tratto in corso: numero progressivo, così pulire il tratto dal vivo non tocca quello successivo già iniziato.
  const gen = useSharedValue(0);
  const pressure = useSharedValue(0.5);
  // Cerchio della gomma in coordinate dello schermo; x < 0 = nascosto.
  const at = useSharedValue({ x: -1, y: -1 });
  // Forma veloce: dove la penna si è fermata (schermo) e se il tratto in corso è già diventato una forma.
  const still = useSharedValue({ x: 0, y: 0 });
  const snapped = useSharedValue(false);
  // Forma allo scatto (punti piatti), suo punto fermo e posizione della penna: tenendo premuto la si ruota e ingrandisce (dec. 248).
  const hold = useSharedValue<{ base: number[]; pivot: Pt; from: Pt } | null>(null);
  useEffect(() => {
    relayOn.value = relay;
    cursorOn.value = cursor;
  }, [relayOn, relay, cursorOn, cursor]);
  const holesV = useSharedValue<Hole[]>(holes);
  const holesKey = holes.map((h) => `${Math.round(h.x)},${Math.round(h.y)},${Math.round(h.w)},${Math.round(h.h)}`).join(';');
  useEffect(() => {
    holesV.value = holes;
  }, [holesV, holesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = useSharedValue(view);
  useEffect(() => {
    v.value = view;
  }, [v, view.tx, view.ty, view.S]); // eslint-disable-line react-hooks/exhaustive-deps

  // Il gesto tiene le funzioni con cui è stato creato: passano da un ref per usare sempre quelle aggiornate (pennello, strumento).
  const cb = useRef({ onBegin, onUp, onStroke, onRelay, recognize, onSnap });
  cb.current = { onBegin, onUp, onStroke, onRelay, recognize, onSnap };
  const begin = useCallback(() => cb.current.onBegin(), []);
  const up = useCallback(() => cb.current.onUp(), []);
  const pass = useCallback((phase: RelayPhase, x: number, y: number) => cb.current.onRelay(phase, x, y), []);
  const finish = useCallback((flat: number[], g: number, snap: boolean) => {
    cb.current.onStroke(unflat(flat), g, snap);
  }, []);

  // Forma veloce: il conto alla rovescia gira sul thread di React e riparte ogni volta che la penna si sposta.
  // Funzioni semplici: usano solo valori stabili (valori condivisi, ref), quindi vanno bene anche se il gesto tiene quelle del primo render.
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disarm = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );
  const snappedOk = (kind: QuickShapeKind) => cb.current.onSnap(kind);
  /** Riconosce il tratto `g`; la forma lo sostituisce solo se la penna è ancora giù sullo stesso tratto. */
  const recognizeFlat = (flat: number[], g: number) => {
    const shape = cb.current.recognize(unflat(flat));
    if (!shape) return;
    const next: number[] = [];
    for (const p of shape.points) next.push(p.x, p.y, p.p ?? 0.5);
    const kind = shape.kind;
    const pivot = shape.pivot;
    scheduleOnUI(() => {
      'worklet';
      if (gen.value !== g || penId.value === NONE || snapped.value) return;
      const a = pts.value;
      const n = a.length;
      hold.value = { base: next, pivot, from: { x: a[n - 3], y: a[n - 2] } };
      snapped.value = true;
      pts.value = next;
      scheduleOnRN(snappedOk, kind);
    });
  };
  const arm = (g: number) => {
    disarm();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      // I punti si leggono sul thread dell'interfaccia, dove si scrivono.
      scheduleOnUI(() => {
        'worklet';
        if (gen.value !== g || penId.value === NONE || snapped.value) return;
        scheduleOnRN(recognizeFlat, pts.value.slice(), g);
      });
    }, HOLD_MS);
  };

  /** Aggiunge un punto della penna (coordinate dello schermo). */
  const addPoint = (x: number, y: number) => {
    'worklet';
    if (relayOn.value) {
      if (cursorOn.value) at.value = { x, y };
      scheduleOnRN(pass, 'move', x, y);
      return;
    }
    const { tx, ty, S } = v.value;
    const cx = (x - tx) / S;
    const cy = (y - ty) / S;
    // Già forma veloce: muovendo la penna la forma ruota e si ingrandisce attorno al suo punto fermo.
    if (snapped.value) {
      const h = hold.value;
      if (!h) return;
      const { a: ka, b: kb } = holdTransform(h.pivot, h.from, { x: cx, y: cy });
      const out: number[] = [];
      for (let i = 0; i < h.base.length; i += 3) {
        const dx = h.base[i] - h.pivot.x;
        const dy = h.base[i + 1] - h.pivot.y;
        out.push(h.pivot.x + ka * dx - kb * dy, h.pivot.y + kb * dx + ka * dy, h.base[i + 2]);
      }
      pts.value = out;
      return;
    }
    if (Math.hypot(x - still.value.x, y - still.value.y) > HOLD_TOLERANCE) {
      still.value = { x, y };
      scheduleOnRN(arm, gen.value);
    }
    const p = pressure.value;
    pts.modify((a) => {
      'worklet';
      const n = a.length;
      if (n >= 3 && Math.hypot(cx - a[n - 3], cy - a[n - 2]) < 0.5) return a;
      a.push(cx, cy, p);
      return a;
    });
  };

  /** Fine del tratto della penna (alzata o interrotta); si chiama più volte senza effetti. */
  const endPen = (canceled: boolean) => {
    'worklet';
    if (penId.value === NONE) return;
    penId.value = NONE;
    down.value = false;
    scheduleOnRN(disarm);
    at.value = { x: -1, y: -1 };
    const a = pts.value;
    pts.value = [];
    if (relayOn.value) {
      scheduleOnRN(pass, canceled ? 'cancel' : 'end', 0, 0);
      return;
    }
    if (canceled || a.length === 0) return;
    // Il tratto finito resta visibile qui finché la lavagna non lo mostra: niente buchi tra un tratto e l'altro.
    pending.value = [...pending.value, { g: gen.value, pts: a }];
    scheduleOnRN(finish, a.slice(), gen.value, snapped.value);
  };

  const pan = usePanGesture({
    enabled,
    manualActivation: true,
    shouldCancelWhenOutside: false,
    // Solo la Pencil attiva il gesto. Sul telefono il dito lo fa fallire subito e passa ai tocchi normali;
    // su iPad il gesto aspetta, perché il palmo può appoggiarsi prima della penna (dec. 234).
    onTouchesDown: (e) => {
      'worklet';
      // Penna già sul foglio: ogni altro tocco è il palmo (o un dito) e non conta.
      if (penId.value !== NONE) return;
      if (e.pointerType !== STYLUS) {
        // Da solo sul foglio è di certo un dito; con altri tocchi il tipo letto non è sicuro.
        if (e.numberOfTouches === 1) fingers.value = [...fingers.value, ...e.changedTouches.map((t) => t.id)];
        if (!PAD) GestureStateManager.fail(e.handlerTag);
        return;
      }
      // La penna è tra i tocchi: è quello appena appoggiato che non è un dito.
      const known = fingers.value;
      const free = e.allTouches.filter((t) => !known.includes(t.id));
      const fresh = free.filter((t) => e.changedTouches.some((c) => c.id === t.id));
      const t0 = fresh.length ? fresh[fresh.length - 1] : free.length ? free[0] : e.changedTouches[0];
      if (!t0) return;
      down.value = true;
      // Sopra note audio, x e testo in scrittura la penna tocca: il gesto resta fermo e il tocco va a loro.
      if (holesV.value.some((h) => t0.x >= h.x && t0.x <= h.x + h.w && t0.y >= h.y && t0.y <= h.y + h.h)) return;
      penId.value = t0.id;
      gen.value += 1;
      scheduleOnRN(begin);
      if (relayOn.value) {
        if (cursorOn.value) at.value = { x: t0.x, y: t0.y };
        scheduleOnRN(pass, 'start', t0.x, t0.y);
      } else {
        const { tx, ty, S } = v.value;
        pts.value = [(t0.x - tx) / S, (t0.y - ty) / S, pressure.value];
        snapped.value = false;
        hold.value = null;
        still.value = { x: t0.x, y: t0.y };
        scheduleOnRN(arm, gen.value);
      }
      GestureStateManager.activate(e.handlerTag);
    },
    // Si segue solo il tocco della penna: il palmo non sposta il tratto.
    onTouchesMove: (e) => {
      'worklet';
      if (penId.value === NONE) return;
      // All'appoggio il gesto può non essere ancora pronto per attivarsi: si riprova al movimento.
      GestureStateManager.activate(e.handlerTag);
      const t = e.allTouches.find((x) => x.id === penId.value);
      if (t) addPoint(t.x, t.y);
    },
    // La penna alzata chiude il tratto subito, anche se il palmo resta appoggiato.
    onTouchesUp: (e) => {
      'worklet';
      if (penId.value === NONE) return;
      const t = e.changedTouches.find((x) => x.id === penId.value);
      if (!t) return;
      addPoint(t.x, t.y);
      endPen(false);
    },
    onTouchesCancel: (e) => {
      'worklet';
      if (e.changedTouches.some((x) => x.id === penId.value)) endPen(true);
    },
    onUpdate: (e) => {
      'worklet';
      if (e.stylusData) pressure.value = e.stylusData.pressure;
    },
    onDeactivate: (e) => {
      'worklet';
      endPen(e.canceled);
    },
    // Sempre, anche se il gesto è stato interrotto: la lavagna non deve restare bloccata.
    onFinalize: (e) => {
      'worklet';
      endPen(e.canceled);
      down.value = false;
      fingers.value = [];
      pressure.value = 0.5;
      scheduleOnRN(up);
    },
  });

  return {
    pts,
    pending,
    at,
    down,
    /** Toglie il tratto `g` (e quelli prima) dall'inchiostro dal vivo: si chiama quando è sulla lavagna, così non sparisce per un fotogramma. */
    clear: (g: number) => {
      scheduleOnUI(() => {
        'worklet';
        if (pending.value.some((x) => x.g <= g)) pending.value = pending.value.filter((x) => x.g > g);
      });
    },
    wrap: (children: ReactNode) => <GestureDetector gesture={pan}>{children}</GestureDetector>,
  };
}

/** Inchiostro della lavagna con Skia (dec. 166): tratti salvati, tratto col dito e tratto della Pencil dal vivo. */
export function InkCanvas({
  strokes,
  live,
  view,
  pen,
  cursor = null,
  moving = null,
}: {
  strokes: Stroke[];
  live: Stroke | null;
  view: InkView;
  pen: LivePen | null;
  cursor?: PenCursor | null;
  /** Tratti selezionati mentre si spostano o si ridimensionano: solo trasformati, senza ricalcolarne la forma (dec. 182, 235). */
  moving?: MovingInk | null;
}) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <SkiaCanvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ translateX: view.tx }, { translateY: view.ty }, { scale: view.S }]}>
          {strokes.map((s) => (
            <InkStroke key={s.id} s={s} />
          ))}
          {moving && (
            <Group
              transform={[
                { translateX: moving.ax + moving.dx },
                { translateY: moving.ay + moving.dy },
                { scaleX: moving.sx },
                { scaleY: moving.sy },
                { translateX: -moving.ax },
                { translateY: -moving.ay },
              ]}
            >
              {moving.strokes.map((s) => (
                <InkStroke key={s.id} s={s} />
              ))}
            </Group>
          )}
          {live && <InkStroke s={live} />}
          {pen && <PenLive {...pen} />}
        </Group>
        {cursor && <EraserCursor {...cursor} />}
      </SkiaCanvas>
    </View>
  );
}

type Look = Pick<Stroke, 'tool' | 'color' | 'width' | 'style'>;

function Ink({ look, path, filled }: { look: Look; path: string | SharedValue<ReturnType<typeof Skia.Path.Make>>; filled: boolean }) {
  if (filled) return <Path path={path} color={look.color} opacity={strokeOpacity(look)} />;
  const dash = dashArray(look.style, look.width);
  return (
    <Path
      path={path}
      style="stroke"
      strokeWidth={look.width}
      strokeCap={look.tool === 'highlighter' && look.style === 'solid' ? 'butt' : 'round'}
      strokeJoin="round"
      color={look.color}
      opacity={strokeOpacity(look)}
    >
      {dash ? <DashPathEffect intervals={dash.split(' ').map(Number)} /> : null}
    </Path>
  );
}

const InkStroke = memo(function InkStroke({ s }: { s: Stroke }) {
  const { d, filled } = strokeGeometry(s.points, s.tool, s.style, s.width);
  return <Ink look={s} path={d} filled={filled} />;
});

function PenLive({ pts, pending, ...look }: LivePen) {
  const { tool, style, width } = look;
  const path = useDerivedValue(() => {
    let d = '';
    const add = (a: number[]) => {
      if (!a.length) return;
      const p: Pt[] = [];
      for (let i = 0; i < a.length; i += 3) p.push({ x: a[i], y: a[i + 1], p: a[i + 2] });
      d += `${strokeGeometry(p, tool, style, width).d} `;
    };
    for (const x of pending.value) add(x.pts);
    add(pts.value);
    return (d ? Skia.Path.MakeFromSVGString(d) : null) ?? Skia.Path.Make();
  });
  // Con la pressione il tratto è sempre un contorno pieno, tranne linee tratteggiate ed evidenziatore.
  const { filled } = strokeGeometry([{ x: 0, y: 0, p: 0.5 }], tool, style, width);
  return <Ink look={look} path={path} filled={filled} />;
}

/** Cerchio della gomma sotto la Pencil, mosso sul thread dell'interfaccia: segue la penna senza ritardo. */
function EraserCursor({ at, r, color, fill }: PenCursor) {
  const cx = useDerivedValue(() => at.value.x);
  const cy = useDerivedValue(() => at.value.y);
  const radius = useDerivedValue(() => (at.value.x < 0 ? 0 : r));
  return (
    <Group>
      <Circle cx={cx} cy={cy} r={radius} color={fill} />
      <Circle cx={cx} cy={cy} r={radius} color={color} style="stroke" strokeWidth={1} />
    </Group>
  );
}
