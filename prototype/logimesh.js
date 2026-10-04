/* LogiMesh engine — packet-switched logistics simulator (no DOM, runs in browser and Node).
 *
 * Two control planes run on the SAME physical world and the SAME parcel stream:
 *   'central' : strong baseline. A dispatcher with global knowledge plans a full route per parcel
 *               (load-aware Dijkstra), replans on every detected failure and every `replan` ticks.
 *   'mesh'    : LogiMesh. No dispatcher. Each hub is a router: distance-vector gossip with neighbours
 *               (poisoned reverse) + shortest-path-biased back-pressure forwarding. Carriers decide
 *               locally from neighbour-advertised state only.
 *
 * Safety shield (identical in both modes, enforced locally by every carrier / hub):
 *   dock exclusion, lane headway, energy reserve (round trip + margin), no-fly (storm) lock-out.
 *   `stats.violations` counts invariant breaches (expected 0); `stats.vetoes` counts shield interventions.
 *
 * Energy figures are relative units from assumed per-mode coefficients (MODES.e), not measurements.
 */
(function (root) {
  'use strict';
  const INF = 1e6, DT = 0.1, DOCK_TICKS = 10, HEADWAY_TICKS = 15, GOSSIP_TICKS = 10, STALE_TICKS = 35, DETECT_TICKS = 10;
  const BETA = 0.5; // weight of the distance-gradient term (parcels per second of cost difference) in the forwarding rule

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // speed px/s, e = relative energy units per px, cap = parcels per trip, per = carriers per edge at fleet scale 1
  const MODES = {
    road: { name: 'Truck', speed: 40, cap: 4, e: 0.10, battery: false, per: 2 },
    amr: { name: 'AMR', speed: 70, cap: 2, e: 0.08, battery: true, bat: 100, rate: 8, per: 2 },
    air: { name: 'Drone', speed: 110, cap: 1, e: 0.15, battery: true, bat: 150, rate: 10, per: 1 },
  };

  const GRAPH = {
    hubs: [
      { id: 'S1', name: 'Supplier A', x: 70, y: 90, kind: 'supplier' },
      { id: 'S2', name: 'Supplier B', x: 70, y: 290, kind: 'supplier' },
      { id: 'S3', name: 'Supplier C', x: 70, y: 490, kind: 'supplier' },
      { id: 'X1', name: 'Cross-dock N', x: 270, y: 170, kind: 'xdock' },
      { id: 'X2', name: 'Cross-dock S', x: 270, y: 410, kind: 'xdock' },
      { id: 'Y1', name: 'Yard N', x: 500, y: 100, kind: 'yard' },
      { id: 'GT', name: 'Plant gate', x: 500, y: 290, kind: 'gate' },
      { id: 'Y2', name: 'Yard S', x: 500, y: 480, kind: 'yard' },
      { id: 'W1', name: 'Warehouse', x: 730, y: 190, kind: 'wh' },
      { id: 'W2', name: 'Supermarket', x: 730, y: 400, kind: 'wh' },
      { id: 'L1', name: 'Body line', x: 930, y: 80, kind: 'line' },
      { id: 'L2', name: 'Paint line', x: 930, y: 230, kind: 'line' },
      { id: 'L3', name: 'Assembly A', x: 930, y: 380, kind: 'line' },
      { id: 'L4', name: 'Assembly B', x: 930, y: 510, kind: 'line' },
    ],
    edges: [
      ['S1', 'X1', 'road'], ['S2', 'X1', 'road'], ['S2', 'X2', 'road'], ['S3', 'X2', 'road'],
      ['X1', 'GT', 'road'], ['X2', 'GT', 'road'], ['X1', 'Y1', 'road'], ['X2', 'Y2', 'road'],
      ['Y1', 'W1', 'amr'], ['GT', 'W1', 'amr'], ['GT', 'W2', 'amr'], ['Y2', 'W2', 'amr'],
      ['W1', 'L1', 'amr'], ['W1', 'L2', 'amr'], ['W2', 'L3', 'amr'], ['W2', 'L4', 'amr'], ['W1', 'W2', 'amr'], ['L2', 'L3', 'amr'],
      ['S1', 'Y1', 'air'], ['S3', 'Y2', 'air'], ['X1', 'W1', 'air'], ['X2', 'W2', 'air'], ['Y1', 'L1', 'air'], ['Y2', 'L4', 'air'],
    ],
    sources: [['S1', 0.30], ['S2', 0.35], ['S3', 0.20], ['W1', 0.075], ['W2', 0.075]],
    dests: ['L1', 'L2', 'L3', 'L4'],
  };

  class World {
    constructor(mode, o) {
      this.mode = mode;
      this.p = Object.assign({ lambda: 0.1, loss: 0, replan: 100, fleet: 1, seed: 1, beta: 0.5 }, o || {});
      this.rng = mulberry32(this.p.seed * 7919 + (mode === 'mesh' ? 1 : 2));
      this.tick = 0; this.pid = 1; this.storm = false; this.dispatcherUp = true;
      this.hubs = GRAPH.hubs.map(h => Object.assign({ up: true, docks: 3, dockBusy: 0, parcels: [], adv: {}, D: {}, next: {}, wait: {} }, h));
      this.hubById = {}; this.hubs.forEach(h => this.hubById[h.id] = h);
      this.edges = GRAPH.edges.map(([a, b, mode], i) => {
        const A = this.hubById[a], B = this.hubById[b], len = Math.hypot(A.x - B.x, A.y - B.y);
        return { id: i, a: A, b: B, mode, len, time: len / MODES[mode].speed, up: true, manualCut: false, downSince: null, last: { ab: -999, ba: -999 }, n: 0 };
      });
      this.hubs.forEach(h => h.nbr = []);
      this.edges.forEach(e => { e.a.nbr.push({ e, to: e.b }); e.b.nbr.push({ e, to: e.a }); });
      this.carriers = [];
      const scale = Math.max(1, Math.round(this.p.fleet));
      this.edges.forEach(e => {
        const m = MODES[e.mode], n = m.per * scale; e.n = n;
        for (let k = 0; k < n; k++) {
          const at = k % 2 ? e.b : e.a;
          this.carriers.push({ id: this.carriers.length, e, mode: e.mode, at, from: at, to: at, pos: 0, state: 'idle', t: 0, bat: m.bat || 0, cargo: [], rev: false, vetoed: false });
        }
      });
      this.stats = { spawned: 0, delivered: 0, ontime: 0, lat: [], energy: 0, bounces: 0, vetoes: 0, violations: 0 };
      this.series = []; // {t, backlog, delivered} sampled once per simulated second
      this.cnt = {}; this.busy = { node: '-', val: 0 }; this.peakBusy = { node: '-', val: 0 };
      this.known = { hub: {}, edge: {} }; this.replanNeeded = false; this.recentDel = [];
      this.hubs.forEach(h => { this.known.hub[h.id] = true; });
      this.edges.forEach(e => { this.known.edge[e.id] = true; });
      if (mode === 'mesh') { // let the routing tables converge before traffic starts
        for (let i = 0; i < 40; i++) { this.gossip(true); this.recompute(); }
        this.hubs.forEach(h => { for (const k in h.adv) h.adv[k].t = 0; });
        this.cnt = {};
      }
    }

    // ---------- helpers ----------
    other(e, h) { return e.a === h ? e.b : e.a; }
    ecost(e) { const m = MODES[e.mode]; return e.time + DOCK_TICKS * DT + this.p.lambda * e.len * m.e / m.cap; }
    believedUp(e) { return e.downSince === null || this.tick - e.downSince < DETECT_TICKS; }
    msg(from, to, ok) { this.cnt[from] = (this.cnt[from] || 0) + 1; if (ok !== false) this.cnt[to] = (this.cnt[to] || 0) + 1; }
    lost() { return this.p.loss > 0 && this.rng() < this.p.loss; }
    backlog() { let n = 0; this.hubs.forEach(h => n += h.parcels.length); this.carriers.forEach(c => n += c.cargo.length); return n; }

    // ---------- failure / scenario API (the Duel applies each call to BOTH worlds) ----------
    refreshEdges() { this.edges.forEach(e => { const eff = !e.manualCut && !(this.storm && e.mode === 'air'); if (eff !== e.up) { e.up = eff; e.downSince = eff ? null : this.tick; } }); }
    setEdgeCut(id, cut) { this.edges[id].manualCut = cut; this.refreshEdges(); }
    setStorm(on) { this.storm = on; this.refreshEdges(); }
    setHub(id, up) { this.hubById[id].up = up; }
    setDispatcher(up) { this.dispatcherUp = up; }
    clearFailures() { this.edges.forEach(e => e.manualCut = false); this.storm = false; this.hubs.forEach(h => h.up = true); this.dispatcherUp = true; this.refreshEdges(); }

    // ---------- parcels ----------
    spawn(s) {
      const p = { id: this.pid++, src: s.src, dest: s.dest, prio: s.prio, t0: this.tick, deadline: s.prio ? 60 : 120, hub: s.src, route: null };
      this.hubById[s.src].parcels.push(p); this.stats.spawned++;
      if (this.mode === 'central') { this.msg(s.src, 'D', this.dispatcherUp); if (this.dispatcherUp) this.assign(p, this.plannedLoads()); }
    }
    deliver(p) {
      const lat = (this.tick - p.t0) * DT; this.stats.delivered++; this.stats.lat.push(lat);
      if (lat <= p.deadline) this.stats.ontime++;
      this.recentDel.push(this.tick);
    }

    // ---------- MESH control plane ----------
    qCounts(h) { const q = {}; h.parcels.forEach(p => q[p.dest] = (q[p.dest] || 0) + 1); return q; }
    gossip(noLoss) {
      this.hubs.forEach(h => {
        if (!h.up) return;
        const Q = this.qCounts(h);
        h.nbr.forEach(({ e, to }) => {
          if (!this.believedUp(e)) return;
          const ok = (noLoss || !this.lost()) && to.up;
          this.msg(h.id, to.id, ok);
          if (!ok) return;
          const D = {}; let want = 0;
          for (const d in h.D) { const via = h.next[d] === to.id; D[d] = via ? INF : h.D[d]; if (via) want += (Q[d] || 0); } // poisoned reverse
          to.adv[h.id] = { D, Q, want, t: this.tick };
        });
      });
    }
    recompute() {
      this.hubs.forEach(u => {
        if (!u.up) return;
        GRAPH.hubs.forEach(({ id: d }) => {
          if (d === u.id) { u.D[d] = 0; u.next[d] = null; return; }
          let best = INF, bn = null;
          u.nbr.forEach(({ e, to }) => {
            if (!this.believedUp(e)) return;
            const a = u.adv[to.id]; if (!a || this.tick - a.t > STALE_TICKS) return;
            const dv = a.D[d]; if (dv === undefined || dv >= INF) return;
            const c = this.ecost(e) + (u.wait[to.id] || 0) + dv; if (c < best) { best = c; bn = to.id; }
          });
          u.D[d] = best; u.next[d] = bn;
        });
      });
    }
    // Each hub estimates the queueing delay on its own outgoing links from its OWN queue only (no global info),
    // smooths it (EWMA) to avoid route flapping, and folds it into the link cost it advertises.
    updateWait() {
      this.hubs.forEach(u => {
        if (!u.up) return;
        const pend = {}; u.parcels.forEach(p => { const n = u.next[p.dest]; if (n) pend[n] = (pend[n] || 0) + 1; });
        u.nbr.forEach(({ e, to }) => {
          const m = MODES[e.mode], target = ((pend[to.id] || 0) / (m.cap * e.n)) * (e.time * 2 + 2) * 0.5;
          u.wait[to.id] = 0.7 * (u.wait[to.id] || 0) + 0.3 * target;
        });
      });
    }
    meshControl() { if (this.tick % GOSSIP_TICKS === 0) { this.updateWait(); this.gossip(false); } this.recompute(); }

    // ---------- CENTRAL control plane ----------
    knownEdgeOk(e) { return this.known.edge[e.id] && this.known.hub[e.a.id] && this.known.hub[e.b.id]; }
    assign(p, loads) {
      // load-aware Dijkstra from the parcel's hub over the dispatcher's *known* graph
      const dist = {}, prev = {}, done = {}; this.hubs.forEach(h => dist[h.id] = INF); dist[p.hub] = 0;
      for (;;) {
        let u = null, bd = INF; for (const id in dist) if (!done[id] && dist[id] < bd) { bd = dist[id]; u = id; }
        if (u === null || u === p.dest) break; done[u] = true;
        this.hubById[u].nbr.forEach(({ e, to }) => {
          if (!this.knownEdgeOk(e)) return;
          const m = MODES[e.mode], load = loads[u + '>' + to.id] || 0;
          const wait = (load / (m.cap * e.n)) * (e.time * 2 + 2) * 0.5;
          const c = dist[u] + this.ecost(e) + wait; if (c < dist[to.id]) { dist[to.id] = c; prev[to.id] = u; }
        });
      }
      if (dist[p.dest] >= INF) { p.route = null; return false; }
      const route = [p.dest]; while (route[0] !== p.hub) route.unshift(prev[route[0]]);
      for (let i = 0; i < route.length - 1; i++) { const k = route[i] + '>' + route[i + 1]; loads[k] = (loads[k] || 0) + 1; }
      if (p.route && p.route[0] === p.hub && p.route[1] === route[1] && p.route.length === route.length) return true;
      const ok = !this.lost(); this.msg('D', p.hub, ok);
      if (ok) p.route = route;
      return ok;
    }
    // The dispatcher knows its own plans: load already committed on each link by parcels waiting at hubs.
    plannedLoads() {
      const loads = {};
      this.hubs.forEach(h => h.parcels.forEach(p => { const n = this.nextHopOf(p, h.id); if (n) { const k = h.id + '>' + n; loads[k] = (loads[k] || 0) + 1; } }));
      return loads;
    }
    replanAll() { const loads = {}; this.hubs.forEach(h => h.parcels.forEach(p => this.assign(p, loads))); this.replanNeeded = false; }
    centralControl() {
      if (this.tick % 10 === 0) { // 1 Hz status reports from every carrier and hub
        this.carriers.forEach(c => this.msg('C' + c.id, 'D', this.dispatcherUp));
        this.hubs.forEach(h => this.msg(h.id, 'D', this.dispatcherUp));
        if (this.dispatcherUp) {
          this.hubs.forEach(h => { if (!this.lost() && this.known.hub[h.id] !== h.up) { this.known.hub[h.id] = h.up; this.replanNeeded = true; } });
          this.edges.forEach(e => { if (!this.lost()) { const b = this.believedUp(e); if (this.known.edge[e.id] !== b) { this.known.edge[e.id] = b; this.replanNeeded = true; } } });
        }
      }
      if (!this.dispatcherUp) return;
      if (this.replanNeeded || (this.tick % this.p.replan === 0 && this.tick > 0)) this.replanAll();
      else if (this.tick % 10 === 5) { const loads = this.plannedLoads(); this.hubs.forEach(h => h.parcels.forEach(p => { if (!p.route) this.assign(p, loads); })); }
    }

    // ---------- carrier logic ----------
    nextHopOf(p, hubId) { if (!p.route) return null; const i = p.route.indexOf(hubId); return i >= 0 && i < p.route.length - 1 ? p.route[i + 1] : null; }
    prioSort(a, b) { return (b.prio - a.prio) || (a.t0 - b.t0); }
    pickLoad(u, v, cap) {
      if (this.mode === 'central') return u.parcels.filter(p => this.nextHopOf(p, u.id) === v.id).sort(this.prioSort).slice(0, cap);
      const a = u.adv[v.id]; if (!a || this.tick - a.t > STALE_TICKS) return [];
      const groups = {}; u.parcels.forEach(p => (groups[p.dest] = groups[p.dest] || []).push(p));
      const scored = [];
      for (const d in groups) {
        const Du = Math.min(u.D[d], 5000), Dv = Math.min(a.D[d] === undefined ? INF : a.D[d], 5000);
        const w = (groups[d].length - (a.Q[d] || 0)) + this.p.beta * (Du - Dv); // back-pressure + distance gradient
        if (w > 0) scored.push({ d, w });
      }
      scored.sort((x, y) => y.w - x.w);
      const out = [];
      for (const s of scored) { groups[s.d].sort(this.prioSort); for (const p of groups[s.d]) if (out.length < cap) out.push(p); }
      return out;
    }
    wantAt(v, u) { // how many parcels at v would like to cross to u
      if (this.mode === 'central') return this.dispatcherUp ? v.parcels.filter(p => this.nextHopOf(p, v.id) === u.id).length : 0;
      const b = u.adv[v.id]; return b && this.tick - b.t <= STALE_TICKS ? b.want : 0;
    }
    peerUp(u, v, e) {
      if (!e.up) return false;
      if (this.mode === 'central') return !this.dispatcherUp || this.knownEdgeOk(e);
      if (!this.believedUp(e)) return false;
      const a = u.adv[v.id]; return !!a && this.tick - a.t <= STALE_TICKS;
    }
    stepCarrier(c) {
      const m = MODES[c.mode], e = c.e;
      if (c.state === 'moving') {
        if (!e.up && !c.rev) { c.rev = true; const t = c.from; c.from = c.to; c.to = t; c.pos = 1 - c.pos; } // link cut mid-flight: return to base
        const step = m.speed * DT, cost = step * m.e;
        c.pos += step / e.len;
        if (m.battery) c.bat = Math.max(0, c.bat - cost);
        this.stats.energy += cost;
        if (c.pos >= 1) {
          c.pos = 1; c.at = c.to; c.rev = false;
          if (!c.at.up && e.up) { c.rev = true; this.stats.bounces++; const t = c.from; c.from = c.to; c.to = t; c.pos = 0; return; } // destination hub down: turn around
          c.state = 'waitDock'; c.vetoed = false;
        }
        return;
      }
      if (c.state === 'waitDock') {
        const h = c.at;
        if (h.dockBusy >= h.docks) { if (!c.vetoed) { this.stats.vetoes++; c.vetoed = true; } return; } // shield: dock exclusion
        h.dockBusy++; c.state = 'docking'; c.t = DOCK_TICKS;
        c.cargo.forEach(p => { p.hub = h.id; if (p.dest === h.id) this.deliver(p); else h.parcels.push(p); });
        c.cargo = []; return;
      }
      if (c.state === 'docking') { if (--c.t <= 0) { c.at.dockBusy--; c.state = 'idle'; c.vetoed = false; } return; }
      if (c.state === 'charging') { c.bat = Math.min(m.bat, c.bat + m.rate * DT); if (c.bat >= 0.97 * m.bat) c.state = 'idle'; return; }
      // idle at hub c.at: decide whether to carry, deadhead, or wait
      const u = c.at, v = this.other(e, u);
      if (!u.up || !e.up) return;
      if (m.battery && c.bat < 2 * e.len * m.e + 3) { c.state = 'charging'; return; } // shield: energy reserve = reach destination AND return to base
      if (!this.peerUp(u, v, e)) return;
      const load = this.pickLoad(u, v, m.cap);
      let go = load.length > 0;
      if (!go) {
        const want = this.wantAt(v, u);
        if (want > 0) {
          const need = Math.ceil(want / m.cap);
          const there = this.carriers.filter(k => k !== c && k.e === e && (k.state === 'moving' ? k.to === v : k.at === v)).length;
          go = there < need;
        }
      }
      if (!go) return;
      const dir = u === e.a ? 'ab' : 'ba';
      if (this.tick - e.last[dir] < HEADWAY_TICKS) { if (!c.vetoed) { this.stats.vetoes++; c.vetoed = true; } return; } // shield: lane headway
      load.forEach(p => u.parcels.splice(u.parcels.indexOf(p), 1));
      c.cargo = load; c.from = u; c.to = v; c.pos = 0; c.state = 'moving'; c.rev = false; e.last[dir] = this.tick;
    }

    // ---------- main step ----------
    step() {
      this.tick++;
      if (this.mode === 'mesh') this.meshControl(); else this.centralControl();
      this.carriers.forEach(c => this.stepCarrier(c));
      if (this.tick % 10 === 0) {
        // safety invariants: the shield must make these impossible
        this.hubs.forEach(h => { if (h.dockBusy > h.docks || h.dockBusy < 0) this.stats.violations++; });
        this.carriers.forEach(c => { if (MODES[c.mode].battery && c.bat <= 0) this.stats.violations++; });
        this.edges.forEach(e => ['ab', 'ba'].forEach(dir => {
          const ms = this.carriers.filter(c => c.e === e && c.state === 'moving' && !c.rev && ((c.from === e.a) === (dir === 'ab'))).map(c => c.pos).sort((x, y) => x - y);
          for (let i = 1; i < ms.length; i++) if ((ms[i] - ms[i - 1]) * e.len < MODES[e.mode].speed * 0.5) this.stats.violations++;
        }));
        let mx = 0, mn = '-'; for (const k in this.cnt) if (this.cnt[k] > mx) { mx = this.cnt[k]; mn = k; }
        this.busy = { node: mn, val: mx }; if (this.tick > 100 && mx > this.peakBusy.val) this.peakBusy = { node: mn, val: mx };
        this.cnt = {};
        this.recentDel = this.recentDel.filter(t => this.tick - t < 300);
        this.series.push({ t: this.tick * DT, backlog: this.backlog(), delivered: this.stats.delivered });
        if (this.series.length > 900) this.series.shift();
      }
    }

    summary() {
      const L = this.stats.lat.slice().sort((a, b) => a - b), n = L.length;
      let late = 0;
      const chk = p => { if ((this.tick - p.t0) * DT > p.deadline) late++; };
      this.hubs.forEach(h => h.parcels.forEach(chk)); this.carriers.forEach(c => c.cargo.forEach(chk));
      return {
        delivered: this.stats.delivered, spawned: this.stats.spawned,
        mean: n ? L.reduce((a, b) => a + b, 0) / n : 0, p95: n ? L[Math.floor(n * 0.95)] : 0,
        ontimePct: this.stats.spawned ? 100 * this.stats.ontime / this.stats.spawned : 0,
        backlog: this.backlog(), late, energyPerParcel: n ? this.stats.energy / n : 0,
        busy: this.busy, peakBusy: this.peakBusy, vetoes: this.stats.vetoes, violations: this.stats.violations, bounces: this.stats.bounces,
        thr: this.recentDel.length / 30,
      };
    }
  }

  // Runs both worlds on an identical parcel stream; the UI/bench applies every failure to both via each().
  class Duel {
    constructor(o) {
      this.o = Object.assign({ seed: 1, rate: 1.0 }, o || {});
      this.central = new World('central', this.o); this.mesh = new World('mesh', this.o);
      this.rng = mulberry32(this.o.seed * 31 + 5); this.rate = this.o.rate; this.tick = 0;
    }
    pick(list) { let r = this.rng(), s = 0; for (const [k, w] of list) { s += w; if (r <= s) return k; } return list[list.length - 1][0]; }
    spec() { return { src: this.pick(GRAPH.sources), dest: GRAPH.dests[Math.floor(this.rng() * GRAPH.dests.length)], prio: this.rng() < 0.25 ? 1 : 0 }; }
    burst(n) { for (let i = 0; i < n; i++) { const s = this.spec(); this.central.spawn(s); this.mesh.spawn(s); } }
    each(fn) { fn(this.central); fn(this.mesh); }
    step() {
      this.tick++;
      const p = this.rate * DT / 2; let k = 0; // two Bernoulli trials per tick ~ Poisson(rate*DT)
      for (let i = 0; i < 2; i++) if (this.rng() < p) k++;
      if (k) this.burst(k);
      this.central.step(); this.mesh.step();
    }
  }

  const API = { World, Duel, GRAPH, MODES, mulberry32, DT };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.LogiMesh = API;
})(typeof window !== 'undefined' ? window : globalThis);
