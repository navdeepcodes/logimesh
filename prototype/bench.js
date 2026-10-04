// Reproducible benchmark: central planner vs LogiMesh on identical parcel streams.
// Usage: node bench.js        -> prints tables and writes results.json
const fs = require('fs');
const { Duel, GRAPH } = require('./logimesh.js');

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const TICKS = 3000;            // 300 simulated seconds
const F0 = 600, F1 = 1800;     // failure window: t = 60 s .. 180 s
const BASE = { rate: 1.0, beta: 3, replan: 50, lambda: 0.1 }; // central replans every 5 s (strong baseline)

const eid = (a, b) => GRAPH.edges.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
const E_X1GT = eid('X1', 'GT'), E_GTW1 = eid('GT', 'W1');

const SCENARIOS = [
  { id: 'healthy', name: 'Healthy network', on: () => { }, off: () => { } },
  { id: 'links', name: 'Two links cut (road + AMR)', on: d => d.each(w => { w.setEdgeCut(E_X1GT, true); w.setEdgeCut(E_GTW1, true); }), off: d => d.each(w => { w.setEdgeCut(E_X1GT, false); w.setEdgeCut(E_GTW1, false); }) },
  { id: 'hub', name: 'Plant gate hub outage', on: d => d.each(w => w.setHub('GT', false)), off: d => d.each(w => w.setHub('GT', true)) },
  { id: 'storm', name: 'Storm: all drones grounded', on: d => d.each(w => w.setStorm(true)), off: d => d.each(w => w.setStorm(false)) },
  { id: 'dispatcher', name: 'Dispatcher outage', on: d => d.each(w => w.setDispatcher(false)), off: d => d.each(w => w.setDispatcher(true)) },
  { id: 'compound', name: 'Compound: dispatcher + gate + storm', on: d => d.each(w => { w.setDispatcher(false); w.setHub('GT', false); w.setStorm(true); }), off: d => d.each(w => { w.setDispatcher(true); w.setHub('GT', true); w.setStorm(false); }) },
  { id: 'lossy', name: 'Lossy network (30% msg loss)', opts: { loss: 0.3 }, on: () => { }, off: () => { } },
  { id: 'lossylinks', name: 'Lossy (30%) + two links cut', opts: { loss: 0.3 }, on: d => d.each(w => { w.setEdgeCut(E_X1GT, true); w.setEdgeCut(E_GTW1, true); }), off: d => d.each(w => { w.setEdgeCut(E_X1GT, false); w.setEdgeCut(E_GTW1, false); }) },
];

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function run(sc, extra) {
  const rows = { central: [], mesh: [] };
  for (const seed of SEEDS) {
    const d = new Duel(Object.assign({ seed }, BASE, sc.opts || {}, extra || {}));
    const dF0 = { central: 0, mesh: 0 }, dF1 = { central: 0, mesh: 0 };
    for (let t = 1; t <= TICKS; t++) {
      if (t === F0) { sc.on(d); dF0.central = d.central.stats.delivered; dF0.mesh = d.mesh.stats.delivered; }
      if (t === F1) { sc.off(d); dF1.central = d.central.stats.delivered; dF1.mesh = d.mesh.stats.delivered; }
      d.step();
    }
    for (const w of [d.central, d.mesh]) {
      const s = w.summary();
      s.peakBacklog = Math.max(...w.series.map(x => x.backlog));
      s.failWindow = dF1[w.mode] - dF0[w.mode];
      s.peakNodeLoad = w.peakBusy.val; s.peakNode = w.peakBusy.node;
      rows[w.mode].push(s);
    }
  }
  const agg = r => ({
    delivered: mean(r.map(x => x.delivered)), mean: mean(r.map(x => x.mean)), p95: mean(r.map(x => x.p95)), ontimePct: mean(r.map(x => x.ontimePct)),
    peakBacklog: mean(r.map(x => x.peakBacklog)), endBacklog: mean(r.map(x => x.backlog)), failWindow: mean(r.map(x => x.failWindow)),
    energyPerParcel: mean(r.map(x => x.energyPerParcel)), peakNodeLoad: mean(r.map(x => x.peakNodeLoad)), peakNode: r[0].peakNode,
    vetoes: mean(r.map(x => x.vetoes)), violations: r.reduce((s, x) => s + x.violations, 0), bounces: mean(r.map(x => x.bounces)),
  });
  return { central: agg(rows.central), mesh: agg(rows.mesh) };
}

const out = { config: { seeds: SEEDS.length, simSeconds: TICKS / 10, failureWindowS: [F0 / 10, F1 / 10], base: BASE }, scenarios: {}, scaling: [] };
const f = (x, n = 0) => x.toFixed(n);
console.log(`\n${SEEDS.length} seeds x ${TICKS / 10}s sim, rate ${BASE.rate}/s, central replan ${BASE.replan / 10}s; failure window ${F0 / 10}-${F1 / 10}s\n`);
console.log('scenario'.padEnd(38), 'mode'.padEnd(8), 'deliv', 'inWin', ' mean', '  p95', 'ontime%', 'peakBkl', 'endBkl', 'viol');
for (const sc of SCENARIOS) {
  const r = run(sc); out.scenarios[sc.id] = Object.assign({ name: sc.name }, r);
  for (const m of ['central', 'mesh']) { const x = r[m]; console.log(sc.name.padEnd(38), m.padEnd(8), f(x.delivered).padStart(5), f(x.failWindow).padStart(5), f(x.mean, 1).padStart(5), f(x.p95).padStart(5), f(x.ontimePct).padStart(7), f(x.peakBacklog).padStart(7), f(x.endBacklog).padStart(6), String(x.violations).padStart(4)); }
}
console.log('\nScaling (healthy): fleet multiple x, demand scaled with fleet');
console.log('fleet', 'mode'.padEnd(8), 'deliv', ' mean', 'ontime%', 'busiest-node msgs/s', 'node');
for (const fleet of [1, 2, 4]) {
  const r = run(SCENARIOS[0], { fleet, rate: BASE.rate * fleet * 0.9 }); out.scaling.push({ fleet, central: r.central, mesh: r.mesh });
  for (const m of ['central', 'mesh']) { const x = r[m]; console.log(String(fleet).padEnd(5), m.padEnd(8), f(x.delivered).padStart(5), f(x.mean, 1).padStart(5), f(x.ontimePct).padStart(7), f(x.peakNodeLoad).padStart(10), x.peakNode); }
}
fs.writeFileSync(__dirname + '/results.json', JSON.stringify(out, null, 1));
console.log('\nwrote results.json');
