import { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Image, Platform, Pressable, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Path, Rect as SvgRect, Text as SvgText } from 'react-native-svg';
import { locale, t } from '../../i18n';
import {
  newId,
  type BoardItem,
  type LineStyle,
  type Pt,
  type Paper,
  type ShapeItem,
  type ShapeKind,
  type Stabilization,
  type Stroke,
  type StrokeTool,
} from '../../state/whiteboard';
import { ink, paperLines, radius, useTheme } from '../../theme';
import { pageCount, pageSize, PaperPattern } from './Paper';
import {
  bounds,
  CM,
  contains,
  eraseStrokeAt,
  hitsStroke,
  inLasso,
  intersects,
  moveItem,
  onRuler,
  pathD,
  projectOnEdge,
  rectFrom,
  scaleItem,
  snapToRuler,
  stabilize,
  textMetrics,
  union,
  type Rect,
  type Ruler,
} from './geometry';
import { InkCanvas, usePen } from './ink';
import { HOLD_MS, HOLD_TOLERANCE, holdTransform, recognizeShape, transformPoints, type QuickShapeKind } from './quickshape';
import * as haptics from '../haptics';
import { ShapeSvg } from './shapes';
import { StrokeShape } from './StrokeSvg';
import { Icon } from '../icons';

export type Tool = StrokeTool | 'eraser' | 'text' | 'select' | 'hand' | 'shapes';
export type Brush = { color: string; width: number; style: LineStyle; stabilization: Stabilization };
export type SelectMode = 'rect' | 'lasso';
/** Gomma (dec. 169): toglie solo la parte toccata, o tutto il tratto toccato. */
export type EraserMode = 'partial' | 'whole';
export type ShapeStyle = { shape: ShapeKind; fill: string | null; stroke: string; strokeWidth: number };

const ERASER_RADIUS = 10;
/** Tocco a più dita (dec. 116): le dita devono appoggiarsi entro TAP_DELAY e il tocco finire entro TAP_MAX. */
const TAP_DELAY = 500;
const TAP_MAX = 1000;
/** Oltre questo spostamento (o allargamento) delle dita il tocco diventa scorrimento o zoom. */
const MULTI_SLOP = 24;
const isOpenShape = (s: ShapeKind) => s === 'line' || s === 'arrow';
/** Su iPad si scrive e si cancella solo con la Pencil; il dito scorre (dec. 168). */
const isPad = Platform.OS === 'ios' && Platform.isPad;
/** Ingrandimento con due dita (dec. 167): da metà a quattro volte la misura di partenza. */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
/** Frenata dello scorrimento dopo aver alzato le dita, per millisecondo (come quella normale di iOS). */
const GLIDE_DECAY = 0.998;
/** Testo in scrittura (dec. 234): campo ampio, così con la Pencil si scrive a mano dentro il campo (Scribble). */
const EDIT_MIN_W = 280;
const EDIT_MIN_H = textMetrics.lineHeight * 3;
/** Raggio (punti dello schermo) entro cui un tocco prende la x rossa della selezione. */
const X_HIT = 22;
/** Maniglie della selezione (dec. 235): raggio del tocco e del disegno, in punti dello schermo. */
const HANDLE_HIT = 18;
const HANDLE_R = 6;
/** Misura minima (unità del foglio) a cui si può rimpicciolire la selezione. */
const MIN_SIDE = 8;
/** Maniglie: angoli (proporzionali) e metà dei lati (una sola direzione), come posizione nel riquadro da 0 a 1. */
const HANDLES = [
  [0, 0],
  [0.5, 0],
  [1, 0],
  [1, 0.5],
  [1, 1],
  [0.5, 1],
  [0, 1],
  [0, 0.5],
] as const;

type Drag =
  // `still`: dove la penna si è fermata (schermo); `snapped`: forma veloce che sostituisce il tratto (dec. 247);
  // `shape`: la forma com'era allo scatto, il suo punto fermo e dove stava la penna, per ruotarla e ingrandirla tenendo premuto (dec. 248).
  | { mode: 'draw'; points: Pt[]; still: Pt; snapped?: Pt[]; shape?: { base: Pt[]; pivot: Pt; from: Pt } }
  | { mode: 'drawRuler'; anchor: Pt; start: Pt }
  | { mode: 'erase'; last: Pt }
  | { mode: 'pan'; startPage: Pt; t0: Pt }
  | { mode: 'rect'; start: Pt }
  | { mode: 'lasso'; points: Pt[] }
  | { mode: 'move'; last: Pt; total: Pt }
  | { mode: 'resize'; anchor: Pt; handle: Pt; uniform: boolean; hx: boolean; hy: boolean; orig: BoardItem[]; sx: number; sy: number }
  | { mode: 'shape'; start: Pt }
  | { mode: 'rulerMove'; last: Pt }
  | { mode: 'rulerRotate'; grab: number; startAngle: number }
  | { mode: 'tap'; start: Pt; moved: boolean; wasEditing: boolean }
  | { mode: 'multi'; c0: Pt; d0: number; z0: number; t0: Pt; active: boolean };

/** Due dita: punto medio e distanza. */
const pinch = (touches: GestureResponderEvent['nativeEvent']['touches']) => {
  const [a, b] = touches;
  return { c: { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 }, d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) };
};

export function Canvas({
  items,
  update,
  tool,
  brush,
  textColor,
  selectMode,
  eraserMode = 'partial',
  shapeStyle,
  ruler,
  setRuler,
  offset,
  setOffset,
  selected,
  setSelected,
  editingId,
  setEditingId,
  onOpenAudio,
  activeAudio = null,
  onDeleteAudio,
  onSize,
  paper,
  onUndo,
  onRedo,
  onRevert,
  scale = 1,
  onTouchBoard,
}: {
  /** Un tocco (dito o Pencil) è iniziato sulla lavagna. */
  onTouchBoard?: () => void;
  /** Carta: unità del foglio per punto dello schermo (il foglio occupa tutta la larghezza, dec. 117). */
  scale?: number;
  paper?: Paper;
  items: BoardItem[];
  update: (fn: (prev: BoardItem[]) => BoardItem[], group?: string) => void;
  /** Due dita: annulla. Tre dita: ripeti. */
  onUndo: () => void;
  onRedo: () => void;
  /** Toglie le modifiche già fatte dal gesto quando diventa un tocco a più dita. */
  onRevert: (group: string) => void;
  tool: Tool;
  brush: Brush;
  textColor: string;
  selectMode: SelectMode;
  eraserMode?: EraserMode;
  shapeStyle: ShapeStyle;
  ruler: Ruler | null;
  setRuler: (r: Ruler) => void;
  offset: Pt;
  setOffset: (p: Pt) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  onOpenAudio: (id: string) => void;
  /** Nota audio aperta o appena registrata: accanto ha la x per eliminarla (dec. 178). */
  activeAudio?: string | null;
  onDeleteAudio?: (id: string) => void;
  onSize: (s: { w: number; h: number }) => void;
}) {
  const { isDark, colors } = useTheme();
  // Testo in scrittura: la tastiera si apre anche se l'autoFocus arriva mentre il tocco (o la Pencil) non è finito (dec. 178).
  const editRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!editingId) return;
    const timer = setTimeout(() => editRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [editingId]);
  // Nota audio presa col dito o con la Pencil: si sposta trascinando, un tocco la apre.
  const audioDrag = useRef<{ id: string; x: number; y: number; moved: boolean; group: string } | null>(null);
  const origin = useRef<Pt>({ x: 0, y: 0 });
  const drag = useRef<Drag | null>(null);
  // Ogni gesto è un solo passo di annulla.
  const gesture = useRef('');
  const multi = useRef({ t0: 0, max: 0, start: { x: 0, y: 0 }, invalid: false });
  const [live, setLive] = useState<Pt[] | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [lasso, setLasso] = useState<Pt[] | null>(null);
  const [liveShape, setLiveShape] = useState<ShapeItem | null>(null);
  // Spostamento della selezione in corso (unità del foglio): si vede subito, si salva alzando il dito (dec. 182).
  const [moveDelta, setMoveDelta] = useState<Pt | null>(null);
  // Selezione che si ridimensiona: solo anteprima, si salva al rilascio.
  const [resizing, setResizing] = useState<{ a: Pt; sx: number; sy: number } | null>(null);
  const [eraser, setEraser] = useState<Pt | null>(null);
  const [measure, setMeasure] = useState<{ at: Pt; cm: number } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Ingrandimento che resta (dec. 167; prima solo un effetto che tornava indietro, dec. 117).
  const [zoom, setZoom] = useState(1);
  // Carta ingrandita più larga dello schermo: spostamento orizzontale del foglio.
  const [panX, setPanX] = useState(0);
  const frame = useRef<number | null>(null);
  const stopGlide = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };
  useEffect(() => stopGlide, []);

  const page = paper ? pageSize(paper) : null;
  const S = scale * zoom;
  // Carta: centrata se sta nello schermo, altrimenti si sposta di lato senza uscire dai bordi.
  // In verticale `offset.y` è nella misura di partenza: così il punto del foglio in cima resta lo stesso cambiando ingrandimento.
  const clampX = (x: number, s: number) => (page ? (page.w * s <= box.w ? (box.w - page.w * s) / 2 : Math.min(0, Math.max(box.w - page.w * s, x))) : x);
  const tx = page ? clampX(panX, S) : offset.x;
  const ty = page ? offset.y * zoom : offset.y;
  const eraserR = ERASER_RADIUS / S;
  const viewRef = useRef({ tx, ty, zoom });
  viewRef.current = { tx, ty, zoom };

  /** Porta la lavagna a uno spostamento (tx, ty) sullo schermo con ingrandimento z. */
  const setView = (x: number, y: number, z: number) => {
    if (page) {
      setPanX(clampX(x, scale * z));
      setOffset({ x: 0, y: y / z });
    } else setOffset({ x, y });
    if (z !== zoom) setZoom(z);
  };

  // Scorrimento con inerzia: si registrano le ultime posizioni per sapere a che velocità si stava andando.
  const track = useRef<{ t: number; x: number; y: number }[]>([]);
  const record = (x: number, y: number) => {
    const now = Date.now();
    track.current.push({ t: now, x, y });
    while (track.current.length > 2 && now - track.current[0].t > 100) track.current.shift();
  };
  const glide = () => {
    const pts = track.current;
    track.current = [];
    if (pts.length < 2) return;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const dt = b.t - a.t;
    // Dita ferme prima di alzarle: niente inerzia.
    if (dt <= 0 || Date.now() - b.t > 60) return;
    let vx = (b.x - a.x) / dt;
    let vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < 0.15) return;
    let { tx: x, ty: y } = viewRef.current;
    const z = viewRef.current.zoom;
    let last = Date.now();
    const step = () => {
      const now = Date.now();
      const ms = Math.min(32, now - last);
      last = now;
      const k = Math.pow(GLIDE_DECAY, ms);
      vx *= k;
      vy *= k;
      x += vx * ms;
      y += vy * ms;
      setView(x, y, z);
      frame.current = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  };

  // Numero del foglio al centro dello schermo: compare mentre si scorre e sparisce 1 secondo dopo (dec. 118).
  const insets = useSafeAreaInsets();
  const pageNumber = page && box.h > 0 ? Math.max(0, Math.floor((box.h / 2 - ty) / S / page.h)) + 1 : 0;
  const hasPage = page !== null;
  const badge = useRef(new Animated.Value(0)).current;
  const lastY = useRef(offset.y);
  useEffect(() => {
    if (!hasPage || offset.y === lastY.current) return;
    lastY.current = offset.y;
    badge.stopAnimation();
    badge.setValue(1);
    const timer = setTimeout(() => Animated.timing(badge, { toValue: 0, duration: 200, useNativeDriver: true }).start(), 1000);
    return () => clearTimeout(timer);
  }, [offset.y, hasPage, badge]);

  const selectedBox = union(items.filter((i) => selected.includes(i.id)).map(bounds));
  // Selezione che si sposta: si mostra al posto nuovo mentre il dito si muove.
  const moving = moveDelta && (moveDelta.x || moveDelta.y) ? moveDelta : null;
  const shownBox =
    selectedBox && moving
      ? { ...selectedBox, x: selectedBox.x + moving.x, y: selectedBox.y + moving.y }
      : selectedBox && resizing
        ? {
            x: resizing.a.x + (selectedBox.x - resizing.a.x) * resizing.sx,
            y: resizing.a.y + (selectedBox.y - resizing.a.y) * resizing.sy,
            w: selectedBox.w * resizing.sx,
            h: selectedBox.h * resizing.sy,
          }
        : selectedBox;
  const strokeTool = tool === 'pen' || tool === 'pencil' || tool === 'highlighter';

  // Apple Pencil (dec. 166): scrive solo la penna; dopo averla usata il dito scorre il foglio invece di scrivere.
  const pencilSeen = useRef(false);
  // Penna sul foglio, o palmo ancora appoggiato dopo il tratto: i tocchi che arrivano al gestore della lavagna non contano (dec. 234).
  const penActive = useRef(false);
  const penCommitted = useRef<number | null>(null);
  // Note audio (44 punti) e la loro x: lì la Pencil tocca invece di scrivere.
  const audioHoles = items.flatMap((i) =>
    i.kind === 'audio'
      ? [{ x: i.x * S + tx - 4, y: i.y * S + ty - 4, w: 52, h: 52 }, ...(i.id === activeAudio ? [{ x: i.x * S + tx + 30, y: i.y * S + ty - 18, w: 32, h: 32 }] : [])]
      : [],
  );
  // x rossa della selezione, sullo schermo.
  // Spostata in fuori dall'angolo, che ora ha la maniglia per ridimensionare (dec. 235).
  const xButton = tool === 'select' && shownBox && !rect && !lasso ? { x: (shownBox.x + shownBox.w + 6) * S + tx + 22, y: (shownBox.y - 6) * S + ty - 22 } : null;
  // Riquadro della selezione con il suo margine: lì stanno le maniglie.
  const selFrame = shownBox ? { x: shownBox.x - 6, y: shownBox.y - 6, w: shownBox.w + 12, h: shownBox.h + 12 } : null;
  // Testo, nota o forma in scrittura: la Pencil ci scrive dentro a mano (Scribble) invece di chiuderlo.
  const editingItem = editingId ? items.find((i) => i.id === editingId) : undefined;
  const editBox = editingItem ? editRect(editingItem) : null;
  const holes = [
    ...audioHoles,
    ...(xButton ? [{ x: xButton.x - X_HIT, y: xButton.y - X_HIT, w: X_HIT * 2, h: X_HIT * 2 }] : []),
    ...(editBox ? [{ x: editBox.x * S + tx, y: editBox.y * S + ty, w: editBox.w * S, h: editBox.h * S }] : []),
  ];
  const pen = usePen({
    // Con ogni strumento la Pencil passa di qui: è l'unico modo di sapere quale tocco è la penna e quale il palmo (dec. 234).
    enabled: true,
    holes,
    // Fuori dagli strumenti di scrittura (e col righello) i punti della Pencil vanno al gestore della lavagna, senza pressione.
    relay: !strokeTool || ruler !== null,
    cursor: tool === 'eraser',
    onRelay: (phase, x, y) => {
      if (phase === 'start') startGesture({ x, y });
      else if (phase === 'move') moveAt({ x, y });
      else onRelease(phase === 'end');
    },
    view: { tx, ty, S },
    onBegin: () => {
      pencilSeen.current = true;
      penActive.current = true;
      // Il gestore normale può aver già preso lo stesso tocco o il palmo (tratto o scorrimento): si annulla.
      // Senza nuovi render se non serve: arriva mentre il gesto della Pencil sta partendo.
      const d = drag.current;
      if (!d) return;
      if (d.mode === 'pan') setView(d.t0.x, d.t0.y, zoom);
      cancelDrag();
    },
    onUp: () => {
      penActive.current = false;
    },
    onStroke: (points, g, snapped) => {
      penCommitted.current = g;
      // La forma veloce è già pulita: la stabilizzazione ne arrotonderebbe gli spigoli.
      addStroke(snapped ? points : stabilize(points, brush.stabilization));
    },
    recognize: recognizeShape,
    onSnap: (kind) => showSnap(kind),
  });
  useEffect(() => {
    const g = penCommitted.current;
    if (g === null) return;
    penCommitted.current = null;
    pen.clear(g);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const screen = (e: GestureResponderEvent): Pt => ({ x: e.nativeEvent.pageX - origin.current.x, y: e.nativeEvent.pageY - origin.current.y });
  const toCanvas = (s: Pt): Pt => ({ x: (s.x - tx) / S, y: (s.y - ty) / S });

  /** Gomma lungo il percorso `path`: si cancella lungo tutto il tratto percorso, non solo nei punti ricevuti, così movimenti veloci non lasciano pezzi. */
  const eraseAlong = (path: Pt[]) => {
    const pts: Pt[] = [path[0]];
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1];
      const b = path[k];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (eraserR * 0.5)));
      for (let j = 1; j <= n; j++) pts.push({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n });
    }
    // Prima il riquadro: i tratti lontani dalla gomma non si controllano punto per punto.
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    const area = {
      x: Math.min(...xs) - eraserR,
      y: Math.min(...ys) - eraserR,
      w: Math.max(...xs) - Math.min(...xs) + eraserR * 2,
      h: Math.max(...ys) - Math.min(...ys) + eraserR * 2,
    };
    const hit = (i: BoardItem) => i.kind === 'stroke' && intersects(bounds(i), area) && pts.some((q) => hitsStroke(i, q, eraserR));
    if (!itemsRef.current.some(hit)) return;
    if (eraserMode === 'whole') update((prev) => prev.filter((i) => !hit(i)), gesture.current);
    else update((prev) => prev.flatMap<BoardItem>((i) => (i.kind === 'stroke' && hit(i) ? eraseStrokeAt(i, pts, eraserR, () => newId('s')) : [i])), gesture.current);
  };

  // Punti della gomma raccolti e cancellati una volta per fotogramma: la Pencil ne manda fino a 240 al secondo (dec. 234).
  const erasePending = useRef<Pt[]>([]);
  const eraseFrame = useRef<number | null>(null);
  const flushErase = () => {
    if (eraseFrame.current !== null) cancelAnimationFrame(eraseFrame.current);
    eraseFrame.current = null;
    const d = drag.current;
    const pts = erasePending.current;
    erasePending.current = [];
    if (d?.mode !== 'erase' || !pts.length) return;
    // Con la Pencil il cerchio lo disegna già l'inchiostro dal vivo.
    if (!penActive.current) setEraser(pts[pts.length - 1]);
    eraseAlong([d.last, ...pts]);
    d.last = pts[pts.length - 1];
  };

  /** Interrompe il gesto in corso senza aggiungere nulla. */
  const cancelDrag = () => {
    disarmHold();
    erasePending.current = [];
    if (eraseFrame.current !== null) cancelAnimationFrame(eraseFrame.current);
    eraseFrame.current = null;
    const d = drag.current;
    drag.current = null;
    setLive(null);
    setRect(null);
    setLasso(null);
    setLiveShape(null);
    setEraser(null);
    setMeasure(null);
    setMoveDelta(null);
    setResizing(null);
    if (d && d.mode === 'erase') onRevert(gesture.current);
  };

  /** Conta le dita: se se ne appoggiano altre entro TAP_DELAY, il gesto diventa un tocco a più dita. */
  const trackTouches = (e: GestureResponderEvent) => {
    const m = multi.current;
    const touches = e.nativeEvent.touches;
    const n = touches.length;
    if (n > m.max) {
      if (Date.now() - m.t0 > TAP_DELAY) m.invalid = true;
      else {
        m.max = n;
        if (n >= 2) startMulti(e);
      }
    }
  };

  /** Tocco a più dita: annulla (o ripete) appena si alza il primo dito, senza aspettare gli altri. */
  const onTouchEnd = (e: GestureResponderEvent) => {
    const m = multi.current;
    if (e.nativeEvent.touches.length === 0 || m.max < 2 || m.invalid || penActive.current) return;
    m.invalid = true;
    if (Date.now() - m.t0 <= TAP_MAX) (m.max >= 3 ? onRedo : onUndo)();
  };

  /** Più dita: un tocco fermo annulla o ripete; trascinando si scorre, avvicinandole si rimpicciolisce (solo effetto). */
  const startMulti = (e: GestureResponderEvent) => {
    if (drag.current?.mode !== 'multi') cancelDrag();
    const { c, d } = pinch(e.nativeEvent.touches);
    drag.current = { mode: 'multi', c0: c, d0: d, z0: zoom, t0: { x: tx, y: ty }, active: false };
    track.current = [];
  };

  const moveMulti = (e: GestureResponderEvent, d: Extract<Drag, { mode: 'multi' }>) => {
    if (e.nativeEvent.touches.length < 2) return;
    const { c, d: dist } = pinch(e.nativeEvent.touches);
    if (!d.active && (Math.hypot(c.x - d.c0.x, c.y - d.c0.y) > MULTI_SLOP || Math.abs(dist - d.d0) > MULTI_SLOP)) {
      d.active = true;
      multi.current.invalid = true;
    }
    if (!d.active) return;
    // Il punto del foglio che era tra le dita resta tra le dita, mentre si ingrandisce e si sposta.
    const z = d.d0 > 0 ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (d.z0 * dist) / d.d0)) : d.z0;
    const k = z / d.z0;
    const ox = origin.current.x;
    const oy = origin.current.y;
    const x = c.x - ox - (d.c0.x - ox - d.t0.x) * k;
    const y = c.y - oy - (d.c0.y - oy - d.t0.y) * k;
    setView(x, y, z);
    record(x, y);
  };

  const onGrant = (e: GestureResponderEvent) => {
    // Mentre scrive la Pencil (o appena appoggiata, o col palmo ancora giù), il palmo e la penna stessa non passano di qui.
    if (penActive.current || pen.down.value) return;
    // I livelli sopra il canvas non ricevono tocchi: location è relativa al canvas.
    origin.current = { x: e.nativeEvent.pageX - e.nativeEvent.locationX, y: e.nativeEvent.pageY - e.nativeEvent.locationY };
    const fingers = e.nativeEvent.touches.length || 1;
    const wasEditing = prepareGesture(fingers, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
    if (fingers >= 2) return startMulti(e);
    const sp = screen(e);
    // Su iPad, o dopo aver usato la Pencil, il dito non scrive e non cancella: scorre il foglio (il righello si sposta ancora col dito).
    if ((isPad || pencilSeen.current) && (strokeTool || tool === 'eraser') && !(ruler && onRuler(sp, ruler))) {
      drag.current = { mode: 'pan', startPage: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }, t0: { x: tx, y: ty } };
      return;
    }
    beginAt(sp, wasEditing);
  };

  /** Gesto della Pencil passato al gestore della lavagna (punto `sp` dello schermo). */
  const startGesture = (sp: Pt) => beginAt(sp, prepareGesture(1, { x: sp.x + origin.current.x, y: sp.y + origin.current.y }));

  /** Prepara un nuovo gesto (un passo di annulla); chiude il testo in scrittura e dice se ce n'era uno. */
  const prepareGesture = (fingers: number, page: Pt) => {
    onTouchBoard?.();
    // Un tocco ferma lo scorrimento con inerzia.
    stopGlide();
    track.current = [];
    gesture.current = newId('g');
    multi.current = { t0: Date.now(), max: fingers, start: page, invalid: false };
    const wasEditing = editingId !== null;
    if (wasEditing) setEditingId(null);
    return wasEditing;
  };

  /** Inizio di un gesto a un dito (o della Pencil passata al gestore) nel punto `sp` dello schermo. */
  const beginAt = (sp: Pt, wasEditing: boolean) => {
    const p = toCanvas(sp);

    // Il righello si sposta (al centro) o si ruota (verso gli estremi) con qualsiasi strumento.
    if (ruler && onRuler(sp, ruler)) {
      const along = (sp.x - ruler.cx) * Math.cos(ruler.angle) + (sp.y - ruler.cy) * Math.sin(ruler.angle);
      drag.current = Math.abs(along) < 70 ? { mode: 'rulerMove', last: sp } : { mode: 'rulerRotate', grab: Math.atan2(sp.y - ruler.cy, sp.x - ruler.cx), startAngle: ruler.angle };
      return;
    }

    switch (tool) {
      case 'pen':
      case 'pencil':
      case 'highlighter': {
        const snap = ruler ? snapToRuler(sp, ruler) : null;
        if (snap) {
          const start = toCanvas(snap);
          drag.current = { mode: 'drawRuler', anchor: snap, start };
          setLive([start, start]);
        } else {
          drag.current = { mode: 'draw', points: [p], still: sp };
          setLive([p]);
          armHold();
        }
        break;
      }
      case 'eraser':
        drag.current = { mode: 'erase', last: p };
        if (!penActive.current) setEraser(p);
        eraseAlong([p]);
        break;
      case 'hand':
        drag.current = { mode: 'pan', startPage: { x: sp.x + origin.current.x, y: sp.y + origin.current.y }, t0: { x: tx, y: ty } };
        break;
      case 'select':
        // La x rossa della selezione la elimina, anche se il tocco arriva qui invece che al bottone.
        if (xButton && Math.hypot(sp.x - xButton.x, sp.y - xButton.y) <= X_HIT) {
          deleteSelection();
          break;
        }
        // Maniglie sui bordi: trascinandole la selezione si ingrandisce o si rimpicciolisce (dec. 235).
        if (selFrame && selectedBox) {
          const k = HANDLES.findIndex(([u, v]) => Math.hypot(sp.x - ((selFrame.x + selFrame.w * u) * S + tx), sp.y - ((selFrame.y + selFrame.h * v) * S + ty)) <= HANDLE_HIT);
          if (k >= 0) {
            const [u, v] = HANDLES[k];
            drag.current = {
              mode: 'resize',
              handle: { x: selFrame.x + selFrame.w * u, y: selFrame.y + selFrame.h * v },
              anchor: { x: selFrame.x + selFrame.w * (1 - u), y: selFrame.y + selFrame.h * (1 - v) },
              uniform: u !== 0.5 && v !== 0.5,
              hx: u !== 0.5,
              hy: v !== 0.5,
              orig: itemsRef.current.filter((i) => selected.includes(i.id)),
              sx: 1,
              sy: 1,
            };
            break;
          }
        }
        if (selectedBox && contains(selectedBox, p)) drag.current = { mode: 'move', last: p, total: { x: 0, y: 0 } };
        else if (selectMode === 'lasso') {
          drag.current = { mode: 'lasso', points: [p] };
          setLasso([p]);
        } else {
          drag.current = { mode: 'rect', start: p };
          setRect({ x: p.x, y: p.y, w: 0, h: 0 });
        }
        break;
      case 'shapes':
        drag.current = { mode: 'shape', start: p };
        break;
      case 'text':
        drag.current = { mode: 'tap', start: p, moved: false, wasEditing };
        break;
    }
  };

  const onMove = (e: GestureResponderEvent) => {
    if (penActive.current || pen.down.value) return;
    trackTouches(e);
    const d = drag.current;
    if (d?.mode === 'multi') return moveMulti(e, d);
    if (!d || e.nativeEvent.touches.length > 1) return;
    moveAt(screen(e));
  };

  const moveAt = (sp: Pt) => {
    const d = drag.current;
    if (!d) return;
    const p = toCanvas(sp);
    switch (d.mode) {
      case 'draw': {
        // Diventata forma veloce: finché la penna resta giù, muoverla ruota e ingrandisce la forma attorno al suo punto fermo (dec. 248).
        if (d.snapped) {
          if (d.shape) {
            d.snapped = transformPoints(d.shape.base, d.shape.pivot, holdTransform(d.shape.pivot, d.shape.from, p));
            setLive(d.snapped);
          }
          return;
        }
        if (Math.hypot(sp.x - d.still.x, sp.y - d.still.y) > HOLD_TOLERANCE) {
          d.still = sp;
          armHold();
        }
        const last = d.points[d.points.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5) return;
        d.points.push(p);
        setLive([...d.points]);
        break;
      }
      case 'drawRuler': {
        if (!ruler) return;
        const end = toCanvas(projectOnEdge(sp, d.anchor, ruler));
        setLive([d.start, end]);
        // Il righello misura sullo schermo: la lunghezza sul foglio va riportata in punti dello schermo.
        setMeasure({ at: end, cm: (Math.hypot(end.x - d.start.x, end.y - d.start.y) * S) / CM });
        break;
      }
      case 'erase':
        erasePending.current.push(p);
        if (eraseFrame.current === null) eraseFrame.current = requestAnimationFrame(flushErase);
        break;
      case 'pan': {
        const x = d.t0.x + sp.x + origin.current.x - d.startPage.x;
        const y = d.t0.y + sp.y + origin.current.y - d.startPage.y;
        setView(x, y, zoom);
        record(x, y);
        break;
      }
      case 'rect':
        setRect(rectFrom(d.start, p));
        break;
      case 'lasso':
        d.points.push(p);
        setLasso([...d.points]);
        break;
      case 'move': {
        const dx = p.x - d.last.x;
        const dy = p.y - d.last.y;
        d.last = p;
        d.total = { x: d.total.x + dx, y: d.total.y + dy };
        setMoveDelta(d.total);
        break;
      }
      case 'shape':
        setLiveShape(makeShape(d.start, p));
        break;
      case 'resize': {
        const { anchor: a, handle: h } = d;
        const w = Math.abs(h.x - a.x);
        const ht = Math.abs(h.y - a.y);
        let sx = d.hx ? (p.x - a.x) / (h.x - a.x) : 1;
        let sy = d.hy ? (p.y - a.y) / (h.y - a.y) : 1;
        // Agli angoli si mantengono le proporzioni: conta quanto ci si è spostati lungo la diagonale.
        if (d.uniform) sx = sy = ((p.x - a.x) * (h.x - a.x) + (p.y - a.y) * (h.y - a.y)) / ((h.x - a.x) ** 2 + (h.y - a.y) ** 2);
        // Il minimo vale solo sul lato che si trascina: dai lati l'altro asse resta com'è.
        if (d.hx) sx = Math.max(sx, MIN_SIDE / Math.max(w, 1));
        if (d.hy) sy = Math.max(sy, MIN_SIDE / Math.max(ht, 1));
        if (d.uniform) sx = sy = Math.max(sx, sy);
        d.sx = sx;
        d.sy = sy;
        setResizing({ a, sx, sy });
        break;
      }
      case 'rulerMove':
        if (!ruler) return;
        setRuler({ ...ruler, cx: ruler.cx + sp.x - d.last.x, cy: ruler.cy + sp.y - d.last.y });
        d.last = sp;
        break;
      case 'rulerRotate':
        if (!ruler) return;
        setRuler({ ...ruler, angle: d.startAngle + Math.atan2(sp.y - ruler.cy, sp.x - ruler.cx) - d.grab });
        break;
      case 'tap':
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) > 6) d.moved = true;
        break;
    }
  };

  const makeShape = (a: Pt, b: Pt): ShapeItem => ({
    kind: 'shape',
    id: newId('sh'),
    ...shapeStyle,
    x: a.x,
    y: a.y,
    w: b.x - a.x,
    h: b.y - a.y,
    text: '',
  });

  // Forme veloci (dec. 247): penna, matita o evidenziatore tenuti fermi a fine tratto per HOLD_MS → forma pulita.
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disarmHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  const armHold = () => {
    disarmHold();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      const d = drag.current;
      if (d?.mode !== 'draw' || d.snapped) return;
      const shape = recognizeShape(d.points);
      if (!shape) return;
      d.snapped = shape.points;
      d.shape = { base: shape.points, pivot: shape.pivot, from: d.points[d.points.length - 1] };
      setLive(shape.points);
      showSnap(shape.kind);
    }, HOLD_MS);
  };
  useEffect(() => disarmHold, []);
  // Etichetta con il nome della forma, che compare e sparisce, e un colpetto aptico.
  const [snapKind, setSnapKind] = useState<QuickShapeKind | null>(null);
  const [snapFade] = useState(() => new Animated.Value(0));
  const showSnap = (kind: QuickShapeKind) => {
    haptics.snap();
    setSnapKind(kind);
    snapFade.stopAnimation();
    snapFade.setValue(0);
    Animated.sequence([
      Animated.timing(snapFade, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.delay(1100),
      Animated.timing(snapFade, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start();
  };

  const addStroke = (points: Pt[]) => {
    const stroke: Stroke = { kind: 'stroke', id: newId('s'), tool: tool as StrokeTool, color: brush.color, width: brush.width * ink.writeScale, style: brush.style, points };
    update((prev) => [...prev, stroke]);
  };

  const onRelease = (fingersUp: boolean) => {
    const m = multi.current;
    if (m.max >= 2) {
      const wasMoving = drag.current?.mode === 'multi' && drag.current.active;
      cancelDrag();
      if (wasMoving && fingersUp) glide();
      if (fingersUp && !m.invalid && Date.now() - m.t0 <= TAP_MAX) (m.max >= 3 ? onRedo : onUndo)();
      return;
    }
    flushErase();
    disarmHold();
    const d = drag.current;
    if (!d) return;
    // Gesto interrotto (es. preso dalla Pencil mentre il palmo era giù): non si aggiunge nulla; la gomma tiene quel che ha cancellato.
    if (!fingersUp && d.mode !== 'erase') return cancelDrag();
    drag.current = null;
    switch (d.mode) {
      case 'pan':
        if (fingersUp) glide();
        break;
      case 'draw':
        addStroke(d.snapped ?? stabilize(d.points, brush.stabilization));
        setLive(null);
        break;
      case 'drawRuler':
        if (live && live.length === 2) addStroke(live);
        setLive(null);
        setMeasure(null);
        break;
      case 'erase':
        setEraser(null);
        break;
      case 'move': {
        const { x: mx, y: my } = d.total;
        setMoveDelta(null);
        if (mx || my) update((prev) => prev.map((i) => (selected.includes(i.id) ? moveItem(i, mx, my) : i)), gesture.current);
        break;
      }
      case 'resize': {
        setResizing(null);
        if (d.sx === 1 && d.sy === 1) break;
        const scaled = new Map(d.orig.map((i) => [i.id, scaleItem(i, d.anchor, d.sx, d.sy)]));
        update((prev) => prev.map((i) => scaled.get(i.id) ?? i), gesture.current);
        break;
      }
      case 'rect': {
        // Basta toccare una parte dell'elemento per prenderlo tutto.
        const r = rect;
        setRect(null);
        if (!r || r.w + r.h < 6) setSelected([]);
        else setSelected(itemsRef.current.filter((i) => intersects(bounds(i), r)).map((i) => i.id));
        break;
      }
      case 'lasso':
        setLasso(null);
        setSelected(d.points.length < 3 ? [] : itemsRef.current.filter((i) => inLasso(i, d.points)).map((i) => i.id));
        break;
      case 'shape': {
        const s = liveShape;
        setLiveShape(null);
        // Un tocco senza trascinare mette la forma con una misura standard.
        const item =
          s && Math.abs(s.w) + Math.abs(s.h) > 12
            ? s
            : isOpenShape(shapeStyle.shape)
              ? makeShape(d.start, { x: d.start.x + 140, y: d.start.y })
              : makeShape({ x: d.start.x - 50, y: d.start.y - 50 }, { x: d.start.x + 50, y: d.start.y + 50 });
        update((prev) => [...prev, item]);
        break;
      }
      case 'tap': {
        // Toccare la lavagna mentre si scrive chiude la scrittura, senza creare un altro testo.
        if (d.moved || d.wasEditing) break;
        const hit = [...itemsRef.current]
          .reverse()
          .find((i) => (i.kind === 'text' || i.kind === 'note' || (i.kind === 'shape' && !isOpenShape(i.shape))) && contains(bounds(i), d.start));
        if (hit) setEditingId(hit.id);
        else {
          const id = newId('t');
          update((prev) => [...prev, { kind: 'text', id, x: d.start.x, y: d.start.y - textMetrics.lineHeight / 2, text: '', color: textColor }], `text:${id}`);
          setEditingId(id);
        }
        break;
      }
    }
  };

  const finishEditing = () => {
    const id = editingId;
    setEditingId(null);
    update((prev) => prev.filter((i) => !(i.id === id && i.kind === 'text' && i.text.trim() === '')), `text:${id}`);
  };

  const setText = (id: string, text: string) =>
    update((prev) => prev.map((i) => (i.id === id && (i.kind === 'text' || i.kind === 'note' || i.kind === 'shape') ? { ...i, text } : i)), `text:${id}`);

  const deleteSelection = () => {
    update((prev) => prev.filter((i) => !selected.includes(i.id)));
    setSelected([]);
  };

  // Selezione che si sposta: testi, forme, immagini e note si mostrano al posto nuovo (spostarli costa poco);
  // i tratti restano com'erano e il loro livello viene solo traslato, così il contenuto segue il dito in tempo reale.
  // Ridimensionando vale lo stesso: gli altri elementi si mostrano già scalati, i tratti restano e il loro livello viene scalato.
  const xf = moving
    ? { ax: 0, ay: 0, sx: 1, sy: 1, dx: moving.x, dy: moving.y }
    : resizing
      ? { ax: resizing.a.x, ay: resizing.a.y, sx: resizing.sx, sy: resizing.sy, dx: 0, dy: 0 }
      : null;
  const isMoving = (i: BoardItem) => !!xf && selected.includes(i.id);
  const shown = xf
    ? items.map((i) => (i.kind !== 'stroke' && isMoving(i) ? (moving ? moveItem(i, moving.x, moving.y) : scaleItem(i, { x: xf.ax, y: xf.ay }, xf.sx, xf.sy)) : i))
    : items;
  const highlights = items.filter((i): i is Stroke => i.kind === 'stroke' && i.tool === 'highlighter' && !isMoving(i));
  const movingHighlights = items.filter((i): i is Stroke => i.kind === 'stroke' && i.tool === 'highlighter' && isMoving(i));
  const inks = items.filter((i): i is Stroke => i.kind === 'stroke' && i.tool !== 'highlighter' && !isMoving(i));
  const movingInks = items.filter((i): i is Stroke => i.kind === 'stroke' && i.tool !== 'highlighter' && isMoving(i));
  const shapes = shown.filter((i): i is ShapeItem => i.kind === 'shape');
  const liveStroke: Stroke | null =
    live && strokeTool ? { kind: 'stroke', id: 'live', tool: tool as StrokeTool, color: brush.color, width: brush.width * ink.writeScale, style: brush.style, points: live } : null;
  const translate = `translate(${tx} ${ty}) scale(${S})`;
  // Fogli: quelli scritti, e quanti servono per arrivare in fondo allo schermo mentre si scende (dec. 117).
  const pages = paper && page ? Math.max(pageCount(paper, items), Math.ceil((box.h - ty) / S / page.h)) : 0;
  // Si disegnano solo i fogli sullo schermo.
  const firstPage = page ? Math.max(0, Math.floor(-ty / S / page.h)) : 0;
  const lastPage = page ? Math.min(pages - 1, Math.floor((box.h - ty) / S / page.h)) : -1;
  const visiblePages = Array.from({ length: Math.max(0, lastPage - firstPage + 1) }, (_, k) => firstPage + k);
  // Testi, note e immagini seguono la scala del foglio.
  const scaled = { transform: [{ scale: S }], transformOrigin: 'top left' };
  const background = paper ? (isDark ? paperLines.desk.dark : paperLines.desk.light) : isDark ? ink.paper.dark : ink.paper.light;

  return pen.wrap(
    <View
      style={{ flex: 1, backgroundColor: background, overflow: 'hidden' }}
      onLayout={(e) => {
        const next = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
        setBox(next);
        onSize(next);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onGrant}
      onResponderStart={trackTouches}
      onResponderMove={onMove}
      onResponderEnd={onTouchEnd}
      onResponderRelease={() => !penActive.current && onRelease(true)}
      onResponderTerminate={() => !penActive.current && onRelease(false)}
    >
      <Svg pointerEvents="none" width={box.w} height={box.h} style={fill}>
        <G transform={translate}>
          {paper && page && (
            <>
              <SvgRect x={0} y={0} width={page.w} height={page.h * pages} fill={paper.color} />
              {/* La carta si ripete foglio dopo foglio; una linea leggera segna dove inizia il successivo. */}
              {visiblePages.map((k) => (
                <G key={k}>
                  <PaperPattern template={paper.template} gap={paper.gap} dark={paper.dark} x={0} y={k * page.h} w={page.w} h={page.h} />
                  {k > 0 && (
                    <Line x1={0} y1={k * page.h} x2={page.w} y2={k * page.h} stroke={paper.dark ? paperLines.dark : paperLines.light} strokeWidth={2} strokeDasharray="8 6" />
                  )}
                </G>
              ))}
            </>
          )}
          <StrokeLayer strokes={highlights} />
          {xf && movingHighlights.length > 0 && (
            <G transform={`translate(${xf.ax + xf.dx} ${xf.ay + xf.dy}) scale(${xf.sx} ${xf.sy}) translate(${-xf.ax} ${-xf.ay})`}>
              <StrokeLayer strokes={movingHighlights} />
            </G>
          )}
          {liveStroke?.tool === 'highlighter' && <StrokeShape s={liveStroke} />}
          {shapes.map((s) => (
            <ShapeSvg key={s.id} s={s} />
          ))}
          {liveShape && <ShapeSvg s={liveShape} />}
        </G>
      </Svg>

      {shown.map((i) => {
        if (i.kind === 'stroke' || i.kind === 'audio') return null;
        const editing = editingId === i.id;
        if (i.kind === 'shape') {
          if (isOpenShape(i.shape) || (!i.text && !editing)) return null;
          const r = rectFrom({ x: i.x, y: i.y }, { x: i.x + i.w, y: i.y + i.h });
          const style = { fontSize: 15, lineHeight: 20, color: i.stroke, textAlign: 'center' as const, padding: 0 };
          return (
            <View
              key={i.id}
              pointerEvents={editing ? 'auto' : 'none'}
              style={{
                position: 'absolute',
                left: r.x * S + tx,
                top: r.y * S + ty,
                width: r.w,
                height: r.h,
                alignItems: 'center',
                justifyContent: 'center',
                padding: 8,
                ...scaled,
              }}
            >
              {editing ? (
                <TextInput
                  ref={editRef}
                  autoFocus
                  multiline
                  value={i.text}
                  onChangeText={(v) => setText(i.id, v)}
                  onBlur={finishEditing}
                  placeholder={t.whiteboard.textPlaceholder}
                  style={[style, { alignSelf: 'stretch' }]}
                />
              ) : (
                <Text style={style}>{i.text}</Text>
              )}
            </View>
          );
        }
        const pos = { position: 'absolute' as const, left: i.x * S + tx, top: i.y * S + ty, ...scaled };
        if (i.kind === 'image') return <Image key={i.id} pointerEvents="none" source={{ uri: i.uri }} style={[pos, { width: i.w, height: i.h, borderRadius: 10 }]} />;
        if (i.kind === 'sticker')
          return (
            <Text key={i.id} pointerEvents="none" style={[pos, { fontSize: i.size, lineHeight: i.size * 1.2 }]}>
              {i.emoji}
            </Text>
          );
        if (i.kind === 'note')
          return (
            <View
              key={i.id}
              pointerEvents={editing ? 'auto' : 'none'}
              style={[
                pos,
                { width: i.w, minHeight: i.w * 0.8, padding: 10, borderRadius: 6, backgroundColor: ink.sticky, transform: [...scaled.transform, { rotate: '-1.5deg' }] },
              ]}
            >
              {editing ? (
                <TextInput
                  ref={editRef}
                  autoFocus
                  multiline
                  value={i.text}
                  onChangeText={(v) => setText(i.id, v)}
                  onBlur={finishEditing}
                  placeholder={t.whiteboard.notePlaceholder}
                  placeholderTextColor="rgba(58,50,0,0.45)"
                  style={{ fontSize: 15, lineHeight: 20, color: ink.onSticky, padding: 0 }}
                />
              ) : (
                <Text style={{ fontSize: 15, lineHeight: 20, color: ink.onSticky }}>{i.text || t.whiteboard.notePlaceholder}</Text>
              )}
            </View>
          );
        const textStyle = { fontSize: textMetrics.size, lineHeight: textMetrics.lineHeight, color: i.color, padding: 0, minWidth: 40 };
        return editing ? (
          <TextInput
            key={i.id}
            ref={editRef}
            autoFocus
            multiline
            value={i.text}
            onChangeText={(v) => setText(i.id, v)}
            onBlur={finishEditing}
            placeholder={t.whiteboard.textPlaceholder}
            style={[pos, textStyle, { minWidth: EDIT_MIN_W, minHeight: EDIT_MIN_H, textAlignVertical: 'top' }]}
          />
        ) : (
          <Text key={i.id} pointerEvents="none" style={[pos, textStyle]}>
            {i.text}
          </Text>
        );
      })}

      <InkCanvas
        strokes={inks}
        live={liveStroke && liveStroke.tool !== 'highlighter' ? liveStroke : null}
        view={{ tx, ty, S }}
        moving={xf && movingInks.length ? { strokes: movingInks, ...xf } : null}
        cursor={pen.at && tool === 'eraser' ? { at: pen.at, r: ERASER_RADIUS, color: 'rgba(128,128,128,0.8)', fill: 'rgba(128,128,128,0.15)' } : null}
        pen={
          pen.pts && pen.pending && strokeTool
            ? { pts: pen.pts, pending: pen.pending, tool: tool as StrokeTool, color: brush.color, width: brush.width * ink.writeScale, style: brush.style }
            : null
        }
      />

      <Svg pointerEvents="none" width={box.w} height={box.h} style={fill}>
        <G transform={translate}>
          {rect && <SvgRect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="rgba(31,111,235,0.08)" stroke={ink.selection} strokeWidth={1.5} strokeDasharray="6 4" />}
          {lasso && <Path d={`${pathD(lasso)} Z`} fill="rgba(31,111,235,0.08)" stroke={ink.selection} strokeWidth={1.5} strokeDasharray="6 4" />}
          {shownBox && !rect && !lasso && (
            <SvgRect
              x={shownBox.x - 6}
              y={shownBox.y - 6}
              width={shownBox.w + 12}
              height={shownBox.h + 12}
              rx={6}
              fill="rgba(31,111,235,0.05)"
              stroke={ink.selection}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          {tool === 'select' &&
            selFrame &&
            !moving &&
            !rect &&
            !lasso &&
            HANDLES.map(([u, v]) => (
              <Circle
                key={`${u}-${v}`}
                cx={selFrame.x + selFrame.w * u}
                cy={selFrame.y + selFrame.h * v}
                r={HANDLE_R / S}
                fill="#FFFFFF"
                stroke={ink.selection}
                strokeWidth={1.5 / S}
              />
            ))}
          {eraser && <Circle cx={eraser.x} cy={eraser.y} r={eraserR} fill="rgba(128,128,128,0.15)" stroke="rgba(128,128,128,0.8)" strokeWidth={1 / S} />}
          {measure && (
            <SvgText x={measure.at.x + 10} y={measure.at.y - 10} fontSize={13} fontWeight="600" fill={ink.selection}>
              {`${measure.cm.toLocaleString(locale, { maximumFractionDigits: 1 })} cm`}
            </SvgText>
          )}
        </G>
        {ruler && <RulerSvg r={ruler} dark={isDark} />}
      </Svg>

      {shown.map((i) =>
        i.kind === 'audio' ? (
          <View key={i.id} pointerEvents={tool === 'select' ? 'none' : 'box-none'} style={{ position: 'absolute', left: i.x * S + tx, top: i.y * S + ty }}>
            {/* Si sposta subito trascinandola, senza selezionarla; un tocco la apre (dec. 178). */}
            <View
              accessibilityRole="button"
              accessibilityLabel={t.whiteboard.audio.play}
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={() => onOpenAudio(i.id)}
              onStartShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => {
                audioDrag.current = { id: i.id, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, moved: false, group: newId('g') };
              }}
              onResponderMove={(e) => {
                const a = audioDrag.current;
                if (!a) return;
                const dx = e.nativeEvent.pageX - a.x;
                const dy = e.nativeEvent.pageY - a.y;
                if (!a.moved && Math.hypot(dx, dy) < 6) return;
                a.moved = true;
                a.x = e.nativeEvent.pageX;
                a.y = e.nativeEvent.pageY;
                update((prev) => prev.map((it) => (it.id === a.id ? moveItem(it, dx / S, dy / S) : it)), a.group);
              }}
              onResponderRelease={() => {
                const a = audioDrag.current;
                audioDrag.current = null;
                if (a && !a.moved) onOpenAudio(a.id);
              }}
              onResponderTerminate={() => {
                audioDrag.current = null;
              }}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.selection }}
            >
              <Icon name={i.comment ? 'message-processing-outline' : 'volume-high'} size={22} color="#FFFFFF" />
            </View>
            {i.id === activeAudio && onDeleteAudio && (
              <Pressable
                onPress={() => onDeleteAudio(i.id)}
                cancelable={false}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t.whiteboard.audio.remove}
                style={{
                  position: 'absolute',
                  left: 34,
                  top: -14,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.danger,
                }}
              >
                <Icon name="close" size={15} color="#FFFFFF" />
              </Pressable>
            )}
          </View>
        ) : null,
      )}

      {xButton && (
        <Pressable
          onPress={deleteSelection}
          // La lavagna sotto non deve prendersi il tocco se il dito o la Pencil si muove appena (dec. 179).
          cancelable={false}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t.whiteboard.deleteSelection}
          style={{
            position: 'absolute',
            left: xButton.x - 14,
            top: xButton.y - 14,
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            // Rossa: elimina ciò che è selezionato (dec. 178).
            backgroundColor: colors.danger,
          }}
        >
          <Icon name="close" size={18} color="#FFFFFF" />
        </Pressable>
      )}

      {page && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          accessibilityLabel={t.whiteboard.pageNumber(pageNumber)}
          style={{
            position: 'absolute',
            top: insets.top + 64,
            alignSelf: 'center',
            minWidth: 40,
            height: 40,
            paddingHorizontal: 8,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ink.selection,
            opacity: badge,
            transform: [{ scale: badge.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>{pageNumber}</Text>
        </Animated.View>
      )}

      {snapKind && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          accessibilityLabel={t.whiteboard.quickShape.done(t.whiteboard.quickShape.kinds[snapKind])}
          style={{
            position: 'absolute',
            top: insets.top + 112,
            alignSelf: 'center',
            height: 36,
            paddingHorizontal: 16,
            borderRadius: radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ink.selection,
            opacity: snapFade,
            transform: [{ scale: snapFade.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
          }}
        >
          <Text style={{ color: colors.onAccent, fontSize: 15, fontWeight: '700' }}>{t.whiteboard.quickShape.kinds[snapKind]}</Text>
        </Animated.View>
      )}
    </View>,
  );
}

const fill = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0 };

/** Riquadro (unità del foglio) del campo in scrittura: il testo ha un campo più grande di quel che contiene. */
function editRect(i: BoardItem): Rect {
  const b = bounds(i);
  if (i.kind === 'shape') return rectFrom({ x: i.x, y: i.y }, { x: i.x + i.w, y: i.y + i.h });
  if (i.kind === 'text') return { x: i.x, y: i.y, w: Math.max(EDIT_MIN_W, b.w), h: Math.max(EDIT_MIN_H, b.h) };
  return b;
}

/** Righello: tacche in mm e cm su entrambi i bordi, angolo al centro. */
function RulerSvg({ r, dark }: { r: Ruler; dark: boolean }) {
  const deg = ((((r.angle * 180) / Math.PI) % 180) + 180) % 180;
  const half = r.length / 2;
  const th = r.thickness / 2;
  const fg = dark ? '#F4F4F6' : '#16161A';
  const ticks = [];
  const mm = CM / 10;
  const count = Math.floor(r.length / mm);
  for (let k = 0; k <= count; k++) {
    const x = -half + k * mm;
    const len = k % 10 === 0 ? 14 : k % 5 === 0 ? 10 : 6;
    ticks.push(<Line key={`t${k}`} x1={x} y1={-th} x2={x} y2={-th + len} stroke={fg} strokeWidth={1} />);
    ticks.push(<Line key={`b${k}`} x1={x} y1={th} x2={x} y2={th - len} stroke={fg} strokeWidth={1} />);
    if (k % 10 === 0 && k > 0 && k < count)
      ticks.push(
        <SvgText key={`n${k}`} x={x} y={-th + 26} fontSize={10} fill={fg} textAnchor="middle">
          {String(k / 10)}
        </SvgText>,
      );
  }
  return (
    <G transform={`translate(${r.cx} ${r.cy}) rotate(${(r.angle * 180) / Math.PI})`}>
      <SvgRect x={-half} y={-th} width={r.length} height={r.thickness} rx={8} fill={dark ? 'rgba(60,60,70,0.78)' : 'rgba(235,235,240,0.82)'} stroke={fg} strokeOpacity={0.25} />
      {ticks}
      <G transform={`rotate(${-(r.angle * 180) / Math.PI})`}>
        <Circle r={24} fill={dark ? '#17171C' : '#FFFFFF'} stroke={ink.selection} strokeWidth={1.5} />
        <SvgText y={5} fontSize={13} fontWeight="700" fill={ink.selection} textAnchor="middle">
          {`${Math.round(deg)}°`}
        </SvgText>
      </G>
    </G>
  );
}

const StrokeLayer = memo(function StrokeLayer({ strokes }: { strokes: Stroke[] }) {
  return (
    <>
      {strokes.map((s) => (
        <StrokeShape key={s.id} s={s} />
      ))}
    </>
  );
});
