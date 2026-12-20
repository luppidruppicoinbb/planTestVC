import { Graph } from './graph';
import { embedBiconnected, isPlanar } from './planarity';

export type Point = [number, number];

export interface PlanarDrawing {
  pos: Point[]; // index = vertex
  /** edges added only to make the drawing well-behaved; the UI should not draw them */
  dummy: [number, number][];
}

/**
 * Straight-line planar drawing of a planar graph.
 *
 * 1. Per connected component, add dummy edges until it is biconnected (each candidate edge is
 *    accepted only if the graph stays planar), so that every face is a simple cycle.
 * 2. Embed with DMP (faces).
 * 3. Tutte's barycentric method: the largest face is pinned to a regular polygon and every
 *    other vertex sits at the average of its neighbours. To avoid the degeneracies that
 *    Tutte's method has on graphs that are not 3-connected, every inner face is first
 *    "stellated" (a helper vertex joined to all vertices of the face).
 *    The helper vertices are dropped after solving.
 */
export function drawPlanar(g: Graph): PlanarDrawing {
  const pos: Point[] = new Array(g.n);
  const dummy: [number, number][] = [];
  const comps = g.components();

  const drawings = comps.map((comp) => drawComponent(g, comp));
  const cols = Math.ceil(Math.sqrt(comps.length));
  const cell = 2.6;
  drawings.forEach((d, i) => {
    const ox = (i % cols) * cell;
    const oy = Math.floor(i / cols) * cell;
    for (const [v, p] of d.pos) pos[v] = [p[0] + ox, p[1] + oy];
    dummy.push(...d.dummy);
  });
  return { pos, dummy };
}

function drawComponent(g: Graph, comp: number[]): { pos: Map<number, Point>; dummy: [number, number][] } {
  const out = new Map<number, Point>();
  if (comp.length === 1) {
    out.set(comp[0], [0, 0]);
    return { pos: out, dummy: [] };
  }
  if (comp.length === 2) {
    out.set(comp[0], [-0.8, 0]);
    out.set(comp[1], [0.8, 0]);
    return { pos: out, dummy: [] };
  }

  const { graph: sub, toOld } = g.induced(comp);
  const work = sub.clone();
  const dummyLocal: [number, number][] = [];

  // --- make biconnected by adding planarity-preserving dummy edges ---
  for (;;) {
    const { blocks, cutVertices } = work.blocks();
    if (blocks.length === 1 && blocks[0].length === work.n) break;
    const c = cutVertices.values().next().value as number;
    const around = blocks.filter((b) => b.includes(c));
    const side = (b: number[]) => b.filter((x) => x !== c && work.hasEdge(c, x));
    const n1 = side(around[0]);
    const n2 = side(around[1]);
    let added = false;
    search: for (const a of n1) {
      for (const b of n2) {
        work.addEdge(a, b);
        if (isPlanar(work)) {
          dummyLocal.push([a, b]);
          added = true;
          break search;
        }
        work.removeEdge(a, b);
      }
    }
    if (!added) throw new Error('could not biconnect component (is the graph planar?)');
  }

  const faces = embedBiconnected(work);
  if (!faces) throw new Error('drawPlanar called on a nonplanar graph');

  const k = work.n;
  let outer = 0;
  faces.forEach((f, i) => {
    if (f.length > faces[outer].length) outer = i;
  });

  // --- build augmented graph: originals 0..k-1, one helper per inner face ---
  const N = k + faces.length;
  const nbrs: number[][] = Array.from({ length: N }, () => []);
  for (const [u, v] of work.edges()) {
    nbrs[u].push(v);
    nbrs[v].push(u);
  }
  faces.forEach((f, i) => {
    if (i === outer) return;
    for (const v of f) {
      nbrs[k + i].push(v);
      nbrs[v].push(k + i);
    }
  });

  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const fixed = new Array(N).fill(false);
  const of = faces[outer];
  of.forEach((v, i) => {
    const t = (2 * Math.PI * i) / of.length - Math.PI / 2;
    px[v] = Math.cos(t);
    py[v] = Math.sin(t);
    fixed[v] = true;
  });

  const free: number[] = [];
  const fidx = new Int32Array(N).fill(-1);
  for (let v = 0; v < N; v++) {
    if (v >= k && v - k === outer) continue; // unused helper
    if (!fixed[v]) {
      fidx[v] = free.length;
      free.push(v);
    }
  }
  const F = free.length;
  const bx = new Float64Array(F);
  const by = new Float64Array(F);
  free.forEach((v, i) => {
    for (const w of nbrs[v]) {
      if (fixed[w]) {
        bx[i] += px[w];
        by[i] += py[w];
      }
    }
  });
  const mul = (x: Float64Array, y: Float64Array) => {
    for (let i = 0; i < F; i++) {
      const v = free[i];
      let s = nbrs[v].length * x[i];
      for (const w of nbrs[v]) if (fidx[w] >= 0) s -= x[fidx[w]];
      y[i] = s;
    }
  };
  const solve = (b: Float64Array): Float64Array => {
    // conjugate gradients on the (symmetric positive definite) Dirichlet Laplacian
    const x = new Float64Array(F);
    const r = Float64Array.from(b);
    const p = Float64Array.from(r);
    const Ap = new Float64Array(F);
    let rs = 0;
    for (let i = 0; i < F; i++) rs += r[i] * r[i];
    const tol = 1e-22 * Math.max(1, rs);
    for (let it = 0; it < 20 * F + 100 && rs > tol; it++) {
      mul(p, Ap);
      let pAp = 0;
      for (let i = 0; i < F; i++) pAp += p[i] * Ap[i];
      const alpha = rs / pAp;
      let rsNew = 0;
      for (let i = 0; i < F; i++) {
        x[i] += alpha * p[i];
        r[i] -= alpha * Ap[i];
        rsNew += r[i] * r[i];
      }
      const beta = rsNew / rs;
      for (let i = 0; i < F; i++) p[i] = r[i] + beta * p[i];
      rs = rsNew;
    }
    return x;
  };
  if (F > 0) {
    const sx = solve(bx);
    const sy = solve(by);
    free.forEach((v, i) => {
      px[v] = sx[i];
      py[v] = sy[i];
    });
  }

  for (let v = 0; v < k; v++) out.set(toOld[v], [px[v], py[v]]);
  return { pos: out, dummy: dummyLocal.map(([a, b]) => [toOld[a], toOld[b]] as [number, number]) };
}

// ---------------------------------------------------------------- drawing checks

function orient(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Number of properly crossing edge pairs (edges sharing an endpoint are ignored). */
export function countCrossings(edges: [number, number][], pos: Point[]): number {
  let c = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const [a, b] = edges[i];
      const [p, q] = edges[j];
      if (a === p || a === q || b === p || b === q) continue;
      const d1 = orient(pos[a], pos[b], pos[p]);
      const d2 = orient(pos[a], pos[b], pos[q]);
      const d3 = orient(pos[p], pos[q], pos[a]);
      const d4 = orient(pos[p], pos[q], pos[b]);
      if (d1 * d2 < 0 && d3 * d4 < 0) c++;
    }
  }
  return c;
}

/** Smallest distance between two distinct vertices (to detect collapsed drawings). */
export function minVertexDistance(pos: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      best = Math.min(best, Math.hypot(pos[i][0] - pos[j][0], pos[i][1] - pos[j][1]));
    }
  }
  return best;
}
