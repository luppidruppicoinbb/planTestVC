import { describe, expect, it } from 'vitest';
import { Graph, parseEdgeList } from '../src/graph';
import { isPlanar, testPlanarity } from '../src/planarity';
import { findKuratowski, verifyKuratowski } from '../src/kuratowski';
import { countCrossings, drawPlanar, minVertexDistance } from '../src/layout';
import { PRESETS, mulberry32, randomGraph, randomPlanar } from '../src/generators';

const fromText = (t: string) => parseEdgeList(t).graph;

describe('planarity test', () => {
  it('classifies the presets', () => {
    for (const p of PRESETS) {
      const expected = p.name.includes('(nonplanar)') ? false : true;
      expect(isPlanar(fromText(p.text)), p.name).toBe(expected);
    }
  });

  it('K5 and K3,3 are nonplanar, K5-e and K4 planar', () => {
    const k = (n: number) => {
      const g = new Graph(n);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) g.addEdge(i, j);
      return g;
    };
    expect(isPlanar(k(4))).toBe(true);
    expect(isPlanar(k(5))).toBe(false);
    expect(isPlanar(k(6))).toBe(false);
    const k5e = k(5);
    k5e.removeEdge(0, 1);
    expect(isPlanar(k5e)).toBe(true);
  });

  it('embeddings satisfy Euler V - E + F = 1 + C per block (V-E+F=2)', () => {
    const rand = mulberry32(7);
    for (let t = 0; t < 40; t++) {
      const g = randomPlanar(5 + Math.floor(rand() * 25), 1, rand);
      const res = testPlanarity(g);
      expect(res.planar).toBe(true);
      if (res.planar) {
        for (const b of res.blocks) {
          const { graph } = g.induced(b.vertices);
          expect(b.vertices.length - graph.m + b.faces.length).toBe(2);
        }
      }
    }
  });

  it('random planar graphs (with edges removed) are recognised as planar', () => {
    const rand = mulberry32(11);
    for (let t = 0; t < 80; t++) {
      const g = randomPlanar(3 + Math.floor(rand() * 40), 0.4 + rand() * 0.6, rand);
      expect(isPlanar(g)).toBe(true);
    }
  });

  it('planar triangulation plus any extra edge is nonplanar', () => {
    const rand = mulberry32(5);
    for (let t = 0; t < 15; t++) {
      const n = 6 + Math.floor(rand() * 15);
      const g = randomPlanar(n, 1, rand);
      // find a non-edge
      let added = false;
      for (let u = 0; u < n && !added; u++)
        for (let v = u + 1; v < n && !added; v++)
          if (!g.hasEdge(u, v)) {
            g.addEdge(u, v);
            added = true;
          }
      if (added) expect(isPlanar(g)).toBe(false);
    }
  });
});

describe('Kuratowski extraction', () => {
  it('returns null for planar graphs', () => {
    expect(findKuratowski(fromText('1 2\n2 3\n3 1'))).toBeNull();
  });

  it('finds K5 and K3,3 in the classic examples', () => {
    const k5 = findKuratowski(fromText(PRESETS[1].text))!;
    expect(k5.type).toBe('K5');
    expect(verifyKuratowski(k5)).toBe(true);
    const k33 = findKuratowski(fromText(PRESETS[2].text))!;
    expect(k33.type).toBe('K3,3');
    expect(verifyKuratowski(k33)).toBe(true);
  });

  it('Petersen graph contains a verified subdivision of K3,3', () => {
    const k = findKuratowski(fromText(PRESETS[3].text))!;
    expect(k.type).toBe('K3,3');
    expect(verifyKuratowski(k)).toBe(true);
  });

  it('result is a subgraph and is itself nonplanar, minimal', () => {
    const rand = mulberry32(3);
    for (let t = 0; t < 12; t++) {
      const n = 8 + Math.floor(rand() * 12);
      const g = randomGraph(n, 2 * n + 2, rand);
      if (isPlanar(g)) continue;
      const k = findKuratowski(g)!;
      expect(verifyKuratowski(k)).toBe(true);
      for (const [u, v] of k.edges) expect(g.hasEdge(u, v)).toBe(true);
      const h = new Graph(n);
      for (const [u, v] of k.edges) h.addEdge(u, v);
      expect(isPlanar(h)).toBe(false);
      for (const [u, v] of k.edges) {
        h.removeEdge(u, v);
        expect(isPlanar(h)).toBe(true);
        h.addEdge(u, v);
      }
    }
  });
});

describe('planar drawing', () => {
  const check = (g: Graph, label: string) => {
    const d = drawPlanar(g);
    const dummy = new Set(d.dummy.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    const real = g.edges().filter(([a, b]) => !dummy.has(`${a}-${b}`) || true);
    expect(countCrossings(real, d.pos), `${label}: crossings`).toBe(0);
    if (g.n > 1) expect(minVertexDistance(d.pos), `${label}: coincident vertices`).toBeGreaterThan(1e-6);
  };

  it('draws all planar presets without crossings', () => {
    for (const p of PRESETS) {
      if (p.name.includes('(nonplanar)')) continue;
      check(fromText(p.text), p.name);
    }
  });

  it('draws random planar graphs (sparse, disconnected, with cut vertices) without crossings', () => {
    const rand = mulberry32(2024);
    for (let t = 0; t < 120; t++) {
      const g = randomPlanar(2 + Math.floor(rand() * 45), 0.35 + rand() * 0.65, rand);
      check(g, `random #${t}`);
    }
  });
});
