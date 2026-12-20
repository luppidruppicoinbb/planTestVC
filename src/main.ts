import './style.css';
import { Graph, parseEdgeList } from './graph';
import { testPlanarity } from './planarity';
import { findKuratowski } from './kuratowski';
import { drawPlanar, type Point } from './layout';
import { forceLayout } from './forcelayout';
import { PRESETS, mulberry32, randomGraph, randomPlanar, toEdgeListText } from './generators';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const textarea = $<HTMLTextAreaElement>('edges');
const presetSel = $<HTMLSelectElement>('preset');
const statusEl = $('status');
const detailsEl = $('details');
const svg = document.getElementById('svg') as unknown as SVGSVGElement;
const labelsBox = $<HTMLInputElement>('labels');

const W = 900;
const H = 640;
const SVGNS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

// Everything that is drawn lives in this group, so zoom/pan is just a transform on it.
svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
const viewport = el('g', { class: 'viewport' });
svg.append(viewport);

/** Scale positions to fit the canvas, preserving aspect ratio. */
function fit(pos: Point[]): Point[] {
  if (pos.length === 0) return [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pos) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const margin = 46;
  const sw = Math.max(maxX - minX, 1e-9);
  const sh = Math.max(maxY - minY, 1e-9);
  const s = Math.min((W - 2 * margin) / sw, (H - 2 * margin) / sh);
  const ox = (W - s * sw) / 2 - s * minX;
  const oy = (H - s * sh) / 2 - s * minY;
  return pos.map(([x, y]) => [s * x + ox, s * y + oy] as Point);
}

interface Scene {
  g: Graph;
  names: string[];
  pos: Point[];
  hiddenEdges: Set<string>;
  kurEdges: Set<string>;
  kurVertices: Set<number>;
  branch: Set<number>;
  dimOthers: boolean;
}

const ek = (u: number, v: number) => (u < v ? `${u}-${v}` : `${v}-${u}`);

let lastScene: Scene | null = null;

// Vertices keep a constant size ON SCREEN while zooming (like most graph viewers), so zooming in
// really separates crowded vertices. Their radii are recomputed in applyView().
let nodeScale = 1; // set by the "node size" slider
let nodeEls: { el: SVGCircleElement; r: number }[] = [];
let labelEls: { el: SVGTextElement; cy: number; r: number }[] = [];

function render(s: Scene) {
  lastScene = s;
  nodeEls = [];
  labelEls = [];
  const pos = fit(s.pos);
  const gEdges = el('g', {});
  const gDim = el('g', {});
  const gVerts = el('g', {});
  const gLabels = el('g', {});
  const showLabels = labelsBox.checked;
  const r = s.g.n <= 30 ? 8 : s.g.n <= 80 ? 5.5 : 3.5;

  for (const [u, v] of s.g.edges()) {
    const key = ek(u, v);
    if (s.hiddenEdges.has(key)) continue;
    const isKur = s.kurEdges.has(key);
    const line = el('line', {
      x1: pos[u][0], y1: pos[u][1], x2: pos[v][0], y2: pos[v][1],
      class: isKur ? 'edge kur' : s.dimOthers ? 'edge dim' : 'edge',
    });
    (isKur ? gEdges : gDim).appendChild(line);
  }
  for (let v = 0; v < s.g.n; v++) {
    const isBranch = s.branch.has(v);
    const isKur = s.kurVertices.has(v);
    const cls = isBranch ? 'vertex branch' : isKur ? 'vertex kur' : s.dimOthers ? 'vertex dim' : 'vertex';
    const rv = isBranch ? r + 2 : isKur ? r - 1.5 : r;
    const circle = el('circle', { cx: pos[v][0], cy: pos[v][1], r: rv, class: cls });
    gVerts.appendChild(circle);
    nodeEls.push({ el: circle, r: rv });
    if (showLabels && (s.g.n <= 80 || isBranch)) {
      const label = el('text', { x: pos[v][0], y: pos[v][1] - rv - 5 }, s.names[v]);
      gLabels.appendChild(label);
      labelEls.push({ el: label, cy: pos[v][1], r: rv });
    }
  }
  viewport.replaceChildren(gDim, gEdges, gVerts, gLabels);
  applyView();
}

// ---------------------------------------------------------------- zoom & pan
const view = { k: 1, x: 0, y: 0 };
const MIN_K = 0.3;
const MAX_K = 60;

function applyView() {
  viewport.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
  svg.style.setProperty('--inv', String(1 / view.k)); // keeps label size constant while zooming
  // counter-scale vertices and labels so they keep the same size on screen
  const inv = 1 / view.k;
  for (const n of nodeEls) n.el.setAttribute('r', String(n.r * nodeScale * inv));
  for (const l of labelEls) l.el.setAttribute('y', String(l.cy - (l.r * nodeScale + 5) * inv));
}

function resetView() {
  view.k = 1;
  view.x = 0;
  view.y = 0;
  applyView();
}

/** Screen (client) coordinates -> SVG user coordinates. */
function toSvgPoint(clientX: number, clientY: number): Point {
  const m = svg.getScreenCTM();
  if (!m) return [W / 2, H / 2];
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return [p.x, p.y];
}

/** Size of one screen pixel in SVG user units. */
function pxToSvg(): number {
  const m = svg.getScreenCTM();
  return m ? 1 / m.a : 1;
}

/** Zoom by `factor`, keeping the SVG point `p` fixed on screen. */
function zoomAt(p: Point, factor: number) {
  const k2 = Math.min(MAX_K, Math.max(MIN_K, view.k * factor));
  const f = k2 / view.k;
  view.x = p[0] - (p[0] - view.x) * f;
  view.y = p[1] - (p[1] - view.y) * f;
  view.k = k2;
  applyView();
}

svg.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(toSvgPoint(e.clientX, e.clientY), Math.exp(-dy * 0.0015));
  },
  { passive: false },
);

const pointers = new Map<number, Point>(); // active pointers, client coordinates
let lastPinch = 0;
const pinchDist = () => {
  if (pointers.size < 2) return 0;
  const [a, b] = [...pointers.values()];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};

svg.addEventListener('pointerdown', (e) => {
  svg.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  lastPinch = pinchDist();
  svg.classList.add('grabbing');
});
svg.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur: Point = [e.clientX, e.clientY];
  if (pointers.size === 1) {
    const s = pxToSvg();
    view.x += (cur[0] - prev[0]) * s;
    view.y += (cur[1] - prev[1]) * s;
    applyView();
  }
  pointers.set(e.pointerId, cur);
  if (pointers.size === 2) {
    const d = pinchDist();
    if (lastPinch > 0 && d > 0) {
      const [a, b] = [...pointers.values()];
      zoomAt(toSvgPoint((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), d / lastPinch);
    }
    lastPinch = d;
  }
});
const endPointer = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  lastPinch = pinchDist();
  if (pointers.size === 0) svg.classList.remove('grabbing');
};
svg.addEventListener('pointerup', endPointer);
svg.addEventListener('pointercancel', endPointer);
svg.addEventListener('dblclick', resetView);

$('zoom-in').addEventListener('click', () => zoomAt([W / 2, H / 2], 1.5));
$('zoom-out').addEventListener('click', () => zoomAt([W / 2, H / 2], 1 / 1.5));
$('zoom-reset').addEventListener('click', resetView);
$<HTMLInputElement>('node-size').addEventListener('input', (e) => {
  nodeScale = Number((e.target as HTMLInputElement).value) / 100;
  applyView();
});

function setStatus(text: string, cls: string) {
  statusEl.textContent = text;
  statusEl.className = `status ${cls}`;
}

function details(parts: [string, string][]) {
  detailsEl.replaceChildren();
  parts.forEach(([k, v], i) => {
    if (i) detailsEl.append(' · ');
    detailsEl.append(`${k}: `);
    const b = document.createElement('b');
    b.textContent = v;
    detailsEl.append(b);
  });
}

function run() {
  const { graph: g, names, error } = parseEdgeList(textarea.value);
  viewport.replaceChildren();
  lastScene = null;
  resetView();
  if (error) {
    setStatus(error, 'error');
    detailsEl.textContent = '';
    return;
  }
  if (g.n === 0) {
    setStatus('Enter a graph to begin.', '');
    detailsEl.textContent = '';
    return;
  }
  const t0 = performance.now();
  const res = testPlanarity(g);
  const base: [string, string][] = [
    ['vertices', String(g.n)],
    ['edges', String(g.m)],
    ['components', String(g.components().length)],
  ];

  if (res.planar) {
    const d = drawPlanar(g);
    const hidden = new Set(d.dummy.map(([a, b]) => ek(a, b)));
    // a dummy edge never coincides with a real one (we only add non-edges)
    render({ g, names, pos: d.pos, hiddenEdges: hidden, kurEdges: new Set(), kurVertices: new Set(), branch: new Set(), dimOthers: false });
    setStatus('Planar — drawing has no edge crossings', 'planar');
    details([...base, ['time', `${(performance.now() - t0).toFixed(0)} ms`]]);
  } else {
    setStatus('Not planar — Kuratowski subgraph highlighted', 'nonplanar');
    detailsEl.textContent = 'Searching for a minimal nonplanar subgraph…';
    // let the status paint before the (possibly slow) extraction
    setTimeout(() => {
      const k = findKuratowski(g)!;
      const kEdges = new Set(k.edges.map(([a, b]) => ek(a, b)));
      render({
        g, names, pos: forceLayout(g), hiddenEdges: new Set(), kurEdges: kEdges,
        kurVertices: new Set(k.vertices), branch: new Set(k.branch), dimOthers: true,
      });
      details([
        ...base,
        ['subgraph', `subdivision of ${k.type}`],
        ['branch vertices', k.branch.map((v) => names[v]).join(', ')],
        ['subgraph size', `${k.vertices.length} vertices, ${k.edges.length} edges`],
        ['time', `${(performance.now() - t0).toFixed(0)} ms`],
      ]);
    }, 20);
  }
}

// ---------------------------------------------------------------- wiring
PRESETS.forEach((p, i) => presetSel.append(new Option(p.name, String(i))));
presetSel.insertBefore(new Option('Load an example…', '-1', true, true), presetSel.firstChild);

presetSel.addEventListener('change', () => {
  const i = Number(presetSel.value);
  if (i >= 0) {
    textarea.value = PRESETS[i].text;
    run();
  }
});
$('run').addEventListener('click', run);
let timer: number | undefined;
textarea.addEventListener('input', () => {
  clearTimeout(timer);
  timer = window.setTimeout(run, 400);
});
// toggling labels re-renders the current picture and keeps the zoom level
labelsBox.addEventListener('change', () => {
  if (lastScene) render(lastScene);
});

let seed = 1;
$('gen-planar').addEventListener('click', () => {
  const n = Number($<HTMLInputElement>('gen-n').value) || 12;
  const g = randomPlanar(n, 0.8, mulberry32(seed++ * 7919));
  textarea.value = toEdgeListText(g);
  run();
});
$('gen-random').addEventListener('click', () => {
  const n = Number($<HTMLInputElement>('gen-n').value) || 12;
  const m = Number($<HTMLInputElement>('gen-m').value) || 2 * n;
  const g = randomGraph(n, m, mulberry32(seed++ * 104729));
  textarea.value = toEdgeListText(g);
  run();
});
$('download').addEventListener('click', () => {
  // export the whole graph, regardless of the current zoom/pan
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.querySelector('.viewport')?.removeAttribute('transform');
  copy.removeAttribute('style');
  const xml = new XMLSerializer().serializeToString(copy);
  const style =
    '<style>.edge{stroke:#5b6b80;stroke-width:1.8}.edge.dim{stroke:#c3cad5}.edge.kur{stroke:#d23b3b;stroke-width:3.2}' +
    '.vertex{fill:#2f6fed;stroke:#fff}.vertex.dim{fill:#c3cad5}.vertex.kur,.vertex.branch{fill:#d23b3b}text{font:12px sans-serif;text-anchor:middle}</style>';
  const blob = new Blob([xml.replace(/<svg([^>]*)>/, `<svg$1 xmlns="${SVGNS}">${style}`)], { type: 'image/svg+xml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'graph.svg';
  a.click();
  URL.revokeObjectURL(a.href);
});

textarea.value = PRESETS[1].text; // start with K5 to show the Kuratowski view
run();
