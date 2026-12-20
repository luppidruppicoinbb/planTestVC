import { describe, expect, it } from 'vitest';
import { Graph, parseEdgeList } from '../src/graph';
import { isPlanar } from '../src/planarity';
import { maximalPlanarSubgraph } from '../src/planarsubgraph';
import { findKuratowski, verifyKuratowski } from '../src/kuratowski';
import { countCrossings, drawPlanar } from '../src/layout';
import { PRESETS, mulberry32, randomGraph, randomPlanar } from '../src/generators';

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

function checkSplit(g: Graph, label: string) {
  const { planar, extra } = maximalPlanarSubgraph(g);
  // 1. planar, and together with the extra edges it is exactly g
  expect(isPlanar(planar), `${label}: result planar`).toBe(true);
  const all = new Set(g.edges().map(([a, b]) => key(a, b)));
  const got = new Set([...planar.edges(), ...extra].map(([a, b]) => key(a, b)));
  expect(got, `${label}: edges partition`).toEqual(all);
  expect(planar.m + extra.length).toBe(g.m);
  // 2. maximal: every extra edge breaks planarity
  for (const [a, b] of extra) {
    const h = planar.clone();
    h.addEdge(a, b);
    expect(isPlanar(h), `${label}: extra edge ${a}-${b} must be blocked`).toBe(false);
    // and it yields a verified Kuratowski subgraph that uses it
    const k = findKuratowski(h)!;
    expect(verifyKuratowski(k)).toBe(true);
    expect(k.edges.some(([x, y]) => key(x, y) === key(a, b))).toBe(true);
  }
  // 3. the planar part is drawn without any crossing
  const d = drawPlanar(planar);
  expect(countCrossings(planar.edges(), d.pos), `${label}: crossings in planar part`).toBe(0);
  return { planar, extra };
}

describe('maximal planar subgraph', () => {
  it('keeps everything for planar graphs', () => {
    const rand = mulberry32(9);
    for (let t = 0; t < 20; t++) {
      const g = randomPlanar(3 + Math.floor(rand() * 30), 0.5 + rand() * 0.5, rand);
      expect(maximalPlanarSubgraph(g).extra).toHaveLength(0);
    }
  });

  it('K5 loses one edge, K3,3 loses one edge', () => {
    expect(checkSplit(parseEdgeList(PRESETS[1].text).graph, 'K5').extra).toHaveLength(1);
    expect(checkSplit(parseEdgeList(PRESETS[2].text).graph, 'K3,3').extra).toHaveLength(1);
  });

  it('Petersen graph', () => {
    const { extra } = checkSplit(parseEdgeList(PRESETS[3].text).graph, 'Petersen');
    expect(extra.length).toBeGreaterThanOrEqual(1);
  });

  it('random nonplanar graphs: planar part planar, maximal, crossing-free drawing', () => {
    const rand = mulberry32(77);
    for (let t = 0; t < 25; t++) {
      const n = 8 + Math.floor(rand() * 20);
      checkSplit(randomGraph(n, Math.floor(n * (1.5 + rand() * 1.5)), rand), `random #${t}`);
    }
  });

  it('planar graph plus several extra edges: the planar part stays large', () => {
    const rand = mulberry32(31);
    for (let t = 0; t < 8; t++) {
      const n = 12 + Math.floor(rand() * 20);
      const g = randomPlanar(n, 1, rand); // triangulation
      const planarEdges = g.m;
      let added = 0;
      for (let tries = 0; tries < 200 && added < 3; tries++) {
        const u = Math.floor(rand() * n);
        const v = Math.floor(rand() * n);
        if (u !== v && g.addEdge(u, v)) added++;
      }
      const { extra } = checkSplit(g, `triangulation+${added} #${t}`);
      // maximal (not maximum) is all that is guaranteed, but a good order should stay close to the
      // optimum, which is at most `added` left-out edges
      expect(extra.length).toBeLessThanOrEqual(added * 2);
      expect(planarEdges).toBeGreaterThan(0);
    }
  });
});
