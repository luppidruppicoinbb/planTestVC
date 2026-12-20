import { Graph } from './graph';
import type { Point } from './layout';

/** Deterministic Fruchterman–Reingold layout; used only to display nonplanar graphs. */
export function forceLayout(g: Graph, iterations = 300): Point[] {
  const n = g.n;
  const pos: Point[] = Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / Math.max(n, 1);
    return [Math.cos(t), Math.sin(t)] as Point;
  });
  if (n < 2) return pos;
  const k = Math.sqrt(4 / n) * 1.1;
  let temp = 0.3;
  const edges = g.edges();
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ex = pos[i][0] - pos[j][0];
        let ey = pos[i][1] - pos[j][1];
        let d = Math.hypot(ex, ey);
        if (d < 1e-6) {
          ex = 1e-3 * (i - j);
          ey = 1e-3;
          d = Math.hypot(ex, ey);
        }
        const f = (k * k) / d;
        dx[i] += (ex / d) * f;
        dy[i] += (ey / d) * f;
        dx[j] -= (ex / d) * f;
        dy[j] -= (ey / d) * f;
      }
    }
    for (const [u, v] of edges) {
      const ex = pos[u][0] - pos[v][0];
      const ey = pos[u][1] - pos[v][1];
      const d = Math.hypot(ex, ey) || 1e-6;
      const f = (d * d) / k;
      dx[u] -= (ex / d) * f;
      dy[u] -= (ey / d) * f;
      dx[v] += (ex / d) * f;
      dy[v] += (ey / d) * f;
    }
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(dx[i], dy[i]) || 1e-9;
      const s = Math.min(d, temp) / d;
      pos[i][0] += dx[i] * s;
      pos[i][1] += dy[i] * s;
    }
    temp *= 0.985;
  }
  return pos;
}
