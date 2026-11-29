import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Person } from '../state/friends';
import { motion } from '../theme/tokens';
import { FriendAvatar } from './FriendAvatar';

type Point = { x: number; y: number };

/** Tempi delle fasi (ms): sparsi → grappoli → un punto → anello che ruota → elenco. */
const T = { grid: 450, cluster: 950, center: 1350, ring: 1850, list: 2450 };
/** Quando l'elenco vero appare sotto gli avatar in volo. */
const LIST_FADE = [1950, 2350] as const;

const SIZE = 56;
const HALO = 84;
const LIST_AVATAR = 44;

const expo = Easing.bezierFn(...motion.easeOutExpo);
const bold = Easing.bezierFn(...motion.easeInOutBold);
const back = Easing.out(Easing.back(1.4));

/**
 * Apertura di "Vedi tutti" negli Amici (dec. 239): gli avatar compaiono sparsi, si raccolgono a grappoli,
 * si stringono in un punto, si aprono in un anello che ruota e infine volano al loro posto nell'elenco.
 * Coordinate nello stesso riferimento di `targets` (centri degli avatar nelle righe dell'elenco).
 */
export function FriendsIntro({
  people,
  targets,
  center,
  listOpacity,
  onDone,
}: {
  people: Person[];
  targets: Point[];
  center: Point;
  /** Opacità dell'elenco vero, che appare sotto gli avatar mentre arrivano. */
  listOpacity: SharedValue<number>;
  onDone: () => void;
}) {
  const clock = useSharedValue(0);

  const plan = useMemo(() => {
    const n = people.length;
    const cols = Math.min(3, n);
    const rows = Math.ceil(n / cols);
    const cell = 92;
    const groups = Math.ceil(n / 3);
    const radius = Math.max(84, (n * (SIZE + 14)) / (2 * Math.PI));
    return people.map((_, i) => {
      // Sparsi in una griglia leggermente mossa.
      const c = i % cols;
      const r = Math.floor(i / cols);
      const grid = { x: center.x + (c - (cols - 1) / 2) * cell + (r % 2 ? 18 : -18), y: center.y + (r - (rows - 1) / 2) * cell + (c % 2 ? 14 : -10) };
      // Grappoli di tre, a zig-zag come nel video; dentro il grappolo un triangolo.
      const g = Math.floor(i / 3);
      const k = i % 3;
      const size = Math.min(3, n - g * 3);
      const gc = { x: center.x + (groups === 1 ? 0 : g % 2 ? 54 : -54), y: center.y + (g - (groups - 1) / 2) * 128 };
      const a = size === 1 ? 0 : -Math.PI / 2 + (k * 2 * Math.PI) / size;
      const spread = size === 1 ? 0 : size === 2 ? 26 : 32;
      const cluster = { x: gc.x + Math.cos(a) * spread, y: gc.y + Math.sin(a) * spread };
      return { grid, cluster, angle: -Math.PI / 2 + (i * 2 * Math.PI) / n, radius };
    });
  }, [people, center]);

  useEffect(() => {
    clock.set(
      withDelay(
        120,
        withTiming(T.list, { duration: T.list, easing: Easing.linear }, (finished) => {
          if (finished) scheduleOnRN(onDone);
        }),
      ),
    );
    listOpacity.set(withDelay(120 + LIST_FADE[0], withTiming(1, { duration: LIST_FADE[1] - LIST_FADE[0] })));
  }, [clock, listOpacity, onDone]);

  return (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {people.map((p, i) => (
        <Flyer key={p.id} person={p} index={i} clock={clock} center={center} target={targets[i] ?? center} {...plan[i]} />
      ))}
    </View>
  );
}

function Flyer({
  person,
  index,
  clock,
  center,
  target,
  grid,
  cluster,
  angle,
  radius,
}: {
  person: Person;
  index: number;
  clock: SharedValue<number>;
  center: Point;
  target: Point;
  grid: Point;
  cluster: Point;
  angle: number;
  radius: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = clock.value;
    const p = (from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
    const mix = (a: number, b: number, e: number) => a + (b - a) * e;
    // L'anello gira per tutto il tempo in cui esiste, anche mentre si scioglie.
    const spin = angle + Math.max(0, t - T.center) * 0.0011;
    const ring = { x: center.x + Math.cos(spin) * radius, y: center.y + Math.sin(spin) * radius };

    let x = grid.x;
    let y = grid.y;
    let scale = expo(p(index * 50, T.grid - 60 + index * 20));
    if (t >= T.grid && t < T.cluster) {
      const e = bold(p(T.grid, T.cluster));
      x = mix(grid.x, cluster.x, e);
      y = mix(grid.y, cluster.y, e);
    } else if (t >= T.cluster && t < T.center) {
      const e = bold(p(T.cluster, T.center));
      // Verso il centro con un piccolo giro, come un vortice.
      const twist = e * 0.9;
      const dx = mix(cluster.x - center.x, 0, e);
      const dy = mix(cluster.y - center.y, 0, e);
      x = center.x + dx * Math.cos(twist) - dy * Math.sin(twist);
      y = center.y + dx * Math.sin(twist) + dy * Math.cos(twist);
      scale = mix(1, 0.15, e);
    } else if (t >= T.center && t < T.ring) {
      const e = back(p(T.center, T.ring));
      x = mix(center.x, ring.x, e);
      y = mix(center.y, ring.y, e);
      scale = mix(0.15, 1, e);
    } else if (t >= T.ring) {
      const e = expo(p(T.ring + index * 40, Math.min(T.list - 220, T.list - 340 + index * 30)));
      x = mix(ring.x, target.x, e);
      y = mix(ring.y, target.y, e);
      scale = mix(1, LIST_AVATAR / SIZE, e);
    }
    const fade = interpolate(t, [T.list - 160, T.list], [1, 0], 'clamp');
    return { opacity: fade, transform: [{ translateX: x - HALO / 2 }, { translateY: y - HALO / 2 }, { scale }] };
  });

  const halo = useAnimatedStyle(() => ({
    opacity: interpolate(clock.value, [T.grid, T.grid + 350, T.ring, T.ring + 300], [0, 1, 1, 0], 'clamp'),
  }));

  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: HALO, height: HALO, alignItems: 'center', justifyContent: 'center' }, style]}>
      {/* Alone pieno nel colore dell'amico (niente sfocature, DESIGN §10): i grappoli si leggono come macchie. */}
      <Animated.View style={[{ position: 'absolute', width: HALO, height: HALO, borderRadius: HALO / 2, backgroundColor: person.color + '33' }, halo]} />
      <FriendAvatar person={person} size={SIZE} />
    </Animated.View>
  );
}
