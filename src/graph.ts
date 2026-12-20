/** Simple undirected graph on vertices 0..n-1 (no loops, no multi-edges). */
export class Graph {
  readonly adj: Set<number>[];

  constructor(public readonly n: number) {
    this.adj = Array.from({ length: n }, () => new Set<number>());
  }

  addEdge(u: number, v: number): boolean {
    if (u === v || this.adj[u].has(v)) return false;
    this.adj[u].add(v);
    this.adj[v].add(u);
    return true;
  }

  removeEdge(u: number, v: number): void {
    this.adj[u].delete(v);
    this.adj[v].delete(u);
  }

  hasEdge(u: number, v: number): boolean {
    return this.adj[u].has(v);
  }

  degree(v: number): number {
    return this.adj[v].size;
  }

  edges(): [number, number][] {
    const out: [number, number][] = [];
    for (let u = 0; u < this.n; u++) {
      for (const v of this.adj[u]) if (u < v) out.push([u, v]);
    }
    return out;
  }

  get m(): number {
    let s = 0;
    for (const a of this.adj) s += a.size;
    return s / 2;
  }

  clone(): Graph {
    const g = new Graph(this.n);
    for (const [u, v] of this.edges()) g.addEdge(u, v);
    return g;
  }

  /** Subgraph induced by `vertices`; returns it with the map new index -> old index. */
  induced(vertices: number[]): { graph: Graph; toOld: number[] } {
    const idx = new Map<number, number>();
    vertices.forEach((v, i) => idx.set(v, i));
    const g = new Graph(vertices.length);
    for (const v of vertices) {
      for (const w of this.adj[v]) {
        const j = idx.get(w);
        if (j !== undefined && idx.get(v)! < j) g.addEdge(idx.get(v)!, j);
      }
    }
    return { graph: g, toOld: vertices.slice() };
  }

  /** Connected components as vertex lists. */
  components(): number[][] {
    const seen = new Array(this.n).fill(false);
    const comps: number[][] = [];
    for (let s = 0; s < this.n; s++) {
      if (seen[s]) continue;
      const comp: number[] = [];
      const stack = [s];
      seen[s] = true;
      while (stack.length) {
        const u = stack.pop()!;
        comp.push(u);
        for (const w of this.adj[u]) {
          if (!seen[w]) {
            seen[w] = true;
            stack.push(w);
          }
        }
      }
      comps.push(comp);
    }
    return comps;
  }

  /**
   * Biconnected components (blocks) as vertex lists, plus articulation points.
   * Iterative Tarjan; isolated vertices form no block.
   */
  blocks(): { blocks: number[][]; cutVertices: Set<number> } {
    const n = this.n;
    const disc = new Array(n).fill(-1);
    const low = new Array(n).fill(0);
    const parent = new Array(n).fill(-1);
    const blocks: number[][] = [];
    const cut = new Set<number>();
    let time = 0;
    const edgeStack: [number, number][] = [];

    for (let root = 0; root < n; root++) {
      if (disc[root] !== -1) continue;
      let rootChildren = 0;
      disc[root] = low[root] = time++;
      const stack: { v: number; it: Iterator<number> }[] = [
        { v: root, it: this.adj[root][Symbol.iterator]() },
      ];
      while (stack.length) {
        const top = stack[stack.length - 1];
        const v = top.v;
        const nx = top.it.next();
        if (!nx.done) {
          const w = nx.value;
          if (disc[w] === -1) {
            parent[w] = v;
            disc[w] = low[w] = time++;
            edgeStack.push([v, w]);
            if (v === root) rootChildren++;
            stack.push({ v: w, it: this.adj[w][Symbol.iterator]() });
          } else if (w !== parent[v] && disc[w] < disc[v]) {
            edgeStack.push([v, w]);
            low[v] = Math.min(low[v], disc[w]);
          }
        } else {
          stack.pop();
          const p = parent[v];
          if (p !== -1) {
            low[p] = Math.min(low[p], low[v]);
            if (low[v] >= disc[p]) {
              if (p !== root) cut.add(p);
              const vs = new Set<number>();
              while (edgeStack.length) {
                const e = edgeStack.pop()!;
                vs.add(e[0]);
                vs.add(e[1]);
                if (e[0] === p && e[1] === v) break;
              }
              blocks.push([...vs]);
            }
          }
        }
      }
      if (rootChildren > 1) cut.add(root);
    }
    return { blocks, cutVertices: cut };
  }
}

/**
 * Parse an edge list. Accepted separators: whitespace, comma, dash, "--", "->".
 * One edge per line ("a b", "a-b", "a,b"); a line with a single token adds an isolated vertex.
 * Vertex names can be any non-space strings; they are numbered in order of appearance.
 */
export function parseEdgeList(text: string): { graph: Graph; names: string[]; error?: string } {
  const names: string[] = [];
  const id = new Map<string, number>();
  const intern = (s: string): number => {
    let i = id.get(s);
    if (i === undefined) {
      i = names.length;
      id.set(s, i);
      names.push(s);
    }
    return i;
  };
  const edges: [number, number][] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/[#%].*$/, '').trim();
    if (!line) continue;
    const tokens = line.split(/\s*(?:--|->|[-,;\s])\s*/).filter(Boolean);
    if (tokens.length === 1) intern(tokens[0]);
    else if (tokens.length === 2) edges.push([intern(tokens[0]), intern(tokens[1])]);
    else {
      return { graph: new Graph(0), names: [], error: `Cannot parse line: "${raw.trim()}"` };
    }
  }
  const g = new Graph(names.length);
  for (const [u, v] of edges) g.addEdge(u, v);
  return { graph: g, names };
}
