// Apertura del quaderno (dec. 198, rifatta in dec. 238): entrando in un quaderno il libro si solleva, la copertina si apre
// in 3D con una molla mentre il libro gira di un quarto (in verticale) e si avvicina; poi alcune pagine si sfogliano
// incurvandosi (restano attaccate al dorso), ricadono con un rimbalzo, e il libro si allarga e svanisce sulla pagina dei fogli.
// Circa due secondi, tutto sul thread UI (Reanimated). Con "Riduci movimento" non parte. Non blocca i tocchi.
import { useEffect, useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import type { NotebookLook } from '../state/subjects';
import { useTheme } from '../theme';
import { COVER_RATIO, COVER_SWATCH } from './coverArt';
import { NotebookCover } from './notebooks';

const W = 150; // una facciata
const H = Math.round(W / COVER_RATIO);
const LEAVES = 5; // pagine che si sfogliano
const PAPER = '#FFFDF7';
const PAPER_LINE = '#D9DEE8';

// Tempi (ms) e molle. La copertina è smorzata, la rotazione del libro e le pagine rimbalzano un poco.
const OPEN_AT = 120;
const FLIP_AT = 760;
const FLIP_GAP = 150; // le pagine partono prima che la precedente sia posata: sfoglio continuo
const EXIT_AT = FLIP_AT + LEAVES * FLIP_GAP + 520;
const EXIT_MS = 380;
const COVER_SPRING = { damping: 15, stiffness: 110, mass: 1 };
const TURN_SPRING = { damping: 11, stiffness: 80, mass: 1 };
const openedBooks = new Set<string>();
const LEAF_SPRING = { damping: 14, stiffness: 95, mass: 0.8 };

export function BookOpening({ look, name, bookId }: { look: NotebookLook; name: string; bookId: string }) {
  const { colors } = useTheme();
  const { width: sw, height: sh } = useWindowDimensions();
  const reduce = useReducedMotion();
  const [quick] = useState(() => openedBooks.has(bookId));
  const [done, setDone] = useState(reduce);

  const lift = useSharedValue(0); // il libro chiuso si solleva
  const open = useSharedValue(0); // copertina: 0 chiusa, 1 aperta
  const turn = useSharedValue(0); // giro e avvicinamento del libro aperto
  const out = useSharedValue(0); // uscita
  const l0 = useSharedValue(0);
  const l1 = useSharedValue(0);
  const l2 = useSharedValue(0);
  const l3 = useSharedValue(0);
  const l4 = useSharedValue(0);
  const leaves = [l0, l1, l2, l3, l4];

  // In verticale il libro aperto gira di 90° (dorso orizzontale, una facciata sopra l'altra) e riempie lo schermo;
  // in orizzontale resta di lato, con una piccola oscillazione.
  const portrait = sh > sw;
  const turnTo = portrait ? -90 : 0;
  const fit = portrait ? Math.min((sw * 0.84) / H, (sh * 0.66) / (2 * W)) : Math.min((sw * 0.76) / (2 * W), (sh * 0.7) / H);

  useEffect(() => {
    openedBooks.add(bookId);
    if (reduce) return;
    if (quick) {
      open.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
      out.value = withDelay(170, withTiming(1, { duration: 150 }));
      const timer = setTimeout(() => setDone(true), 340);
      return () => clearTimeout(timer);
    }
    lift.value = withSpring(1, { damping: 14, stiffness: 140 });
    open.value = withDelay(OPEN_AT, withSpring(1, COVER_SPRING));
    turn.value = withDelay(OPEN_AT + 60, withSpring(1, TURN_SPRING));
    [l0, l1, l2, l3, l4].forEach((l, k) => {
      l.value = withDelay(FLIP_AT + k * FLIP_GAP, withSpring(1, LEAF_SPRING));
    });
    out.value = withDelay(EXIT_AT, withTiming(1, { duration: EXIT_MS, easing: Easing.in(Easing.cubic) }));
    const timer = setTimeout(() => setDone(true), EXIT_AT + EXIT_MS + 40);
    return () => clearTimeout(timer);
  }, [bookId, quick, reduce, lift, open, turn, out, l0, l1, l2, l3, l4]);

  const veil = useAnimatedStyle(() => ({ opacity: interpolate(out.value, [0, 0.25, 1], [1, 1, 0]) }));

  // Il libro intero: chiuso è centrato sulla copertina; aperto è centrato sul dorso, gira, si avvicina con un rimbalzo
  // e si inclina in 3D mentre si apre, come se lo si prendesse in mano.
  const book = useAnimatedStyle(() => {
    const t = turn.value;
    const wobble = portrait ? 0 : Math.sin(Math.min(t, 1) * Math.PI) * -12;
    const scale = interpolate(lift.value, [0, 1], [0.86, 1]) * interpolate(t, [0, 1], [1, fit]) * interpolate(out.value, [0, 1], [1, 1.35]);
    return {
      transform: [
        { perspective: 1400 },
        { translateX: (-W / 2) * (1 - Math.min(open.value, 1)) },
        { rotateZ: `${turnTo * t + wobble}deg` },
        { rotateX: `${interpolate(lift.value, [0, 1], [18, 0]) + Math.sin(Math.min(open.value, 1) * Math.PI) * 14}deg` },
        { scale },
      ],
    };
  });

  // Copertina: gira attorno al dorso fino a -180°; il retro non si vede, al suo posto compare l'interno a sinistra.
  const cover = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${-180 * open.value}deg` }],
    opacity: open.value < 0.5 ? 1 : 0,
  }));
  const inside = useAnimatedStyle(() => ({ opacity: open.value >= 0.5 ? 1 : 0 }));
  // Ombra piena (senza sfocatura) sotto il libro: segue la facciata di sinistra quando si apre.
  const shadow = useAnimatedStyle(() => ({ left: interpolate(open.value, [0, 1], [W, 0], 'clamp') }));

  if (done || reduce) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, zIndex: 10 }, veil]}
    >
      <Animated.View style={[{ width: 2 * W, height: H }, book]}>
        <Animated.View style={[{ position: 'absolute', top: 6, right: 0, height: H, borderRadius: 6, backgroundColor: colors.border }, shadow]} />
        {/* Facciata di destra: la carta sotto le pagine che si sfogliano. */}
        <View style={{ position: 'absolute', left: W, width: W, height: H }}>
          <Paper upright={portrait} />
        </View>
        {/* Facciata di sinistra: l'interno della copertina. */}
        <Animated.View style={[{ position: 'absolute', left: 0, width: W, height: H, borderRadius: 6, backgroundColor: COVER_SWATCH[look.color] }, inside]}>
          <View style={{ position: 'absolute', left: 8, right: 0, top: 8, bottom: 8, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, backgroundColor: PAPER }} />
        </Animated.View>
        {/* Pagine: prima quelle ancora a destra (la prima sopra), poi quelle girate (l'ultima sopra). */}
        <View style={{ position: 'absolute', left: W, top: 0, width: W, height: H }}>
          {!quick && [...leaves].reverse().map((l, k) => (
            <Leaf key={`r${k}`} t={l} side="right" upright={portrait} />
          ))}
          {!quick && leaves.map((l, k) => (
            <Leaf key={`l${k}`} t={l} side="left" upright={portrait} />
          ))}
        </View>
        {/* Copertina. */}
        <Animated.View
          style={[{ position: 'absolute', left: W, width: W, height: H, borderRadius: 6, overflow: 'hidden', transformOrigin: 'left center', backfaceVisibility: 'hidden' }, cover]}
        >
          <NotebookCover look={look} name={name} width={W} height={H} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

function Paper({ children, upright }: { children?: ReactNode; upright?: boolean }) {
  // Con il libro girato di 90° (verticale) le righe vanno lungo il dorso, così sullo schermo restano orizzontali.
  return (
    <View style={{ width: W, height: H, borderRadius: 4, backgroundColor: PAPER, borderWidth: 1, borderColor: '#ECE7DC', overflow: 'hidden' }}>
      <View
        style={
          upright
            ? { position: 'absolute', top: 14, bottom: 14, right: 26, gap: 12, flexDirection: 'row-reverse' }
            : { position: 'absolute', left: 14, right: 14, top: 26, gap: 12 }
        }
      >
        {Array.from({ length: Math.floor(((upright ? W : H) - 40) / 14) }, (_, k) => (
          <View key={k} style={[upright ? { width: 1, height: '100%' } : { height: 1 }, { backgroundColor: PAPER_LINE }]} />
        ))}
      </View>
      {children}
    </View>
  );
}

/**
 * Un foglio che gira attorno al dorso, sempre attaccato: è fatto di STRIPS strisce verticali incernierate una
 * all'altra, così si incurva. All'inizio il bordo esterno anticipa (si solleva per primo, come preso per l'angolo),
 * nella seconda metà resta indietro e ricade "a frusta". Superato 1 (molla) il foglio si risolleva un poco e si posa.
 * Ogni foglio è disegnato due volte: "right" finché è sopra la facciata destra (il primo foglio sopra gli altri),
 * "left" dopo aver passato la verticale (l'ultimo girato sopra); il cambio avviene di taglio e non si vede.
 */
function Leaf({ t, side, upright }: { t: SharedValue<number>; side: 'right' | 'left'; upright: boolean }) {
  const layer = useAnimatedStyle(() => {
    const right = leafAngles(t.value).base > -90;
    return { opacity: right === (side === 'right') ? 1 : 0 };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H }, layer]}>
      <Strip t={t} k={0} upright={upright} />
    </Animated.View>
  );
}

const STRIPS = 4;
const SW = W / STRIPS;

function leafAngles(v: number) {
  'worklet';
  const s = Math.max(0, Math.min(v, 1));
  // Rimbalzo: lo sbalzo della molla oltre 1 solleva il foglio (angolo meno negativo) invece di spingerlo oltre il dorso.
  const base = -180 * s + 140 * Math.max(0, v - 1);
  const bend = -15 * Math.sin(2 * Math.PI * s) + 60 * Math.max(0, v - 1);
  return { base, bend };
}

function Strip({ t, k, upright }: { t: SharedValue<number>; k: number; upright: boolean }) {
  const hinge = useAnimatedStyle(() => {
    const { base, bend } = leafAngles(t.value);
    return { transform: [{ perspective: 1000 }, { rotateY: `${k === 0 ? base : bend}deg` }] };
  });
  // Luce piatta (niente gradienti): ogni striscia si scurisce quanto più è inclinata; posata torna chiara.
  const dim = useAnimatedStyle(() => {
    const { base, bend } = leafAngles(t.value);
    const a = ((base + k * bend) * Math.PI) / 180;
    return { opacity: 0.16 * (1 - Math.abs(Math.cos(a))) };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: k === 0 ? 0 : SW, top: 0, width: SW, height: H, transformOrigin: 'left center' }, hinge]}>
      <View style={{ width: SW, height: H, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: -k * SW, top: 0 }}>
          <Paper upright={upright} />
        </View>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, dim]} />
      </View>
      {k + 1 < STRIPS && <Strip t={t} k={k + 1} upright={upright} />}
    </Animated.View>
  );
}
