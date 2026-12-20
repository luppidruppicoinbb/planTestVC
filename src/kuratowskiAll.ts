import { Graph } from './graph';
import { embedBiconnected } from './planarity';
import { findKuratowski, type KuratowskiResult } from './kuratowski';

/**
 * Enumerate ALL Kuratowski subgraphs (edge-minimal nonplanar subgraphs, i.e. subdivisions of
 * K5 / K3,3) of a graph, one at a time.
 *
 * Idea (complete by induction): let K be one Kuratowski subgraph of H. Any other Kuratowski
 * subgraph K' of H is also edge-minimal, so K is not contained in K' and some edge e of K is
 * missing from K'. Hence K' is a Kuratowski subgraph of H - e. So
 *     all(H) = { K } ∪ ⋃_{e ∈ K} all(H - e).
 * States are memoised by the set of removed edges, and results are de-duplicated by edge set.
 *
 * A graph can have exponentially many Kuratowski subgraphs, so the search stops once `max`
 * different ones have been found (the generator's return value then says it is incomplete).
 * Each nonplanar block is searched separately (a Kuratowski subgraph is 2-connected, so it
 * always lies inside one block).
 *
 * Usage: `const it = enumerateKuratowski(g); for (let r = it.next(); !r.done; r = it.next()) use(r.value);`
 * The final `r.value` (when `r.done`) is `true` if the enumeration was complete.
 */
export function* enumerateKuratowski(g: Graph, max = 100): Generator<KuratowskiResult, boolean, void> {
  let count = 0;
  let truncated = false;

  const { blocks } = g.blocks();
  for (const vs of blocks) {
    if (vs.length < 5) continue; // too small to contain K5 or a K3,3 subdivision (needs 6)
    const { graph: sub, toOld } = g.induced(vs);
    if (embedBiconnected(sub) !== null) continue; // planar block

    const n = sub.n;
    const ek = (u: number, v: number) => (u < v ? u * n + v : v * n + u);
    const seen = new Set<string>();
    const visited = new Set<string>();

    const rec = function* (h: Graph, removed: number[]): Generator<KuratowskiResult> {
      if (truncated) return;
      const state = removed.slice().sort((a, b) => a - b).join(',');
      if (visited.has(state)) return;
      visited.add(state);

      const k = findKuratowski(h);
      if (!k) return;
      const key = k.edges.map(([a, b]) => ek(a, b)).sort((a, b) => a - b).join(',');
      if (!seen.has(key)) {
        if (count >= max) {
          truncated = true;
          return;
        }
        seen.add(key);
        count++;
        yield k;
      }
      for (const [a, b] of k.edges) {
        h.removeEdge(a, b);
        yield* rec(h, [...removed, ek(a, b)]);
        h.addEdge(a, b);
        if (truncated) return;
      }
    };

    const gen = rec(sub.clone(), []);
    for (let r = gen.next(); !r.done; r = gen.next()) {
      const k = r.value;
      yield {
        edges: k.edges.map(([a, b]) => [toOld[a], toOld[b]] as [number, number]),
        vertices: k.vertices.map((v) => toOld[v]),
        branch: k.branch.map((v) => toOld[v]),
        type: k.type,
      };
    }
    if (truncated) break;
  }
  return !truncated;
}

/** Convenience wrapper: collect everything (up to `max`). */
export function findAllKuratowski(g: Graph, max = 100): { all: KuratowskiResult[]; complete: boolean } {
  const all: KuratowskiResult[] = [];
  const it = enumerateKuratowski(g, max);
  let r = it.next();
  while (!r.done) {
    all.push(r.value);
    r = it.next();
  }
  return { all, complete: r.value };
}
