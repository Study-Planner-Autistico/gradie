import type { Pt } from '../../state/whiteboard';

/**
 * Forme veloci (dec. 247): un tratto di penna, matita o evidenziatore tenuto fermo alla fine
 * per HOLD_MS si riconosce e diventa una forma pulita, con la posizione, la misura e la rotazione del disegno.
 * La forma resta un tratto dello stesso strumento: stessi colore, spessore, stile e (sulla Pencil) pressione media.
 */
export type QuickShapeKind = 'line' | 'circle' | 'ellipse' | 'triangle' | 'square' | 'rectangle' | 'pentagon' | 'hexagon' | 'heptagon' | 'octagon' | 'nonagon' | 'decagon';
/** `pivot`: punto fermo quando, tenendo ancora premuto, si ruota o si ingrandisce la forma (inizio della linea, centro delle altre). */
export type QuickShape = { kind: QuickShapeKind; points: Pt[]; pivot: Pt };

/** Tempo da tenere fermo a fine tratto. */
export const HOLD_MS = 2000;
/** Movimento (punti dello schermo) entro cui la penna si considera ferma. */
export const HOLD_TOLERANCE = 6;

const BY_SIDES: Record<number, QuickShapeKind> = { 3: 'triangle', 4: 'rectangle', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 9: 'nonagon', 10: 'decagon' };
const deg = Math.PI / 180;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function length(pts: Pt[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/** `m` punti equidistanti lungo il percorso (chiuso: si torna al primo punto). */
function resample(pts: Pt[], m: number, closed: boolean): Pt[] {
  const path = closed ? [...pts, pts[0]] : pts;
  const step = length(path) / (closed ? m : m - 1);
  const out: Pt[] = [{ x: path[0].x, y: path[0].y }];
  let carry = 0;
  for (let i = 1; i < path.length && out.length < m; i++) {
    let a = path[i - 1];
    const b = path[i];
    let seg = dist(a, b);
    while (carry + seg >= step && out.length < m) {
      const t = (step - carry) / seg;
      a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      out.push(a);
      seg = dist(a, b);
      carry = 0;
    }
    carry += seg;
  }
  while (out.length < m) out.push({ ...path[path.length - 1] });
  return out;
}

/** Distanza di p dal segmento ab. */
function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Retta che passa meglio tra i punti (asse principale): punto e direzione. */
function fitLine(pts: Pt[]) {
  const c = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    sxx += (p.x - c.x) ** 2;
    syy += (p.y - c.y) ** 2;
    sxy += (p.x - c.x) * (p.y - c.y);
  }
  const a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { c, d: { x: Math.cos(a), y: Math.sin(a) } };
}

function intersect(l1: ReturnType<typeof fitLine>, l2: ReturnType<typeof fitLine>): Pt | null {
  const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x;
  if (Math.abs(den) < Math.sin(12 * deg)) return null;
  const t = ((l2.c.x - l1.c.x) * l2.d.y - (l2.c.y - l1.c.y) * l2.d.x) / den;
  return { x: l1.c.x + t * l1.d.x, y: l1.c.y + t * l1.d.y };
}

/** Angolo vicino a un multiplo di `unit` (entro `tol`): diventa esatto, come i tratti dritti. */
function snapAngle(a: number, unit: number, offset: number, tol: number) {
  const k = Math.round((a - offset) / unit);
  const s = offset + k * unit;
  return Math.abs(a - s) <= tol ? s : a;
}

/** Percorso chiuso a spigoli vivi: ogni vertice è ripetuto (le curve tra punti medi lo lasciano appuntito), lati riempiti di punti per gomma e selezione. */
function polygonPath(v: Pt[], step: number): Pt[] {
  const n = v.length;
  const lerp = (a: Pt, b: Pt, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const out: Pt[] = [lerp(v[0], v[1], 0.5)];
  const walk = (to: Pt) => {
    const from = out[out.length - 1];
    const k = Math.max(1, Math.ceil(dist(from, to) / step));
    for (let j = 1; j < k; j++) out.push(lerp(from, to, j / k));
  };
  for (let i = 1; i <= n; i++) {
    walk(v[i % n]);
    out.push({ ...v[i % n] }, { ...v[i % n] });
  }
  // Si chiude poco oltre il punto di partenza, a metà di un lato: inizio e fine non coincidono (un tratto chiuso su sé stesso sarebbe un puntino).
  walk(lerp(v[0], v[1], 0.53));
  out.push(lerp(v[0], v[1], 0.53));
  return out;
}

function regular(n: number, c: Pt, r: number, phase: number): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos(phase + (i * 2 * Math.PI) / n), y: c.y + r * Math.sin(phase + (i * 2 * Math.PI) / n) }));
}

/** Riconosce il tratto: linea, cerchio o ellisse, poligono da 3 a 10 lati. Null se non somiglia a nessuna forma. */
export function recognizeShape(raw: Pt[]): QuickShape | null {
  const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 0.01);
  if (pts.length < 4) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (diag < 16) return null;
  // Il tremolio della penna tenuta ferma alla fine non conta.
  const end = pts[pts.length - 1];
  let last = pts.length - 1;
  while (last > 1 && dist(pts[last - 1], end) < diag * 0.03) last--;
  const path = [...pts.slice(0, last), end];
  const withP = raw.filter((p) => p.p !== undefined);
  const p = withP.length ? withP.reduce((s, q) => s + (q.p ?? 0), 0) / withP.length : undefined;
  const style = (q: Pt): Pt => (p === undefined ? { x: q.x, y: q.y } : { x: q.x, y: q.y, p });
  const L = length(path);
  const step = Math.max(3, L / 240);

  // Linea: estremi lontani e tutti i punti vicini alla corda.
  const a = path[0];
  const b = path[path.length - 1];
  const chord = dist(a, b);
  if (chord > 0.8 * L && Math.max(...path.map((q) => segDist(q, a, b))) < Math.max(4, chord * 0.07)) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ang = snapAngle(Math.atan2(b.y - a.y, b.x - a.x), Math.PI / 2, 0, 3 * deg);
    const h = chord / 2;
    const s = { x: mid.x - h * Math.cos(ang), y: mid.y - h * Math.sin(ang) };
    const k = Math.max(2, Math.ceil(chord / step));
    return {
      kind: 'line',
      pivot: s,
      points: Array.from({ length: k + 1 }, (_, i) => style({ x: s.x + ((2 * h * i) / k) * Math.cos(ang), y: s.y + ((2 * h * i) / k) * Math.sin(ang) })),
    };
  }

  // Forma chiusa: se il tratto ripassa vicino all'inizio, si taglia lì (chi chiude la forma va spesso un po' oltre).
  let closeAt = path.length - 1;
  let gap = dist(path[closeAt], a);
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    run += dist(path[i - 1], path[i]);
    if (run < L * 0.6) continue;
    const d = dist(path[i], a);
    if (d < gap) {
      gap = d;
      closeAt = i;
    }
  }
  const loop = path.slice(0, closeAt + 1);
  const perim = length(loop) + gap;
  if (gap > perim * 0.22) return null;

  const M = 192;
  const q = resample(loop, M, true);
  const c = { x: q.reduce((s, r) => s + r.x, 0) / M, y: q.reduce((s, r) => s + r.y, 0) / M };
  const scale = q.reduce((s, r) => s + dist(r, c), 0) / M;
  if (scale < 8) return null;

  // Ellisse sugli assi principali, con l'estensione del disegno.
  const axis = fitLine(q);
  const phi = Math.atan2(axis.d.y, axis.d.x);
  const us = q.map((r) => (r.x - c.x) * Math.cos(phi) + (r.y - c.y) * Math.sin(phi));
  const vs = q.map((r) => -(r.x - c.x) * Math.sin(phi) + (r.y - c.y) * Math.cos(phi));
  const u0 = (Math.max(...us) + Math.min(...us)) / 2;
  const v0 = (Math.max(...vs) + Math.min(...vs)) / 2;
  let ea = (Math.max(...us) - Math.min(...us)) / 2;
  let eb = (Math.max(...vs) - Math.min(...vs)) / 2;
  // L'estensione prende i punti più esterni: il contorno passa in mezzo al tremolio.
  const rhoMean = us.reduce((s, u, i) => s + Math.hypot((u - u0) / ea, (vs[i] - v0) / eb), 0) / M;
  ea *= rhoMean;
  eb *= rhoMean;
  const ec = { x: c.x + u0 * Math.cos(phi) - v0 * Math.sin(phi), y: c.y + u0 * Math.sin(phi) + v0 * Math.cos(phi) };
  const ellErr =
    us.reduce((s, u, i) => {
      const du = u - u0;
      const dv = vs[i] - v0;
      const rho = Math.hypot(du / ea, dv / eb) || 1;
      return s + (Math.abs(rho - 1) * Math.hypot(du, dv)) / rho;
    }, 0) /
    M /
    scale;

  // Ogni forma candidata si adatta al disegno; vince quella con i punti più vicini al contorno.
  const outlineErr = (v: Pt[]) => {
    let s = 0;
    for (const r of q) {
      let m = Infinity;
      for (let k = 0; k < v.length; k++) m = Math.min(m, segDist(r, v[k], v[(k + 1) % v.length]));
      s += m;
    }
    return s / M / scale;
  };
  type Cand = { kind: QuickShapeKind; v: Pt[]; err: number };
  const cands: Cand[] = [];

  // Rettangolo: l'orientamento in cui i punti stanno più vicini ai lati; ogni lato passa in mezzo ai punti che gli sono più vicini.
  let rect: Cand | null = null;
  for (let d = 0; d < 90; d += 1.5) {
    const cs = Math.cos(d * deg);
    const sn = Math.sin(d * deg);
    const u = q.map((r) => (r.x - c.x) * cs + (r.y - c.y) * sn);
    const w = q.map((r) => -(r.x - c.x) * sn + (r.y - c.y) * cs);
    const ext = [Math.min(...u), Math.max(...u), Math.min(...w), Math.max(...w)];
    const sum = [0, 0, 0, 0];
    const cnt = [0, 0, 0, 0];
    u.forEach((x, i) => {
      const y = w[i];
      const ds = [x - ext[0], ext[1] - x, y - ext[2], ext[3] - y];
      const k = ds.indexOf(Math.min(...ds));
      sum[k] += k < 2 ? x : y;
      cnt[k]++;
    });
    const e = ext.map((x, k) => (cnt[k] ? sum[k] / cnt[k] : x));
    const at = (x: number, y: number) => ({ x: c.x + x * cs - y * sn, y: c.y + x * sn + y * cs });
    const v = [at(e[0], e[2]), at(e[1], e[2]), at(e[1], e[3]), at(e[0], e[3])];
    const err = outlineErr(v);
    if (!rect || err < rect.err) rect = { kind: 'rectangle', v, err };
  }
  if (rect) cands.push(rect);

  // Triangolo qualsiasi: i tre punti più lontani tra loro, poi ogni lato è la retta che passa meglio tra i suoi punti.
  const iA = q.reduce((bi, r, i) => (dist(r, c) > dist(q[bi], c) ? i : bi), 0);
  const iB = q.reduce((bi, r, i) => (dist(r, q[iA]) > dist(q[bi], q[iA]) ? i : bi), 0);
  const area = (r: Pt) => Math.abs((q[iB].x - q[iA].x) * (r.y - q[iA].y) - (q[iB].y - q[iA].y) * (r.x - q[iA].x));
  const iC = q.reduce((bi, r, i) => (area(r) > area(q[bi]) ? i : bi), 0);
  const tri = [iA, iB, iC].sort((x, y) => x - y);
  if (new Set(tri).size === 3) {
    const lines = tri.map((ci, k) => {
      const span = (tri[(k + 1) % 3] - ci + M) % M;
      const side: Pt[] = [];
      for (let j = Math.round(span * 0.2); j <= Math.round(span * 0.8); j++) side.push(q[(ci + j) % M]);
      return side.length >= 2 ? fitLine(side) : null;
    });
    const v = tri.map((ci, k) => {
      const l1 = lines[(k + 2) % 3];
      const l2 = lines[k];
      return (l1 && l2 && intersect(l1, l2)) || q[ci];
    });
    cands.push({ kind: 'triangle', v, err: outlineErr(v) });
  }

  // Poligoni regolari: per ogni numero di lati, la rotazione e il raggio che seguono meglio il disegno.
  for (const n of [3, 5, 6, 7, 8, 9, 10]) {
    const unit = (2 * Math.PI) / n;
    // Distanza media dal centro del contorno di un poligono di raggio 1: dà il raggio di partenza.
    const unitPoly = resample(regular(n, { x: 0, y: 0 }, 1, 0), 60, true);
    const r0 = scale / (unitPoly.reduce((s, r) => s + Math.hypot(r.x, r.y), 0) / 60);
    let phase = 0;
    let least = Infinity;
    for (let j = 0; j < 24; j++) {
      const e = outlineErr(regular(n, c, r0, (j / 24) * unit));
      if (e < least) {
        least = e;
        phase = (j / 24) * unit;
      }
    }
    let lo = r0 * 0.92;
    let hi = r0 * 1.08;
    for (let it = 0; it < 8; it++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (outlineErr(regular(n, c, m1, phase)) < outlineErr(regular(n, c, m2, phase))) hi = m2;
      else lo = m1;
    }
    const v = regular(n, c, (lo + hi) / 2, phase);
    cands.push({ kind: BY_SIDES[n], v, err: outlineErr(v) });
  }

  let best = cands.reduce<Cand | null>((m, x) => (!m || x.err < m.err ? x : m), null);
  // Triangolo quasi equilatero: diventa regolare.
  if (best?.kind === 'triangle' && best.v.length === 3) {
    const sides = best.v.map((x, k) => dist(x, best!.v[(k + 1) % 3]));
    if (Math.min(...sides) / Math.max(...sides) > 0.85) best = cands.find((x) => x.kind === 'triangle' && x !== best) ?? best;
  }

  // Con tanti lati un poligono somiglia a un cerchio: deve stare più vicino al disegno dell'ellisse con un margine.
  if (best && best.err < 0.07 && best.err < ellErr * (1 - 0.02 * best.v.length)) {
    const v = best.v;
    const n = v.length;
    if (best.kind === 'rectangle') {
      let w = dist(v[0], v[1]);
      let h = dist(v[1], v[2]);
      const th = snapAngle(Math.atan2(v[1].y - v[0].y, v[1].x - v[0].x), Math.PI / 2, 0, 6 * deg);
      const square = Math.min(w, h) / Math.max(w, h) > 0.86;
      if (square) w = h = (w + h) / 2;
      const vc = { x: v.reduce((s, x) => s + x.x, 0) / 4, y: v.reduce((s, x) => s + x.y, 0) / 4 };
      const at = (i: number, j: number) => ({
        x: vc.x + (i * w * Math.cos(th)) / 2 - (j * h * Math.sin(th)) / 2,
        y: vc.y + (i * w * Math.sin(th)) / 2 + (j * h * Math.cos(th)) / 2,
      });
      return { kind: square ? 'square' : 'rectangle', pivot: vc, points: polygonPath([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], step).map(style) };
    }
    // Triangolo qualsiasi: resta com'è disegnato, con i lati dritti.
    if (best === cands.find((x) => x.kind === 'triangle'))
      return { kind: 'triangle', pivot: { x: (v[0].x + v[1].x + v[2].x) / 3, y: (v[0].y + v[1].y + v[2].y) / 3 }, points: polygonPath(v, step).map(style) };
    // Poligono regolare: raddrizzato se è quasi con un lato in basso o una punta in alto.
    const vc = { x: v.reduce((s, x) => s + x.x, 0) / n, y: v.reduce((s, x) => s + x.y, 0) / n };
    const phase = snapAngle(Math.atan2(v[0].y - vc.y, v[0].x - vc.x), Math.PI / n, -Math.PI / 2, 6 * deg);
    return { kind: best.kind, pivot: vc, points: polygonPath(regular(n, vc, dist(v[0], vc), phase), step).map(style) };
  }

  if (ellErr < 0.09) {
    const round = Math.min(ea, eb) / Math.max(ea, eb) > 0.85;
    const ra = round ? (ea + eb) / 2 : ea;
    const rb = round ? ra : eb;
    const rot = round ? 0 : snapAngle(phi, Math.PI / 2, 0, 6 * deg);
    const per = Math.PI * (3 * (ra + rb) - Math.sqrt((3 * ra + rb) * (ra + 3 * rb)));
    const k = Math.max(48, Math.min(240, Math.round(per / 4)));
    // Si parte dal punto dell'ellisse vicino all'inizio del tratto e si va un po' oltre il giro (inizio e fine non coincidono).
    const start = Math.atan2(-(a.x - ec.x) * Math.sin(rot) + (a.y - ec.y) * Math.cos(rot), (a.x - ec.x) * Math.cos(rot) + (a.y - ec.y) * Math.sin(rot));
    const dir = q.reduce((s, r, i) => s + (r.x - c.x) * (q[(i + 1) % M].y - c.y) - (r.y - c.y) * (q[(i + 1) % M].x - c.x), 0) >= 0 ? 1 : -1;
    const pts2 = Array.from({ length: k + 2 }, (_, i) => {
      const t = start + (dir * (i * 2 * Math.PI)) / k;
      const ex = ra * Math.cos(t);
      const ey = rb * Math.sin(t);
      return style({ x: ec.x + ex * Math.cos(rot) - ey * Math.sin(rot), y: ec.y + ex * Math.sin(rot) + ey * Math.cos(rot) });
    });
    return { kind: round ? 'circle' : 'ellipse', pivot: ec, points: pts2 };
  }
  return null;
}

/**
 * Forma appena creata, penna ancora giù (dec. 248): rotazione e scala attorno a `pivot` che portano la penna da `from` a `to`.
 * Restituisce (a, b): il punto q diventa pivot + (a·dx − b·dy, b·dx + a·dy), con (dx, dy) = q − pivot. Gira anche sul thread dell'interfaccia.
 */
export function holdTransform(pivot: Pt, from: Pt, to: Pt): { a: number; b: number } {
  'worklet';
  const ux = from.x - pivot.x;
  const uy = from.y - pivot.y;
  const wx = to.x - pivot.x;
  const wy = to.y - pivot.y;
  const u2 = ux * ux + uy * uy;
  // Penna troppo vicina al punto fermo: rotazione e scala non sarebbero stabili.
  if (u2 < 16) return { a: 1, b: 0 };
  let a = (ux * wx + uy * wy) / u2;
  let b = (ux * wy - uy * wx) / u2;
  const k = Math.hypot(a, b);
  const kk = Math.min(10, Math.max(0.1, k));
  if (k > 0) {
    a = (a / k) * kk;
    b = (b / k) * kk;
  } else a = kk;
  return { a, b };
}

/** Applica `holdTransform` ai punti (la pressione resta quella di partenza). */
export function transformPoints(pts: Pt[], pivot: Pt, t: { a: number; b: number }): Pt[] {
  return pts.map((q) => {
    const dx = q.x - pivot.x;
    const dy = q.y - pivot.y;
    const x = pivot.x + t.a * dx - t.b * dy;
    const y = pivot.y + t.b * dx + t.a * dy;
    return q.p === undefined ? { x, y } : { x, y, p: q.p };
  });
}
