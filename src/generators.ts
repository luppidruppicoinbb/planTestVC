import { Graph } from './graph';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random planar graph: random stacked triangulation on n vertices, then each edge kept with prob keep. */
export function randomPlanar(n: number, keep: number, rand: () => number): Graph {
  const g = new Graph(n);
  if (n < 3) {
    if (n === 2) g.addEdge(0, 1);
    return g;
  }
  g.addEdge(0, 1);
  g.addEdge(1, 2);
  g.addEdge(0, 2);
  const tris: [number, number, number][] = [
    [0, 1, 2],
    [0, 1, 2],
  ];
  for (let v = 3; v < n; v++) {
    const i = Math.floor(rand() * tris.length);
    const [a, b, c] = tris[i];
    g.addEdge(v, a);
    g.addEdge(v, b);
    g.addEdge(v, c);
    tris.splice(i, 1, [a, b, v], [b, c, v], [a, c, v]);
  }
  if (keep < 1) {
    for (const [u, v] of g.edges()) if (rand() > keep) g.removeEdge(u, v);
  }
  return g;
}

/** Random graph with n vertices and m edges (usually nonplanar once m > ~ 2n). */
export function randomGraph(n: number, m: number, rand: () => number): Graph {
  const g = new Graph(n);
  const maxM = (n * (n - 1)) / 2;
  m = Math.min(m, maxM);
  while (g.m < m) {
    const u = Math.floor(rand() * n);
    const v = Math.floor(rand() * n);
    g.addEdge(u, v);
  }
  return g;
}

export function toEdgeListText(g: Graph, names?: string[]): string {
  const nm = (v: number) => (names ? names[v] : String(v + 1));
  const lines = g.edges().map(([u, v]) => `${nm(u)} ${nm(v)}`);
  for (let v = 0; v < g.n; v++) if (g.degree(v) === 0) lines.push(nm(v));
  return lines.join('\n');
}

const lines = (...e: string[]) => e.join('\n');

function complete(n: number): string {
  const e: string[] = [];
  for (let i = 1; i <= n; i++) for (let j = i + 1; j <= n; j++) e.push(`${i} ${j}`);
  return e.join('\n');
}

function gridText(r: number, c: number): string {
  const e: string[] = [];
  const id = (i: number, j: number) => `${i * c + j + 1}`;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      if (j + 1 < c) e.push(`${id(i, j)} ${id(i, j + 1)}`);
      if (i + 1 < r) e.push(`${id(i, j)} ${id(i + 1, j)}`);
    }
  }
  return e.join('\n');
}

export const PRESETS: { name: string; text: string }[] = [
  { name: 'K4 (planar)', text: complete(4) },
  { name: 'K5 (nonplanar)', text: complete(5) },
  {
    name: 'K3,3 (nonplanar)',
    text: lines('a1 b1', 'a1 b2', 'a1 b3', 'a2 b1', 'a2 b2', 'a2 b3', 'a3 b1', 'a3 b2', 'a3 b3'),
  },
  {
    name: 'Petersen (nonplanar)',
    text: lines(
      '0 1', '1 2', '2 3', '3 4', '4 0',
      '0 5', '1 6', '2 7', '3 8', '4 9',
      '5 7', '7 9', '9 6', '6 8', '8 5',
    ),
  },
  {
    name: 'Cube (planar)',
    text: lines(
      '000 001', '000 010', '000 100', '001 011', '001 101', '010 011',
      '010 110', '011 111', '100 101', '100 110', '101 111', '110 111',
    ),
  },
  { name: 'Grid 4x4 (planar)', text: gridText(4, 4) },
  {
    name: 'Wheel W8 (planar)',
    text: lines('c 1', 'c 2', 'c 3', 'c 4', 'c 5', 'c 6', 'c 7', 'c 8', '1 2', '2 3', '3 4', '4 5', '5 6', '6 7', '7 8', '8 1'),
  },
  {
    name: 'K5 minus an edge (planar)',
    text: complete(5).split('\n').filter((l) => l !== '1 2').join('\n'),
  },
  {
    name: 'Tree + triangle, 2 components (planar)',
    text: lines('r a', 'r b', 'a c', 'a d', 'b e', 'x y', 'y z', 'z x'),
  },
  {
    name: 'Subdivided K3,3 + junk (nonplanar)',
    text: lines(
      'a1 m1', 'm1 b1', 'a1 b2', 'a1 b3', 'a2 b1', 'a2 m2', 'm2 b2', 'a2 b3',
      'a3 b1', 'a3 b2', 'a3 b3', 'b1 t1', 't1 t2', 't2 t3', 't3 t1', 'a2 leaf1', 'leaf1 leaf2',
    ),
  },
];
