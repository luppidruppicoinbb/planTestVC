import { Graph } from './graph';

/**
 * Planarity testing with the Demoucron–Malgrange–Pertuiset (DMP) path-addition algorithm.
 *
 * DMP works on biconnected graphs: start from a cycle (two faces), repeatedly pick a fragment
 * (a "bridge" of the already-embedded part H), choose a face that contains all its attachment
 * vertices, and embed a path of the fragment into that face. If some fragment has no admissible
 * face the graph is not planar; otherwise the faces at the end form a planar embedding.
 *
 * Complexity here is O(n·m)-ish per block, which is plenty for a browser prototype.
 */

export type Face = number[]; // closed walk of vertices (a simple cycle for biconnected graphs)

const ekey = (u: number, v: number, n: number) => (u < v ? u * n + v : v * n + u);

/** Find some cycle in a biconnected graph with >= 3 vertices. */
function findCycle(g: Graph): number[] {
  const parent = new Array(g.n).fill(-1);
  const depth = new Array(g.n).fill(-1);
  const stack: { v: number; it: Iterator<number> }[] = [{ v: 0, it: g.adj[0][Symbol.iterator]() }];
  depth[0] = 0;
  while (stack.length) {
    const top = stack[stack.length - 1];
    const nx = top.it.next();
    if (nx.done) {
      stack.pop();
      continue;
    }
    const w = nx.value;
    const v = top.v;
    if (depth[w] === -1) {
      depth[w] = depth[v] + 1;
      parent[w] = v;
      stack.push({ v: w, it: g.adj[w][Symbol.iterator]() });
    } else if (w !== parent[v] && depth[w] < depth[v]) {
      const cyc = [v];
      let x = v;
      while (x !== w) {
        x = parent[x];
        cyc.push(x);
      }
      return cyc;
    }
  }
  throw new Error('graph has no cycle (not biconnected?)');
}

/**
 * Embed a biconnected graph (>= 3 vertices). Returns the list of faces
 * (each a vertex cycle; every edge lies on exactly two faces), or null if not planar.
 */
export function embedBiconnected(g: Graph): Face[] | null {
  const n = g.n;
  const m = g.m;
  if (m > 3 * n - 6) return null;

  const cyc = findCycle(g);
  const inH = new Array(n).fill(false);
  const embedded = new Set<number>();
  for (let i = 0; i < cyc.length; i++) {
    inH[cyc[i]] = true;
    embedded.add(ekey(cyc[i], cyc[(i + 1) % cyc.length], n));
  }
  let faces: Face[] = [cyc.slice(), cyc.slice().reverse()];

  interface Fragment {
    attach: number[];
    comp: number[]; // empty for a single-edge fragment
    edge?: [number, number];
  }

  while (embedded.size < m) {
    // --- build fragments of G relative to H ---
    const frags: Fragment[] = [];
    for (const [u, v] of g.edges()) {
      if (inH[u] && inH[v] && !embedded.has(ekey(u, v, n))) frags.push({ attach: [u, v], comp: [], edge: [u, v] });
    }
    const seen = new Array(n).fill(false);
    for (let s = 0; s < n; s++) {
      if (inH[s] || seen[s]) continue;
      const comp: number[] = [];
      const att = new Set<number>();
      const st = [s];
      seen[s] = true;
      while (st.length) {
        const x = st.pop()!;
        comp.push(x);
        for (const y of g.adj[x]) {
          if (inH[y]) att.add(y);
          else if (!seen[y]) {
            seen[y] = true;
            st.push(y);
          }
        }
      }
      frags.push({ attach: [...att], comp });
    }

    // --- admissible faces for every fragment ---
    const faceSets = faces.map((f) => new Set(f));
    let chosen: Fragment | null = null;
    let chosenFace = -1;
    for (const fr of frags) {
      let count = 0;
      let first = -1;
      for (let i = 0; i < faces.length; i++) {
        if (fr.attach.every((a) => faceSets[i].has(a))) {
          if (first === -1) first = i;
          count++;
        }
      }
      if (count === 0) return null; // nonplanar
      if (count === 1) {
        chosen = fr;
        chosenFace = first;
        break;
      }
      if (chosen === null) {
        chosen = fr;
        chosenFace = first;
      }
    }
    if (chosen === null) break; // should not happen while edges remain

    // --- pick a path between two distinct attachments through the fragment ---
    let path: number[];
    if (chosen.edge) {
      path = [chosen.edge[0], chosen.edge[1]];
    } else {
      const compSet = new Set(chosen.comp);
      const a = chosen.attach[0];
      let start = -1;
      for (const x of g.adj[a]) {
        if (compSet.has(x)) {
          start = x;
          break;
        }
      }
      // BFS inside the component from `start` to a vertex adjacent to an attachment != a
      const prev = new Map<number, number>([[start, -1]]);
      const queue = [start];
      let endV = -1;
      let endB = -1;
      outer: for (let qi = 0; qi < queue.length; qi++) {
        const x = queue[qi];
        for (const y of g.adj[x]) {
          if (inH[y] && y !== a) {
            endV = x;
            endB = y;
            break outer;
          }
        }
        for (const y of g.adj[x]) {
          if (compSet.has(y) && !prev.has(y)) {
            prev.set(y, x);
            queue.push(y);
          }
        }
      }
      if (endV === -1) throw new Error('fragment with a single attachment in a biconnected graph');
      const mid: number[] = [];
      for (let x = endV; x !== -1; x = prev.get(x)!) mid.push(x);
      mid.reverse();
      path = [a, ...mid, endB];
    }

    // --- embed the path into the chosen face ---
    const f = faces[chosenFace];
    const a = path[0];
    const b = path[path.length - 1];
    const ia = f.indexOf(a);
    const ib = f.indexOf(b);
    const k = f.length;
    const seg = (from: number, to: number): number[] => {
      const out: number[] = [];
      for (let i = from; ; i = (i + 1) % k) {
        out.push(f[i]);
        if (i === to) break;
      }
      return out;
    };
    const interior = path.slice(1, -1);
    const faceA = [...seg(ia, ib), ...interior.slice().reverse()];
    const faceB = [...seg(ib, ia), ...interior];
    faces = faces.filter((_, i) => i !== chosenFace);
    faces.push(faceA, faceB);

    for (const v of path) inH[v] = true;
    for (let i = 0; i + 1 < path.length; i++) embedded.add(ekey(path[i], path[i + 1], n));
  }
  return faces;
}

export interface BlockEmbedding {
  /** block vertex list in original indices */
  vertices: number[];
  /** faces in original indices */
  faces: Face[];
}

export type PlanarityResult =
  | { planar: true; blocks: BlockEmbedding[] }
  | { planar: false; badBlock: number[] };

/** Test planarity of an arbitrary graph (block by block). */
export function testPlanarity(g: Graph): PlanarityResult {
  const { blocks } = g.blocks();
  const out: BlockEmbedding[] = [];
  for (const vs of blocks) {
    if (vs.length < 3) continue; // a bridge
    const { graph, toOld } = g.induced(vs);
    const faces = embedBiconnected(graph);
    if (!faces) return { planar: false, badBlock: vs };
    out.push({ vertices: vs, faces: faces.map((f) => f.map((x) => toOld[x])) });
  }
  return { planar: true, blocks: out };
}

export function isPlanar(g: Graph): boolean {
  return testPlanarity(g).planar;
}
