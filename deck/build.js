// ByteBonds — LogiMesh deck for KPIT K-Impact 2.0 (college round). Run: NODE_PATH=$PWD/node_modules node build.js
// Interactive for live presenting: click-by-click builds (fade), slide fades, live-demo links + QR, embedded backup demo video.
const pptxgen = require('pptxgenjs');
const JSZip = require('jszip');
const fs = require('fs');
const path = require('path');
// Optional: writes the palette into the PPTX theme. Needs the Claude pptx skill's helper; the deck still builds without it.
let applyTheme = async () => {};
try { ({ applyTheme } = require(process.env.APPLY_THEME || '/Users/navdeepcn/Library/Application Support/Claude/local-agent-mode-sessions/skills-plugin/e68466c7-f499-4c23-9c56-12eeb648f65d/d5329ab7-8687-4718-9faf-7ce4acc75e16/skills/pptx/scripts/apply_theme.js')); } catch (e) { /* helper not available */ }

const R = JSON.parse(fs.readFileSync(path.join(__dirname, '../prototype/results.json'), 'utf8'));
const SHOT = path.join(__dirname, '../shots/panels2.png');
const QR = path.join(__dirname, 'qr.png');
const VIDEO = path.join(__dirname, '../video/demo.mp4');
const POSTER = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '../video/poster.jpg')).toString('base64'); // pptxgenjs needs the video cover as a base64 data URI
const OUT = path.join(__dirname, 'ByteBonds_LogiMesh_K-Impact2.pptx');
const DEMO_URL = 'https://navdeepcodes.github.io/logimesh/prototype/index.html';

// ---- measured numbers (all read from the benchmark output, never typed by hand) ----
const S = R.scenarios, rd = x => Math.round(x);
const N = {
  hC: rd(S.healthy.central.delivered), hM: rd(S.healthy.mesh.delivered),
  dC: rd(S.dispatcher.central.delivered), dM: rd(S.dispatcher.mesh.delivered),
  cC: rd(S.compound.central.delivered), cM: rd(S.compound.mesh.delivered),
};
N.lossPct = Math.round(100 * (1 - N.dC / N.dM));
N.gainPct = Math.round(100 * (N.dM / N.dC - 1));
N.runs = Object.keys(S).length * R.config.seeds * 2 + R.scaling.length * R.config.seeds * 2;
N.viol = Object.values(S).reduce((s, x) => s + x.central.violations + x.mesh.violations, 0) + R.scaling.reduce((s, x) => s + x.central.violations + x.mesh.violations, 0);

// ---- identity: white, navy text, one teal accent ----
const C = { NAVY: '14213D', INK: '1F2937', GREY: '6B7280', LIGHT: 'F3F5F8', RULE: 'D9DEE5', TEAL: '0F766E', TEALL: 'E3F3F0', SLATE: '8A97A8', RED: 'B42318', WHITE: 'FFFFFF', ROAD: '64748B', AMR: '2F6FB5', AIR: '7C6FD6' };
const FONT = 'Calibri';
const FOOT = 'ByteBonds   |   Nitte Meenakshi Institute of Technology   |   K-Impact 2.0';
const THEME = { name: 'ByteBonds LogiMesh', headFontFace: FONT, bodyFontFace: FONT, colors: { dk1: C.INK, lt1: C.WHITE, dk2: C.NAVY, lt2: C.LIGHT, accent1: C.TEAL, accent2: C.SLATE, accent3: C.AMR, accent4: C.AIR, accent5: C.RED, accent6: C.ROAD, hlink: C.TEAL, folHlink: C.AIR } };

const GRAPH = {
  hubs: { S1: [70, 90], S2: [70, 290], S3: [70, 490], X1: [270, 170], X2: [270, 410], Y1: [500, 100], GT: [500, 290], Y2: [500, 480], W1: [730, 190], W2: [730, 400], L1: [930, 80], L2: [930, 230], L3: [930, 380], L4: [930, 510] },
  edges: [['S1', 'X1', 'road'], ['S2', 'X1', 'road'], ['S2', 'X2', 'road'], ['S3', 'X2', 'road'], ['X1', 'GT', 'road'], ['X2', 'GT', 'road'], ['X1', 'Y1', 'road'], ['X2', 'Y2', 'road'],
    ['Y1', 'W1', 'amr'], ['GT', 'W1', 'amr'], ['GT', 'W2', 'amr'], ['Y2', 'W2', 'amr'], ['W1', 'L1', 'amr'], ['W1', 'L2', 'amr'], ['W2', 'L3', 'amr'], ['W2', 'L4', 'amr'], ['W1', 'W2', 'amr'], ['L2', 'L3', 'amr'],
    ['S1', 'Y1', 'air'], ['S3', 'Y2', 'air'], ['X1', 'W1', 'air'], ['X2', 'W2', 'air'], ['Y1', 'L1', 'air'], ['Y2', 'L4', 'air']],
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
pres.title = 'LogiMesh — ByteBonds — K-Impact 2.0';
pres.author = 'ByteBonds';
pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

pres.defineSlideMaster({ title: 'COVER', background: { color: C.WHITE } });
pres.defineSlideMaster({
  title: 'CONTENT', background: { color: C.WHITE },
  objects: [
    { text: { text: FOOT, options: { x: 0.6, y: 7.05, w: 8, h: 0.25, fontFace: FONT, fontSize: 10, color: C.GREY, margin: 0 } } },
    { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.95, w: 12.1, h: 0.7, fontFace: FONT, fontSize: 36, bold: true, color: C.NAVY, valign: 'top', align: 'left', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: 11.9, y: 7.05, w: 0.83, h: 0.25, fontFace: FONT, fontSize: 10, color: C.GREY, align: 'right' },
});

// ---- click-by-click builds ----
// Everything drawn while step(n) is active is named "STEPn:k"; after writing, build.js turns each STEP group into one on-click fade-in.
let CUR = 0, CNT = 0;
const step = n => { CUR = n; };
function track(s) {
  const wrap = (m, optIdx) => { const f = s[m].bind(s); s[m] = (...a) => { if (CUR) { a[optIdx] = Object.assign({}, a[optIdx], { objectName: 'STEP' + CUR + ':' + (++CNT) }); } return f(...a); }; };
  wrap('addText', 1); wrap('addShape', 1); wrap('addImage', 0); wrap('addChart', 2); wrap('addTable', 1);
}
const newSlide = (master, sec) => { pres.addSection({ title: sec }); const s = pres.addSlide({ masterName: master, sectionTitle: sec }); track(s); step(0); return s; };

// ---- helpers ----
const T = (s, text, o) => s.addText(text, Object.assign({ isTextBox: true, margin: 0, fontFace: FONT, color: C.INK, fontSize: 14, valign: 'top' }, o));
const section = (s, label) => T(s, label, { x: 0.6, y: 0.3, w: 9.5, h: 0.55, fontSize: 28, bold: true, color: C.TEAL });
const head = (s, text, x, y, w) => T(s, text, { x, y, w, h: 0.36, fontSize: 17, bold: true, color: C.NAVY });
function seg(s, x1, y1, x2, y2, o) { // straight line; arrowheads only on axis-aligned segments
  const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
  s.addShape(pres.shapes.LINE, { x, y, w, h, flipH: x2 < x1 && h === 0, flipV: ((x2 - x1) * (y2 - y1) < 0) || (w === 0 && y2 < y1), line: Object.assign({ color: C.GREY, width: 1.5 }, o) });
}
const rect = (s, x, y, w, h, o) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, Object.assign({ x, y, w, h, rectRadius: 0.06, fill: { color: C.WHITE }, line: { color: C.RULE, width: 1 } }, o));
const bullets = (items, o) => items.map((t, i) => ({ text: t, options: Object.assign({ bullet: { indent: 14 }, breakLine: i < items.length - 1, paraSpaceAfter: 5 }, o) }));
function demoButton(s, x, y, w, h, label) { // hyperlinked text renders in the theme link colour (teal), so the button is a light-teal pill with teal text
  rect(s, x, y, w, h, { rectRadius: 0.12, fill: { color: C.TEALL }, line: { color: C.TEAL, width: 1.5 } });
  s.addText([{ text: label, options: { hyperlink: { url: DEMO_URL, tooltip: 'Open the live LogiMesh prototype' }, bold: true } }], { isTextBox: true, x, y, w, h, margin: 0, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 15, color: C.TEAL });
}

// ======================= 1 · TITLE / PARTICIPANT INFORMATION =======================
{
  const s = newSlide('COVER', 'Participant & topic');
  s.addShape(pres.shapes.RECTANGLE, { x: 7.55, y: 0, w: 5.783, h: 7.5, fill: { color: C.NAVY }, line: { color: C.NAVY, width: 0 } });

  T(s, 'K-Impact 2.0   |   Phase 1   |   College round', { x: 0.7, y: 0.75, w: 6.5, h: 0.3, fontSize: 14, color: C.GREY });
  T(s, 'LogiMesh', { x: 0.7, y: 1.3, w: 6.5, h: 1.1, fontSize: 60, bold: true, color: C.NAVY });
  T(s, 'Packet-switched logistics\nfor software-defined fleets', { x: 0.7, y: 2.5, w: 6.2, h: 0.9, fontSize: 24, color: C.TEAL });

  const rows = [
    ['Team', 'ByteBonds', 0.4],
    ['Members', 'Ganga Parameshwari   ·   Raksha\nNavdeep C N   ·   Shaad Shaikh', 0.7],
    ['College', 'Nitte Meenakshi Institute of Technology', 0.4],
    ['Problem', 'Decentralized Multi-Agent Coordination\nfor Autonomous Logistics', 0.7],
    ['Themes', 'AI Systems · Simulation · Mobility · Energy', 0.4],
  ];
  let y = 3.8;
  rows.forEach(([k, v, h]) => {
    T(s, k, { x: 0.7, y: y + 0.02, w: 1.4, h: 0.3, fontSize: 13, bold: true, color: C.GREY });
    T(s, v, { x: 2.1, y, w: 5.2, h, fontSize: 16, bold: k === 'Team' });
    y += h + 0.22;
  });

  // the plant network, drawn natively on the navy panel
  const X0 = 8.05, Y0 = 1.25, W = 4.75, H = 4.6;
  const P = id => { const [x, y] = GRAPH.hubs[id]; return [X0 + (x - 70) / 860 * W, Y0 + (y - 80) / 430 * H]; };
  const ec = { road: '8FA3BC', amr: '5B9BD5', air: 'B8A9FF' };
  GRAPH.edges.forEach(([a, b, m]) => {
    const cut = (a === 'X1' && b === 'GT'), [x1, y1] = P(a), [x2, y2] = P(b);
    seg(s, x1, y1, x2, y2, { color: cut ? 'F87171' : ec[m], width: m === 'road' ? 3 : m === 'amr' ? 2 : 1.25, dashType: cut ? 'sysDot' : m === 'air' ? 'dash' : 'solid' });
  });
  const cx = (P('X1')[0] + P('GT')[0]) / 2, cy = (P('X1')[1] + P('GT')[1]) / 2;
  T(s, '×', { x: cx - 0.15, y: cy - 0.2, w: 0.3, h: 0.35, align: 'center', valign: 'middle', fontSize: 20, bold: true, color: 'F87171' });
  Object.keys(GRAPH.hubs).forEach(id => {
    const [px, py] = P(id), d = 0.34, line = id[0] === 'L', sup = id[0] === 'S';
    s.addShape(pres.shapes.OVAL, { x: px - d / 2, y: py - d / 2, w: d, h: d, fill: { color: C.NAVY }, line: { color: line ? '5EEAD4' : sup ? 'F1C27D' : 'E5E7EB', width: 1.75 } });
    T(s, id, { x: px - d / 2, y: py - d / 2, w: d, h: d, align: 'center', valign: 'middle', fontSize: 8, bold: true, color: C.WHITE });
  });
  T(s, [{ text: 'Road  ', options: { color: ec.road, bold: true } }, { text: '   AMR  ', options: { color: ec.amr, bold: true } }, { text: '   Drone  ', options: { color: ec.air, bold: true } }, { text: '   Cut link', options: { color: 'F87171', bold: true } }], { x: 8.05, y: 6.2, w: 4.75, h: 0.3, fontSize: 12 });
  T(s, 'Parcels hop from hub to hub. No central dispatcher.', { x: 8.05, y: 6.6, w: 4.75, h: 0.3, fontSize: 13, color: 'CBD5E1' });
  s.addNotes('Introduce the team: Ganga Parameshwari, Raksha, Navdeep C N and Shaad Shaikh from Nitte Meenakshi Institute of Technology, team ByteBonds. One-liner: LogiMesh moves goods the way the internet moves packets. Our themes are AI Systems, Simulation, Mobility and Energy. The picture on the right is a plant: suppliers on the left, assembly lines on the right, with trucks, AMRs and drones between them. One link is cut (red) and parcels simply route around it. There is no dispatcher in this picture; that is the whole idea.\n\nNo clicks on this slide.');
}

// ======================= 2 · PROBLEM DEFINITION =======================
{
  const s = newSlide('CONTENT', 'Problem definition');
  section(s, '2   Problem definition');
  s.addText('One dispatcher is a single point of failure', { placeholder: 'title' });

  const RX = 6.8;
  head(s, 'The problem', RX, 1.8, 5.9);
  T(s, 'Plants and yards move parts between suppliers, cross-docks, warehouses and line-side stations using a mixed fleet of trucks, AMRs and drones. A central dispatcher plans every route, so when it, a link or a hub fails, the flow stops and the assembly line starves.', { x: RX, y: 2.15, w: 5.93, h: 1.5, fontSize: 14 });

  // click 1: how it works today
  step(1);
  rect(s, 0.6, 1.8, 5.5, 3.75, { fill: { color: C.LIGHT }, line: { color: C.LIGHT, width: 0 } });
  const dx = 3.35, dy = 2.55;
  rect(s, dx - 1.05, dy - 0.3, 2.1, 0.6, { fill: { color: C.NAVY }, line: { color: C.NAVY, width: 0 } });
  T(s, 'Central dispatcher', { x: dx - 1.05, y: dy - 0.3, w: 2.1, h: 0.6, align: 'center', valign: 'middle', fontSize: 14, bold: true, color: C.WHITE });
  const xs = [1.0, 1.75, 2.5, 3.275, 4.05, 4.8, 5.55], ky = [4.2, 3.95, 4.2, 3.95, 4.2, 3.95, 4.2], kind = ['road', 'amr', 'air', 'road', 'amr', 'air', 'road'];
  const col = { road: C.ROAD, amr: C.AMR, air: C.AIR };
  xs.forEach((x, i) => seg(s, dx, dy + 0.3, x, ky[i] - 0.14, { color: 'A8B3C2', width: 1, dashType: 'dash' }));
  xs.forEach((x, i) => {
    const m = kind[i], y = ky[i];
    if (m === 'road') s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - 0.17, y: y - 0.1, w: 0.34, h: 0.2, rectRadius: 0.03, fill: { color: col[m] }, line: { color: C.LIGHT, width: 0.5 } });
    else if (m === 'amr') s.addShape(pres.shapes.OVAL, { x: x - 0.13, y: y - 0.13, w: 0.26, h: 0.26, fill: { color: col[m] }, line: { color: C.LIGHT, width: 0.5 } });
    else s.addShape(pres.shapes.DIAMOND, { x: x - 0.15, y: y - 0.15, w: 0.3, h: 0.3, fill: { color: col[m] }, line: { color: C.LIGHT, width: 0.5 } });
  });
  T(s, 'Trucks, AMRs and drones all depend on one node for every route, re-plan and failure report.', { x: 0.9, y: 4.65, w: 4.9, h: 0.7, fontSize: 14, color: C.GREY, align: 'center' });

  // click 2: the dispatcher fails
  step(2);
  s.addShape(pres.shapes.OVAL, { x: dx + 0.8, y: dy - 0.48, w: 0.34, h: 0.34, fill: { color: C.RED }, line: { color: C.LIGHT, width: 1.5 } });
  T(s, '×', { x: dx + 0.8, y: dy - 0.5, w: 0.34, h: 0.34, align: 'center', valign: 'middle', fontSize: 16, bold: true, color: C.WHITE });
  T(s, '−' + N.lossPct + '%', { x: 0.6, y: 5.8, w: 1.7, h: 0.7, fontSize: 40, bold: true, color: C.RED });
  T(s, 'fewer parcels delivered when the dispatcher fails (our simulation, identical demand)', { x: 2.4, y: 5.85, w: 3.7, h: 0.7, fontSize: 14 });

  // click 3: what a solution must do
  step(3);
  head(s, 'A solution must', RX, 3.9, 2.9);
  T(s, bullets(['Route parcels with no central controller', 'Self-heal when a link, hub or carrier fails', 'Meet priority and just-in-time deadlines', 'Be battery- and energy-aware', 'Never violate a safety limit']), { x: RX, y: 4.25, w: 2.85, h: 2.5, fontSize: 13 });
  head(s, 'Constraints', 9.9, 3.9, 2.8);
  T(s, bullets(['Mixed fleet: different speed, capacity, battery', 'Lossy, delayed communication', 'Local, real-time compute only', 'Software layer, no hardware change', 'Automotive JIT: a late part stops the line']), { x: 9.9, y: 4.25, w: 2.83, h: 2.5, fontSize: 13 });
  s.addNotes('Frame the pain in automotive terms: a line-side station that does not get its part on time stops the line. Read "The problem" first.\n\nClick 1: how it works today, with one dispatcher feeding every truck, robot and drone.\nClick 2: the dispatcher fails. Pause for effect, then the number: from our own simulation, a central network delivers about a third fewer parcels at the same demand.\nClick 3: what a solution must do and the constraints. They follow directly from the problem statement: decentralized, heterogeneous, resilient.');
}

// ======================= 3 · PROPOSED SOLUTION & EXECUTION PLAN =======================
{
  const s = newSlide('CONTENT', 'Solution & plan');
  section(s, '3   Proposed solution and execution plan');
  s.addText('Route parcels like the internet routes packets', { placeholder: 'title' });

  const cols = [[0.72, 3.4], [4.32, 2.8], [7.32, 5.3]];
  rect(s, 0.6, 1.8, 12.13, 0.52, { rectRadius: 0.02, fill: { color: C.NAVY }, line: { color: C.NAVY, width: 0 } });
  ['In a computer network', 'In LogiMesh', 'How it works'].forEach((t, i) => T(s, t, { x: cols[i][0], y: 1.8, w: cols[i][1], h: 0.52, fontSize: 14, bold: true, color: C.WHITE, valign: 'middle' }));
  const rows = [
    ['Packet', 'Parcel', 'Destination, priority and deadline travel in its header'],
    ['Router', 'Hub', 'Own queue and own routing table, nothing global'],
    ['Link', 'Truck, AMR or drone', 'Different speed, capacity and energy cost per hop'],
    ['Routing protocol (RIP, back-pressure)', 'Gossip and back-pressure', 'Neighbours only, once a second, with poisoned reverse'],
    ['QoS / firewall', 'Safety shield', 'Dock, lane headway, battery and no-fly checks'],
  ];
  rows.forEach((r, i) => {
    step(i + 1); // one click per row
    const y = 2.32 + i * 0.52;
    T(s, r[0], { x: cols[0][0], y, w: cols[0][1], h: 0.52, fontSize: 14, color: C.GREY, valign: 'middle' });
    T(s, r[1], { x: cols[1][0], y, w: cols[1][1], h: 0.52, fontSize: 14, bold: true, color: C.TEAL, valign: 'middle' });
    T(s, r[2], { x: cols[2][0], y, w: cols[2][1], h: 0.52, fontSize: 14, valign: 'middle' });
    seg(s, 0.6, y + 0.52, 12.73, y + 0.52, { color: C.RULE, width: 0.75 });
  });

  step(6);
  head(s, 'Execution plan', 0.6, 5.2, 4);
  const steps = [['Model the plant as a graph of hubs and carriers', true], ['Design the protocol: gossip, back-pressure, shield', true], ['Validate: ' + Object.keys(S).length + ' fault scenarios × ' + R.config.seeds + ' random seeds', true], ['Pilot on a plant digital twin', false]];
  const sx = 0.6, sw = 12.13 / 4, my = 5.68;
  seg(s, sx + 0.17, my + 0.17, sx + sw * 3 + 0.17, my + 0.17, { color: C.RULE, width: 2 });
  steps.forEach(([t, done], i) => {
    const x = sx + i * sw;
    s.addShape(pres.shapes.OVAL, { x, y: my, w: 0.34, h: 0.34, fill: { color: done ? C.TEAL : C.WHITE }, line: { color: C.TEAL, width: 2 } });
    T(s, done ? '✓' : String(i + 1), { x, y: my, w: 0.34, h: 0.34, align: 'center', valign: 'middle', fontSize: 12, bold: true, color: done ? C.WHITE : C.TEAL });
    T(s, done ? 'Completed' : 'Next', { x, y: my + 0.45, w: 1.6, h: 0.26, fontSize: 12, bold: true, color: done ? C.TEAL : C.GREY });
    T(s, t, { x, y: my + 0.72, w: sw - 0.3, h: 0.6, fontSize: 13 });
  });
  s.addNotes('This is the core idea. Ask the room: how does the internet get a packet across the world with no one planning its route? Each router only decides the next hop.\n\nClicks 1 to 5: reveal one row at a time. Packet = parcel (destination, priority and deadline travel with it). Router = hub (own queue and routing table). Link = truck, AMR or drone. Routing protocol = gossip and back-pressure. QoS/firewall = safety shield.\nClick 6: the plan. The first three steps are finished and measured; the digital-twin pilot is next.');
}

// ======================= 4 · TECHNICAL DESIGN =======================
{
  const s = newSlide('CONTENT', 'Technical design');
  section(s, '4   Technical design');
  s.addText('How a parcel finds its way', { placeholder: 'title' });

  const LX = 0.6, LW = 12.13;
  [[1.75, 'Control plane', 'runs every 1 s'], [3.4, 'Data plane', 'runs every 0.1 s']].forEach(([y, a, b]) => {
    rect(s, LX, y, LW, 1.5, { fill: { color: C.LIGHT }, line: { color: C.LIGHT, width: 0 } });
    T(s, [{ text: a, options: { bold: true, color: C.NAVY, fontSize: 14, breakLine: true } }, { text: b, options: { color: C.GREY, fontSize: 12 } }], { x: LX + 0.2, y: y + 0.52, w: 1.4, h: 0.5 });
  });
  const stepBox = (x, y, w, title, body, o) => {
    rect(s, x, y, w, 1.0, Object.assign({ fill: { color: C.WHITE }, line: { color: 'C5CDD8', width: 1 } }, o && o.frame));
    T(s, title, { x: x + 0.14, y: y + 0.1, w: w - 0.28, h: 0.3, fontSize: 14, bold: true, color: C.NAVY });
    T(s, body, { x: x + 0.14, y: y + 0.42, w: w - 0.28, h: 0.55, fontSize: 12, color: C.GREY });
  };
  const cy = 2.0, cw = 3.2, cxs = [1.95, 5.55, 9.15];
  step(1); // control plane
  stepBox(cxs[0], cy, cw, '1  Measure', 'Queue behind each outgoing link, smoothed into a delay estimate (EWMA)');
  stepBox(cxs[1], cy, cw, '2  Gossip', 'Send cost-to-destination vector to neighbours, with poisoned reverse');
  stepBox(cxs[2], cy, cw, '3  Update table', 'Refresh cost and next hop; drop neighbours silent for more than 3.5 s');
  [0, 1].forEach(i => seg(s, cxs[i] + cw, cy + 0.5, cxs[i + 1], cy + 0.5, { color: C.TEAL, width: 2, endArrowType: 'triangle' }));
  const dy = 3.65, dw = 2.3, dxs = [1.95, 4.63, 7.31, 9.99];
  step(2); // data plane
  stepBox(dxs[0], dy, dw, 'A  Parcel arrives', 'Joins the hub queue, carrying its destination header');
  stepBox(dxs[1], dy, dw, 'B  Score next hops', 'w = (Qu − Qv) + β (Du − Dv)');
  stepBox(dxs[2], dy, dw, 'C  Safety shield', 'Dock, headway, battery and no-fly checks: go or veto', { frame: { fill: { color: C.TEALL }, line: { color: C.TEAL, width: 1.5 } } });
  stepBox(dxs[3], dy, dw, 'D  Carrier moves it', 'Truck, AMR or drone takes it one hop');
  [0, 1, 2].forEach(i => seg(s, dxs[i] + dw, dy + 0.5, dxs[i + 1], dy + 0.5, { color: C.NAVY, width: 2, endArrowType: 'triangle' }));
  step(3); // the two couplings between the planes
  seg(s, 3.3, dy, 3.3, cy + 1.0, { color: C.GREY, width: 1.25, dashType: 'dash', endArrowType: 'triangle' });
  T(s, 'queue sizes', { x: 3.42, y: 3.17, w: 0.95, h: 0.24, fontSize: 11, italic: true, color: C.GREY, fill: { color: C.WHITE }, align: 'center', valign: 'middle' });
  seg(s, 10.75, cy + 1.0, 10.75, 3.28, { color: C.GREY, width: 1.25, dashType: 'dash' });
  seg(s, 10.75, 3.28, 5.78, 3.28, { color: C.GREY, width: 1.25, dashType: 'dash' });
  seg(s, 5.78, 3.28, 5.78, dy, { color: C.GREY, width: 1.25, dashType: 'dash', endArrowType: 'triangle' });
  T(s, 'routing table', { x: 7.9, y: 3.16, w: 1.05, h: 0.24, fontSize: 11, italic: true, color: C.GREY, fill: { color: C.WHITE }, align: 'center', valign: 'middle' });
  step(4); // repeat until delivered
  seg(s, 12.29, dy + 0.5, 12.55, dy + 0.5, { color: C.NAVY, width: 1.25 });
  seg(s, 12.55, dy + 0.5, 12.55, 5.35, { color: C.NAVY, width: 1.25 });
  seg(s, 12.55, 5.35, 3.1, 5.35, { color: C.NAVY, width: 1.25, dashType: 'dash' });
  seg(s, 3.1, 5.35, 3.1, dy + 1.0, { color: C.NAVY, width: 1.25, dashType: 'dash', endArrowType: 'triangle' });
  T(s, 'Next hub: repeat until the parcel is delivered', { x: 7.6, y: 5.4, w: 4.95, h: 0.25, fontSize: 11, italic: true, color: C.GREY, align: 'right' });

  step(5);
  const by = 5.8;
  head(s, 'Algorithms', 0.6, by, 3);
  T(s, 'Distance-vector routing with poisoned reverse [2]\nShortest-path-biased back-pressure [1][3]\nQueue-delay-aware link cost, EWMA-smoothed', { x: 0.6, y: by + 0.34, w: 4.4, h: 0.85, fontSize: 12.5 });
  head(s, 'Stack', 5.3, by, 3);
  T(s, 'JavaScript simulation engine\nHTML5 Canvas live dashboard\nNode.js seeded, reproducible benchmark', { x: 5.3, y: by + 0.34, w: 3.7, h: 0.85, fontSize: 12.5 });
  head(s, 'Implementation plan', 9.3, by, 3.4);
  T(s, [{ text: 'Done: engine, dashboard, benchmark', options: { breakLine: true } }, { text: 'Next: digital-twin / ROS 2 bridge', options: { breakLine: true } }, { text: 'Next: VDA 5050 fleet adapters' }], { x: 9.3, y: by + 0.34, w: 3.43, h: 0.85, fontSize: 12.5 });
  s.addNotes('Build the diagram one layer at a time.\n\nClick 1: the control plane, once a second. Each hub measures the queue behind each outgoing link, gossips its cost-to-destination to neighbours (poisoned reverse kills routing loops), and updates its table.\nClick 2: the data plane, every tenth of a second. A parcel joins a queue, the hub scores each next hop, the safety shield checks dock, headway, battery and no-fly, and a carrier moves it.\nClick 3: the only two couplings between the planes: queue sizes go up, the routing table comes down.\nClick 4: the loop. Repeat at the next hub until delivery.\nClick 5: algorithms, stack and plan. Everything shown is implemented in the working prototype.');
}

// ======================= 5 · FEASIBILITY & INNOVATION =======================
{
  const s = newSlide('CONTENT', 'Feasibility & innovation');
  section(s, '5   Feasibility and innovation');
  s.addText('Control load stays flat as the fleet grows', { placeholder: 'title' });

  step(1);
  const carriers = [42, 84, 168];
  const labels = R.scaling.map((x, i) => x.fleet + '× fleet (' + carriers[i] + ' carriers)');
  head(s, 'Busiest node, messages per second', 0.6, 1.8, 6.5);
  s.addChart(pres.charts.BAR, [
    { name: 'Central dispatcher', labels, values: R.scaling.map(x => rd(x.central.peakNodeLoad)) },
    { name: 'LogiMesh (busiest hub)', labels, values: R.scaling.map(x => rd(x.mesh.peakNodeLoad)) },
  ], {
    x: 0.5, y: 2.15, w: 6.7, h: 4.2, barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 60, chartColors: [C.SLATE, C.TEAL],
    showLegend: true, legendPos: 'b', legendColor: C.INK, legendFontSize: 12, legendFontFace: '+mn-lt',
    showValue: true, dataLabelColor: C.INK, dataLabelFontSize: 13, dataLabelFontBold: true, dataLabelPosition: 'outEnd', dataLabelFontFace: '+mn-lt',
    catAxisLabelColor: C.GREY, catAxisLabelFontSize: 12, catAxisLabelFontFace: '+mn-lt', valAxisLabelColor: C.GREY, valAxisLabelFontSize: 12, valAxisLabelFontFace: '+mn-lt',
    valGridLine: { color: C.RULE, size: 0.5 }, catGridLine: { style: 'none' }, valAxisMaxVal: 300, valAxisMinVal: 0, valAxisMajorUnit: 100, catAxisLineShow: false, valAxisLineShow: false,
  });
  T(s, 'Healthy network, demand scaled with fleet size, mean of ' + R.config.seeds + ' random seeds.', { x: 0.6, y: 6.45, w: 6.6, h: 0.3, fontSize: 12, color: C.GREY });

  const RX = 7.8, RW = 4.93;
  step(2);
  head(s, 'Technical feasibility', RX, 1.8, RW);
  T(s, bullets(['Runs today: a working simulator and a reproducible benchmark', 'Each hub uses only its own queues and its neighbours’ vectors', 'Needs only a message channel between neighbours; adapters can wrap existing fleet APIs']), { x: RX, y: 2.15, w: RW, h: 1.9, fontSize: 14 });
  const usp = [['Routing, not dispatching', ' – packet-switching ideas applied to a mixed physical fleet'], ['No single point of failure', ' – keeps delivering when a planner would stop'], ['Safety as a separate local layer', ' – planning can fail, safety invariants still hold'], ['Energy as a first-class input', ' – one Eco weight trades speed for energy']];
  step(3);
  head(s, 'Innovation and USP', RX, 4.15, RW);
  usp.forEach(([a, b], i) => {
    step(i < 2 ? 3 : 4);
    const y = 4.55 + i * 0.58;
    T(s, String(i + 1) + '.', { x: RX, y, w: 0.35, h: 0.5, fontSize: 14, bold: true, color: C.TEAL });
    T(s, [{ text: a, options: { bold: true } }, { text: b }], { x: RX + 0.38, y, w: RW - 0.38, h: 0.55, fontSize: 14 });
  });
  s.addNotes('Scalability in one picture.\n\nClick 1: the chart. As the fleet grows from 42 to 168 carriers, the load on the busiest node of a central network grows with it, from about 80 to about 260 messages a second, because every carrier reports to the dispatcher. In LogiMesh the busiest node stays at about 12, because a hub only talks to its neighbours.\nClick 2: why it is feasible today: it runs.\nClick 3: the first two USPs. Click 4: the last two. Mention that energy numbers are relative units, not measurements.');
}

// ======================= 6 · EXPECTED OUTCOME — RESULTS & PROTOTYPE =======================
{
  const s = newSlide('CONTENT', 'Results & prototype');
  section(s, '6   Expected outcome: prototype and results');
  s.addText('It keeps delivering when the dispatcher fails', { placeholder: 'title' });
  demoButton(s, 10.15, 0.38, 2.58, 0.5, '▶  Open live demo');

  const iw = 7.5, ih = iw * 1135 / 2934;
  s.addShape(pres.shapes.RECTANGLE, { x: 0.6, y: 1.8, w: iw, h: ih, fill: { color: C.NAVY }, line: { color: C.RULE, width: 1 } });
  s.addImage({ path: SHOT, x: 0.6, y: 1.8, w: iw, h: ih });
  T(s, 'Live prototype: dispatcher outage, same demand on both sides', { x: 0.6, y: 1.8 + ih + 0.08, w: iw, h: 0.3, fontSize: 12, color: C.GREY });

  const RX = 8.5, RW = 4.23;
  step(1);
  head(s, 'Parcels delivered in 300 s', RX, 1.8, RW);
  const cl = ['Healthy', 'Dispatcher out', 'Compound'];
  s.addChart(pres.charts.BAR, [
    { name: 'Central planner', labels: cl, values: [N.hC, N.dC, N.cC] },
    { name: 'LogiMesh', labels: cl, values: [N.hM, N.dM, N.cM] },
  ], {
    x: RX - 0.1, y: 2.1, w: RW + 0.1, h: 3.2, barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 45, chartColors: [C.SLATE, C.TEAL],
    showLegend: true, legendPos: 'b', legendColor: C.INK, legendFontSize: 12, legendFontFace: '+mn-lt',
    showValue: true, dataLabelColor: C.INK, dataLabelFontSize: 12, dataLabelFontBold: true, dataLabelPosition: 'outEnd', dataLabelFontFace: '+mn-lt',
    catAxisLabelColor: C.GREY, catAxisLabelFontSize: 12, catAxisLabelFontFace: '+mn-lt', valAxisHidden: true,
    valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, valAxisMaxVal: 320, valAxisMinVal: 0, catAxisLineShow: false,
  });
  const sy = 5.35, sw = iw / 3;
  [['≈ parity', 'healthy: ' + N.hC + ' vs ' + N.hM + ' delivered', C.NAVY], ['+' + N.gainPct + '%', 'dispatcher outage: ' + N.dM + ' vs ' + N.dC + ' delivered', C.TEAL], [String(N.viol), 'safety violations in ' + N.runs + ' simulated runs', C.NAVY]].forEach(([big, lab, col], i) => {
    step(2 + i); // each stat on its own click
    T(s, big, { x: 0.6 + i * sw, y: sy, w: sw - 0.2, h: 0.65, fontSize: 32, bold: true, color: col });
    T(s, lab, { x: 0.6 + i * sw, y: sy + 0.68, w: sw - 0.3, h: 0.65, fontSize: 13, color: C.GREY });
  });
  step(5);
  head(s, 'Honest read', RX, 5.4, RW);
  T(s, 'For single link, hub or storm faults the two are near parity: a strong central planner copes. LogiMesh pulls ahead when the planner itself fails or the fleet outgrows it.', { x: RX, y: 5.75, w: RW, h: 1.1, fontSize: 13 });
  s.addNotes('Switch to the live demo now: click "Open live demo" (top right). Press Guided demo and talk over it: healthy, two links cut, storm, dispatcher down. If the browser will not load, jump to the last slide (backup recording).\n\nThen come back and use the clicks:\nClick 1: the numbers behind it, parcels delivered in 300 simulated seconds across ten seeds.\nClick 2: healthy network is parity. Click 3: in a dispatcher outage LogiMesh delivers 46% more. Click 4: zero safety violations in 220 runs.\nClick 5: the honest read. For single faults a strong central planner copes about as well; our advantage is when the planner fails, and at scale.');
}

// ======================= 7 · IMPACT, FUTURE SCOPE & REFERENCES =======================
{
  const s = newSlide('CONTENT', 'Impact & scope');
  section(s, '6   Expected outcome: impact and future scope');
  s.addText('Real-world impact and future scope', { placeholder: 'title' });

  step(1);
  head(s, 'Real-world impact', 0.6, 1.8, 3.8);
  const imp = [['Resilience', 'No dispatcher outage can stall the line.'], ['Just-in-time supply', 'Priority and deadline headers protect line-side delivery.'], ['Energy', 'The Eco weight shifts load to cheaper carriers.'], ['Fits the stack', 'A software layer over existing AMR, truck and drone fleets.']];
  T(s, imp.flatMap(([a, b], i) => [{ text: a, options: { bold: true, color: C.NAVY, breakLine: true } }, { text: b, options: { breakLine: i < imp.length - 1, paraSpaceAfter: 10 } }]), { x: 0.6, y: 2.2, w: 3.85, h: 3.6, fontSize: 14 });

  step(2);
  head(s, 'Future scope', 4.95, 1.8, 3.8);
  const fut = ['Plant digital twin and ROS 2 bridge', 'VDA 5050 adapters for AMR interoperability', 'Learned link costs and predictive demand', 'Multi-plant federation and V2X for yard trucks', 'Formal verification of the safety shield'];
  let fy = 2.2;
  fut.forEach((t, i) => {
    const lines = t.length > 41 ? 2 : 1;
    T(s, String(i + 1) + '.', { x: 4.95, y: fy, w: 0.35, h: 0.3, fontSize: 14, bold: true, color: C.TEAL });
    T(s, t, { x: 5.33, y: fy, w: 3.4, h: 0.3 * lines + 0.1, fontSize: 14 });
    fy += 0.28 * lines + 0.3;
  });

  step(3);
  head(s, 'References', 9.15, 1.8, 3.6);
  const refs = [
    'Tassiulas & Ephremides (1992). Stability properties of constrained queueing systems and scheduling policies for maximum throughput in multihop radio networks. IEEE Trans. Automatic Control 37(12).',
    'Hedrick (1988). Routing Information Protocol. RFC 1058, IETF.',
    'Ying, Shakkottai, Reddy & Liu (2011). On combining shortest-path and back-pressure routing over multihop wireless networks. IEEE/ACM Trans. Networking 19(3).',
    'Smith (1980). The Contract Net Protocol: high-level communication and control in a distributed problem solver. IEEE Trans. Computers C-29(12).',
    'Wurman, D’Andrea & Mountz (2008). Coordinating hundreds of cooperative, autonomous vehicles in warehouses. AI Magazine 29(1).',
  ];
  T(s, refs.map((t, i) => ({ text: '[' + (i + 1) + ']  ' + t, options: { breakLine: i < refs.length - 1, paraSpaceAfter: 6 } })), { x: 9.15, y: 2.2, w: 3.58, h: 3.2, fontSize: 10.5, color: C.GREY });

  step(4); // invite the judges to try it
  rect(s, 0.6, 5.95, 8.1, 0.75, { fill: { color: C.TEALL }, line: { color: C.TEALL, width: 0 } });
  s.addText([{ text: 'Try it yourself.  ', options: { bold: true, color: C.TEAL } }, { text: 'Open the live demo', options: { hyperlink: { url: DEMO_URL, tooltip: 'Open the live LogiMesh prototype' }, bold: true } }, { text: ' and break a hub, a link or the dispatcher.', options: { color: C.INK } }], { isTextBox: true, x: 0.85, y: 5.95, w: 7.7, h: 0.75, margin: 0, valign: 'middle', fontFace: FONT, fontSize: 14 });
  s.addImage({ path: QR, x: 9.15, y: 5.4, w: 1.35, h: 1.35, hyperlink: { url: DEMO_URL, tooltip: 'Open the live LogiMesh prototype' } });
  T(s, 'Scan to open the live demo on your own screen', { x: 10.65, y: 5.62, w: 2.08, h: 0.9, fontSize: 13, bold: true, color: C.NAVY });
  s.addNotes('Close on impact: this is a software layer, so it can sit on top of fleets that plants already run.\n\nClick 1: impact. Click 2: future scope, realistic and ordered: digital twin first, then standard adapters such as VDA 5050, then learning and federation. Click 3: the ideas we built on; the implementation is our own.\nClick 4: invite the judges to scan the QR code or click the link and break the network themselves. That is the strongest ending.');
}

// ======================= 8 · APPENDIX — BACKUP DEMO RECORDING =======================
{
  const s = newSlide('CONTENT', 'Appendix: demo recording');
  section(s, 'Appendix   Backup demo recording');
  s.addText('If the live demo will not load, play this', { placeholder: 'title' });
  const vw = 6.0, vh = vw * 1190 / 1440;
  s.addMedia({ type: 'video', path: VIDEO, cover: POSTER, x: 0.6, y: 1.8, w: vw, h: vh });
  head(s, 'What to watch', 7.2, 1.8, 5.5);
  const tl = [['0:00', 'Healthy network: both sides deliver the same stream'], ['0:06', 'Two links cut: both reroute'], ['0:11', 'A storm grounds every drone'], ['0:16', 'The dispatcher goes down'], ['0:24', 'Still down: the central backlog climbs, LogiMesh stays flat'], ['0:29', 'Everything restored']];
  tl.forEach(([t, d], i) => {
    const y = 2.3 + i * 0.62;
    T(s, t, { x: 7.2, y, w: 0.8, h: 0.5, fontSize: 15, bold: true, color: C.TEAL });
    T(s, d, { x: 8.0, y, w: 4.7, h: 0.55, fontSize: 14 });
  });
  T(s, 'Recorded from the same prototype, at 8× speed, on a fixed random seed.', { x: 7.2, y: 6.2, w: 5.5, h: 0.5, fontSize: 12, color: C.GREY });
  s.addNotes('Backup only. Click the video to play it, about 34 seconds. It is the guided demo recorded from the same prototype, so you can narrate it exactly as you would the live version.');
}

// ---- write, then add transitions + click animations ----
function timingXml(groups) {
  let id = 2; const nid = () => ++id; let clicks = '';
  for (const ids of groups) {
    const outer = nid(), inner = nid(); let effects = '';
    ids.forEach((spid, i) => {
      const eff = nid(), set = nid(), fade = nid();
      effects += `<p:par><p:cTn id="${eff}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="${i ? 'withEffect' : 'clickEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${set}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set><p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${fade}" dur="450"/><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>`;
    });
    clicks += `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  }
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}
async function addInteractivity(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const report = [];
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort()) {
    let xml = await zip.file(name).async('string');
    const byStep = {};
    for (const m of xml.matchAll(/<p:cNvPr id="(\d+)" name="STEP(\d+):\d+"/g)) (byStep[+m[2]] = byStep[+m[2]] || []).push(m[1]);
    const groups = Object.keys(byStep).map(Number).sort((a, b) => a - b).map(k => byStep[k]);
    const extra = '<p:transition spd="med"><p:fade/></p:transition>' + (groups.length ? timingXml(groups) : '');
    if (!xml.includes('</p:clrMapOvr>')) throw new Error('unexpected slide xml in ' + name);
    xml = xml.replace('</p:clrMapOvr>', '</p:clrMapOvr>' + extra);
    zip.file(name, xml); report.push(name.replace('ppt/slides/', '') + ': ' + groups.length + ' clicks');
  }
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return report;
}

pres.writeFile({ fileName: OUT }).then(f => applyTheme(f, THEME)).then(() => addInteractivity(OUT)).then(r => console.log('wrote', OUT, '\n', r.join(' | '), '\n', JSON.stringify(N)));
