import { Graph } from './graph';
import { embedBiconnected, isPlanar } from './planarity';

export interface PlanarSplit {
  /** a maximal planar subgraph of the input (same vertex set) */
  planar: Graph;
  /** the edges that were left out; adding any one of them to `planar` makes it nonplanar */
  extra: [number, number][];
}

/**
 * Maximal planar subgraph of an arbitrary graph.
 *
 * - Every block (biconnected component) is handled on its own: planar blocks are kept whole,
 *   so the planar part of the graph never has to be searched.
 * - In a nonplanar block we keep a spanning tree of the most local edges (shortest cycles) (always planar), then
 *   add the remaining edges greedily, edges on the shortest cycles first. Edges are inserted in batches: if a whole batch
 *   keeps the graph planar it is accepted with a single test, otherwise the batch is split in half.
 *   That needs about k·log m planarity tests when k edges end up rejected.
 *
 * Because an edge is only rejected when it is nonplanar together with edges that stay in the
 * result, the result is maximal: re-adding any rejected edge destroys planarity.
 */
export function maximalPlanarSubgraph(g: Graph): PlanarSplit {
  const planar = new Graph(g.n);
  const extra: [number, number][] = [];
  const { blocks } = g.blocks();
  for (const vs of blocks) {
    const { graph: sub, toOld } = g.induced(vs);
    if (sub.n < 3 || embedBiconnected(sub) !== null) {
      for (const [u, v] of sub.edges()) planar.addEdge(toOld[u], toOld[v]);
      continue;
    }
    const part = greedyBlock(sub);
    for (const [u, v] of part.planar.edges()) planar.addEdge(toOld[u], toOld[v]);
    for (const [u, v] of part.extra) extra.push([toOld[u], toOld[v]]);
  }
  return { planar, extra };
}

function greedyBlock(g: Graph): PlanarSplit {
  const n = g.n;

  // How "local" is an edge? Length of the shortest cycle through it (searched up to CAP).
  // Short cycles = edge belongs to the dense, locally planar structure; an edge that only lies
  // on long cycles (a shortcut between far-apart vertices) is the typical cause of nonplanarity.
  const CAP = 10;
  const stamp = new Int32Array(n);
  const dist = new Int32Array(n);
  let cur = 0;
  const cycleThrough = (u: number, v: number): number => {
    cur++;
    stamp[u] = cur;
    dist[u] = 0;
    const q = [u];
    for (let qi = 0; qi < q.length; qi++) {
      const x = q[qi];
      if (dist[x] >= CAP - 1) break;
      for (const y of g.adj[x]) {
        if (x === u && y === v) continue; // do not use the edge itself
        if (stamp[y] === cur) continue;
        stamp[y] = cur;
        dist[y] = dist[x] + 1;
        if (y === v) return dist[y] + 1;
        q.push(y);
      }
    }
    return 99;
  };
  const common = (u: number, v: number) => {
    let c = 0;
    const [a, b] = g.adj[u].size <= g.adj[v].size ? [g.adj[u], g.adj[v]] : [g.adj[v], g.adj[u]];
    for (const x of a) if (b.has(x)) c++;
    return c;
  };

  // Insertion order matters for quality (the result is maximal, not maximum): short cycles first,
  // then edges with many common neighbours.
  const sorted = g
    .edges()
    .map((e) => ({ e, cyc: cycleThrough(e[0], e[1]), tri: common(e[0], e[1]) }))
    .sort((x, y) => x.cyc - y.cyc || y.tri - x.tri)
    .map((x) => x.e);

  // Spanning tree in that order (Kruskal): always planar, so it needs no test.
  const uf = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (uf[x] !== x) {
      uf[x] = uf[uf[x]];
      x = uf[x];
    }
    return x;
  };
  const planar = new Graph(n);
  const rest: [number, number][] = [];
  for (const [a, b] of sorted) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      uf[ra] = rb;
      planar.addEdge(a, b);
    } else rest.push([a, b]);
  }

  const extra: [number, number][] = [];
  const tryBatch = (batch: [number, number][]) => {
    if (batch.length === 0) return;
    for (const [a, b] of batch) planar.addEdge(a, b);
    if (isPlanar(planar)) return;
    for (const [a, b] of batch) planar.removeEdge(a, b);
    if (batch.length === 1) {
      extra.push(batch[0]);
      return;
    }
    const mid = batch.length >> 1;
    tryBatch(batch.slice(0, mid));
    tryBatch(batch.slice(mid));
  };
  tryBatch(rest);
  return { planar, extra };
}
