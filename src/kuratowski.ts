import { Graph } from './graph';
import { isPlanar, testPlanarity } from './planarity';

export interface KuratowskiResult {
  /** edges of the Kuratowski subgraph (a subdivision of K5 or K3,3), original indices */
  edges: [number, number][];
  vertices: number[];
  /** the 5 or 6 branch vertices */
  branch: number[];
  type: 'K5' | 'K3,3';
}

/**
 * Extract a Kuratowski subgraph from a nonplanar graph.
 *
 * Method: restrict to a nonplanar block, then delete edges one at a time, keeping a deletion
 * whenever the graph stays nonplanar. The edge set that survives is minimal nonplanar, which
 * by Kuratowski's theorem is a subdivision of K5 or K3,3.
 * Costs O(m) planarity tests — simple and obviously correct, fast enough for a prototype.
 * (OGDF/Boyer–Myrvold find it in linear time; this is the natural thing to swap later.)
 */
export function findKuratowski(g: Graph): KuratowskiResult | null {
  const res = testPlanarity(g);
  if (res.planar) return null;

  const { graph: h, toOld } = g.induced(res.badBlock);
  const edges = h.edges();
  // Try removing high-degree-endpoint edges first: tends to prune quickly.
  edges.sort((a, b) => h.degree(b[0]) + h.degree(b[1]) - (h.degree(a[0]) + h.degree(a[1])));

  const work = h.clone();
  for (const [u, v] of edges) {
    work.removeEdge(u, v);
    if (isPlanar(work)) work.addEdge(u, v); // needed for nonplanarity
  }

  const kept = work.edges();
  const verts = new Set<number>();
  for (const [u, v] of kept) {
    verts.add(u);
    verts.add(v);
  }
  const branch = [...verts].filter((v) => work.degree(v) >= 3);
  const type: 'K5' | 'K3,3' = branch.length === 5 ? 'K5' : 'K3,3';
  return {
    edges: kept.map(([u, v]) => [toOld[u], toOld[v]] as [number, number]),
    vertices: [...verts].map((v) => toOld[v]),
    branch: branch.map((v) => toOld[v]),
    type,
  };
}

/** Independent check: suppress degree-2 vertices and compare with K5 / K3,3. */
export function verifyKuratowski(k: KuratowskiResult): boolean {
  const idx = new Map<number, number>();
  k.vertices.forEach((v, i) => idx.set(v, i));
  const g = new Graph(k.vertices.length);
  for (const [u, v] of k.edges) g.addEdge(idx.get(u)!, idx.get(v)!);

  // suppress degree-2 vertices by contracting one incident edge
  const adj = g.adj.map((s) => new Set(s));
  const alive = new Set<number>(adj.keys());
  let changed = true;
  while (changed) {
    changed = false;
    for (const v of [...alive]) {
      if (adj[v].size !== 2) continue;
      const [a, b] = [...adj[v]];
      if (adj[a].has(b)) return false; // would create a multi-edge: not a subdivision of a simple graph
      adj[a].delete(v);
      adj[b].delete(v);
      adj[a].add(b);
      adj[b].add(a);
      adj[v].clear();
      alive.delete(v);
      changed = true;
    }
  }
  const deg = [...alive].map((v) => adj[v].size);
  if (alive.size === 5) return deg.every((d) => d === 4);
  if (alive.size === 6) {
    if (!deg.every((d) => d === 3)) return false;
    // bipartite 3+3 check via 2-colouring
    const vs = [...alive];
    const colour = new Map<number, number>([[vs[0], 0]]);
    const q = [vs[0]];
    while (q.length) {
      const x = q.pop()!;
      for (const y of adj[x]) {
        if (!colour.has(y)) {
          colour.set(y, 1 - colour.get(x)!);
          q.push(y);
        } else if (colour.get(y) === colour.get(x)) return false;
      }
    }
    return colour.size === 6;
  }
  return false;
}
