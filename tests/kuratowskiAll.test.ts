import { describe, expect, it } from 'vitest';
import { Graph, parseEdgeList } from '../src/graph';
import { isPlanar } from '../src/planarity';
import { verifyKuratowski } from '../src/kuratowski';
import { findAllKuratowski } from '../src/kuratowskiAll';
import { PRESETS, mulberry32, randomGraph } from '../src/generators';

const key = (edges: [number, number][]) =>
  edges.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort().join(' ');

/** Reference: all edge-minimal nonplanar subgraphs by brute force over edge subsets. */
function bruteForce(g: Graph): Set<string> {
  const edges = g.edges();
  const m = edges.length;
  const out = new Set<string>();
  const build = (mask: number) => {
    const h = new Graph(g.n);
    for (let i = 0; i < m; i++) if (mask & (1 << i)) h.addEdge(edges[i][0], edges[i][1]);
    return h;
  };
  for (let mask = 1; mask < 1 << m; mask++) {
    if (isPlanar(build(mask))) continue;
    let minimal = true;
    for (let i = 0; i < m && minimal; i++) {
      if (mask & (1 << i) && !isPlanar(build(mask & ~(1 << i)))) minimal = false;
    }
    if (minimal) out.add(key(edges.filter((_, i) => mask & (1 << i))));
  }
  return out;
}

describe('enumerate all Kuratowski subgraphs', () => {
  it('K5 and K3,3 have exactly one', () => {
    for (const i of [1, 2]) {
      const { all, complete } = findAllKuratowski(parseEdgeList(PRESETS[i].text).graph);
      expect(complete).toBe(true);
      expect(all).toHaveLength(1);
      expect(verifyKuratowski(all[0])).toBe(true);
    }
  });

  it('planar graphs have none', () => {
    const { all, complete } = findAllKuratowski(parseEdgeList(PRESETS[5].text).graph);
    expect(all).toHaveLength(0);
    expect(complete).toBe(true);
  });

  it('matches brute force on random small graphs (completeness + minimality)', () => {
    const rand = mulberry32(123);
    let checked = 0;
    for (let t = 0; t < 40 && checked < 12; t++) {
      const n = 6 + Math.floor(rand() * 2);
      const g = randomGraph(n, 11 + Math.floor(rand() * 3), rand);
      if (isPlanar(g)) continue;
      checked++;
      const expected = bruteForce(g);
      const { all, complete } = findAllKuratowski(g, 1000);
      expect(complete).toBe(true);
      const got = new Set(all.map((k) => key(k.edges)));
      expect(got.size).toBe(all.length); // no duplicates
      expect(got).toEqual(expected);
      for (const k of all) expect(verifyKuratowski(k)).toBe(true);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('finds all subgraphs in several nonplanar blocks of one graph', () => {
    // two K3,3 sharing only a cut vertex
    const text = [
      'a1 b1', 'a1 b2', 'a1 b3', 'a2 b1', 'a2 b2', 'a2 b3', 'a3 b1', 'a3 b2', 'a3 b3',
      'a1 c1', 'a1 c2', 'a1 c3', 'd2 c1', 'd2 c2', 'd2 c3', 'd3 c1', 'd3 c2', 'd3 c3',
    ].join('\n');
    const { all, complete } = findAllKuratowski(parseEdgeList(text).graph);
    expect(complete).toBe(true);
    expect(all).toHaveLength(2);
  });

  it('stops at the limit and says it is incomplete', () => {
    const k6 = parseEdgeList(
      ['1 2', '1 3', '1 4', '1 5', '1 6', '2 3', '2 4', '2 5', '2 6', '3 4', '3 5', '3 6', '4 5', '4 6', '5 6'].join('\n'),
    ).graph;
    const { all, complete } = findAllKuratowski(k6, 5);
    expect(all).toHaveLength(5);
    expect(complete).toBe(false);
    const full = findAllKuratowski(k6, 1000);
    expect(full.complete).toBe(true);
    expect(full.all.length).toBeGreaterThan(5);
  });
});
