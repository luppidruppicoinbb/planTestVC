# Planarity checker

A static web app (no backend) that tests whether a graph is planar.

- **Planar** → a straight-line drawing without edge crossings.
- **Nonplanar** → a Kuratowski subgraph (a subdivision of K5 or K3,3) highlighted in red.

Everything runs in the browser, so it can be hosted on GitHub Pages.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (vitest)
npm run build    # type-check + production build into dist/
```

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository (branch `main`).
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Every push to `main` runs `.github/workflows/deploy.yml` (tests, build, publish).
   The site appears at `https://<user>.github.io/<repo>/`.

`vite.config.ts` reads `BASE_PATH`, which the workflow sets to `/<repo-name>/`.

## Code layout

| File | Purpose |
| --- | --- |
| `src/graph.ts` | `Graph` class, biconnected components (Tarjan), edge-list parser |
| `src/planarity.ts` | Planarity test + embedding: Demoucron–Malgrange–Pertuiset (DMP), per block |
| `src/kuratowski.ts` | Kuratowski extraction (minimal nonplanar subgraph) and an independent verifier |
| `src/layout.ts` | Planar drawing: biconnect with dummy edges, embed, Tutte with stellated faces |
| `src/forcelayout.ts` | Force-directed layout, only used to *display* nonplanar graphs |
| `src/generators.ts` | Preset graphs, random planar / random graphs |
| `src/main.ts` | UI (SVG rendering, input, presets) |
| `tests/planarity.test.ts` | Correctness tests |

## How it works

**Planarity.** A graph is planar iff each biconnected component is. For a block, DMP starts with a
cycle and repeatedly embeds a path of a fragment into a face that contains all of the fragment's
attachment vertices; if some fragment has no such face, the block is nonplanar. The faces at the
end are a planar embedding.

**Kuratowski subgraph.** Take a nonplanar block and delete edges one by one, keeping a deletion if
the graph stays nonplanar. What remains is minimal nonplanar, hence a subdivision of K5 or K3,3
(Kuratowski's theorem). The verifier suppresses degree-2 vertices and checks that K5 or K3,3 remains.

**Drawing.** Components are made biconnected with hidden dummy edges (each accepted only if the graph
stays planar), embedded, and drawn with Tutte's barycentric method: the largest face is pinned to
a regular polygon, every other vertex goes to the average of its neighbours. Inner faces are
stellated first to avoid degenerate drawings on graphs that are not 3-connected.

## Known limits / next steps

- Tutte drawings are crossing-free but can get tiny features on large graphs (vertices crowd
  together). A grid drawing (Schnyder or de Fraysseix–Pach–Pollack) would fix this.
- Kuratowski extraction takes O(m) planarity tests. Fine for hundreds of edges; for bigger inputs
  replace it with a linear-time method (Boyer–Myrvold, as in OGDF) and move work to a Web Worker.
- If you have your own planarity / Kuratowski algorithm, implement the same signatures:
  `testPlanarity(g)` and `findKuratowski(g)`; the UI only uses those and `drawPlanar(g)`.
- **Crossing minimization (planned):** planarization. Find a large planar subgraph (the DMP code
  already gives embeddings), insert each remaining edge along a shortest path in the dual graph, and
  replace every crossing by a dummy vertex. `layout.ts` can then draw the planarized graph.

## Using OGDF

OGDF is C++, so it can't be used from a static page directly. Options: compile it to WebAssembly
with Emscripten (heavy, and OGDF is GPL-licensed), or use it offline to cross-check this
implementation's answers on test graphs.
