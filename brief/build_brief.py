"""Builds the LogiMesh team brief (HTML -> PDF via headless Chrome). Run: python3 build_brief.py"""
import json, subprocess, pathlib

here = pathlib.Path(__file__).parent
R = json.load(open(here / '../prototype/results.json'))
S, SC, seeds = R['scenarios'], R['scaling'], R['config']['seeds']
rd = lambda x: int(round(x + 1e-9))

runs = len(S) * seeds * 2 + len(SC) * seeds * 2
viol = sum(v['central']['violations'] + v['mesh']['violations'] for v in S.values()) + sum(x['central']['violations'] + x['mesh']['violations'] for x in SC)
hC, hM = rd(S['healthy']['central']['delivered']), rd(S['healthy']['mesh']['delivered'])
dC, dM = rd(S['dispatcher']['central']['delivered']), rd(S['dispatcher']['mesh']['delivered'])
loss, gain = round(100 * (1 - dC / dM)), round(100 * (dM / dC - 1))

rows = ''
for key, label in [('healthy', 'Healthy network'), ('links', 'Two links cut'), ('hub', 'Plant gate hub outage'), ('storm', 'Storm: all drones grounded'),
                   ('dispatcher', 'Dispatcher outage'), ('compound', 'Dispatcher + gate + storm'), ('lossy', '30% message loss'), ('lossylinks', '30% loss + two links cut')]:
    c, m = S[key]['central'], S[key]['mesh']
    hi = ' class="hl"' if key in ('dispatcher', 'compound') else ''
    rows += f"<tr{hi}><td>{label}</td><td>{rd(c['delivered'])}</td><td>{rd(m['delivered'])}</td><td>{c['mean']:.0f} s</td><td>{m['mean']:.0f} s</td></tr>"
scal = ''.join(f"<tr><td>{x['fleet']}x fleet ({[42,84,168][i]} carriers)</td><td>{rd(x['central']['peakNodeLoad'])}</td><td>{rd(x['mesh']['peakNodeLoad'])}</td></tr>" for i, x in enumerate(SC))

# small network diagram: a parcel's journey with one cut link
H = {'S1': (70, 90), 'S2': (70, 290), 'S3': (70, 490), 'X1': (270, 170), 'X2': (270, 410), 'Y1': (500, 100), 'GT': (500, 290), 'Y2': (500, 480), 'W1': (730, 190), 'W2': (730, 400), 'L1': (930, 80), 'L2': (930, 230), 'L3': (930, 380), 'L4': (930, 510)}
E = [('S1', 'X1', 'r'), ('S2', 'X1', 'r'), ('S2', 'X2', 'r'), ('S3', 'X2', 'r'), ('X1', 'GT', 'r'), ('X2', 'GT', 'r'), ('X1', 'Y1', 'r'), ('X2', 'Y2', 'r'), ('Y1', 'W1', 'a'), ('GT', 'W1', 'a'), ('GT', 'W2', 'a'), ('Y2', 'W2', 'a'), ('W1', 'L1', 'a'), ('W1', 'L2', 'a'), ('W2', 'L3', 'a'), ('W2', 'L4', 'a'), ('W1', 'W2', 'a'), ('L2', 'L3', 'a'), ('S1', 'Y1', 'd'), ('S3', 'Y2', 'd'), ('X1', 'W1', 'd'), ('X2', 'W2', 'd'), ('Y1', 'L1', 'd'), ('Y2', 'L4', 'd')]
path = [('S2', 'X1'), ('X1', 'Y1'), ('Y1', 'W1'), ('W1', 'L2')]
sx, sy = lambda x: 40 + x * 0.78, lambda y: 20 + (y - 60) * 0.62
svg = '<svg viewBox="0 0 800 330" xmlns="http://www.w3.org/2000/svg">'
for a, b, m in E:
    on = (a, b) in path or (b, a) in path
    cut = (a, b) == ('X1', 'GT')
    col = '#C0392B' if cut else '#0F766E' if on else {'r': '#9AA6B6', 'a': '#7FA6D6', 'd': '#B9B0EE'}[m]
    w = 4 if on else 2.4 if m == 'r' else 1.8
    dash = ' stroke-dasharray="4 5"' if cut else ' stroke-dasharray="5 4"' if m == 'd' and not on else ''
    svg += f'<line x1="{sx(H[a][0]):.0f}" y1="{sy(H[a][1]):.0f}" x2="{sx(H[b][0]):.0f}" y2="{sy(H[b][1]):.0f}" stroke="{col}" stroke-width="{w}"{dash}/>'
mx, my = (sx(H['X1'][0]) + sx(H['GT'][0])) / 2, (sy(H['X1'][1]) + sy(H['GT'][1])) / 2
svg += f'<text x="{mx:.0f}" y="{my + 6:.0f}" fill="#C0392B" font-size="20" font-weight="700" text-anchor="middle">&#215;</text>'
for k, (x, y) in H.items():
    col = '#B8860B' if k[0] == 'S' else '#0F766E' if k[0] == 'L' else '#14213D'
    svg += f'<circle cx="{sx(x):.0f}" cy="{sy(y):.0f}" r="13" fill="#fff" stroke="{col}" stroke-width="2.5"/><text x="{sx(x):.0f}" y="{sy(y) + 4:.0f}" font-size="10.5" font-weight="700" text-anchor="middle" fill="#14213D">{k}</text>'
svg += '</svg>'

html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@page {{ size: A4; margin: 15mm 16mm 16mm 16mm; }}
* {{ box-sizing: border-box; }}
body {{ font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #1F2937; font-size: 10.6pt; line-height: 1.45; margin: 0; }}
h1 {{ font-size: 30pt; color: #14213D; margin: 0 0 2pt; letter-spacing: -.5px; }} h1 span {{ color: #0F766E; }}
.sub {{ font-size: 13pt; color: #0F766E; margin: 0 0 6pt; }}
.meta {{ color: #6B7280; font-size: 9.5pt; margin-bottom: 12pt; }}
h2 {{ font-size: 16pt; color: #14213D; margin: 16pt 0 5pt; }} h3 {{ font-size: 11.5pt; color: #14213D; margin: 11pt 0 3pt; }}
p {{ margin: 0 0 6pt; }} .pg {{ page-break-before: always; }}
.lead {{ font-size: 12pt; border-left: 3px solid #0F766E; padding: 2pt 0 2pt 11pt; margin: 8pt 0 10pt; color: #14213D; }}
table {{ border-collapse: collapse; width: 100%; margin: 6pt 0 8pt; font-size: 9.8pt; }}
th {{ background: #14213D; color: #fff; text-align: left; padding: 5pt 8pt; font-weight: 600; }}
td {{ padding: 5pt 8pt; border-bottom: 1px solid #D9DEE5; }} tr.hl td {{ background: #E3F3F0; font-weight: 600; }}
td:nth-child(n+2), th:nth-child(n+2) {{ text-align: right; }} .l td:nth-child(n), .l th:nth-child(n) {{ text-align: left; }}
.box {{ background: #F3F5F8; border-radius: 6pt; padding: 8pt 11pt; margin: 8pt 0; }}
.cols {{ display: flex; gap: 14pt; }} .cols > div {{ flex: 1; }}
.num {{ flex: none; width: 16pt; height: 16pt; border-radius: 50%; background: #0F766E; color: #fff; font-size: 9pt; font-weight: 700; text-align: center; line-height: 16pt; margin-top: 1pt; }}
.step {{ display: flex; gap: 8pt; margin: 0 0 6pt; align-items: flex-start; }} .step > div {{ flex: 1; }}
.stat {{ display: flex; gap: 10pt; margin: 8pt 0; }} .stat div {{ flex: 1; background: #F3F5F8; border-radius: 6pt; padding: 8pt 10pt; }}
.stat b {{ display: block; font-size: 20pt; color: #14213D; line-height: 1.1; }} .stat small {{ color: #6B7280; font-size: 8.8pt; }}
.q {{ margin: 0 0 7pt; page-break-inside: avoid; }} .q b {{ color: #14213D; display: block; }}
.cap {{ color: #6B7280; font-size: 8.8pt; margin-top: 2pt; }} code {{ background: #F3F5F8; padding: 1pt 4pt; border-radius: 3pt; font-size: 9.2pt; }}
ul {{ margin: 3pt 0 6pt; padding-left: 15pt; }} li {{ margin-bottom: 2pt; }}
.foot {{ color: #6B7280; font-size: 8.6pt; margin-top: 10pt; }}
</style></head><body>

<h1>Logi<span>Mesh</span></h1>
<div class="sub">Packet-switched logistics for software-defined fleets</div>
<div class="meta">Team ByteBonds &nbsp;·&nbsp; Nitte Meenakshi Institute of Technology &nbsp;·&nbsp; KPIT K-Impact 2.0 &nbsp;·&nbsp; Team brief: read this before the presentation</div>

<div class="lead">LogiMesh moves goods inside a car plant the way the internet moves data. Parcels carry their own destination, every hub only decides the <i>next hop</i>, and nobody owns the whole route, so there is no central dispatcher to fail.</div>

<h2>The problem we are solving</h2>
<p>The contest problem statement is <b>Decentralized Multi-Agent Coordination for Autonomous Logistics</b>. In an automotive plant, parts travel from suppliers through cross-docks, the plant gate, yards and warehouses to the assembly line, carried by a <b>mixed fleet</b>: trucks, autonomous mobile robots (AMRs) and drones. Today a central dispatcher usually plans every route. That is simple, but it is a <b>single point of failure</b> (if it goes down, nothing new gets routed, and a late part stops the line) and a <b>scaling bottleneck</b> (every vehicle reports to it).</p>

<h2>The core idea: parcels are packets</h2>
<table class="l"><tr><th style="width:30%">In a computer network</th><th style="width:25%">In LogiMesh</th><th>What it means</th></tr>
<tr><td>Packet</td><td><b>Parcel</b></td><td>Destination, priority and deadline travel with it, like a header</td></tr>
<tr><td>Router</td><td><b>Hub</b></td><td>Supplier, cross-dock, gate, yard, warehouse or line-side station with its own queue and routing table</td></tr>
<tr><td>Link</td><td><b>Truck, AMR or drone</b></td><td>Different speed, capacity and energy cost per hop</td></tr>
<tr><td>Routing protocol</td><td><b>Gossip + back-pressure</b></td><td>Hubs talk only to neighbours, once a second</td></tr>
<tr><td>QoS / firewall</td><td><b>Safety shield</b></td><td>Local rules that veto unsafe moves</td></tr></table>
<div class="box"><b>Why this is new:</b> routing ideas from computer networking (distance-vector routing, back-pressure scheduling) are rarely applied to a <i>mixed physical fleet</i> where links are vehicles with batteries, capacity and safety limits. Most multi-robot work uses auctions or a central planner. We wanted a different angle, not a textbook one.</div>
<p><b>Themes covered:</b> AI Systems (primary), Simulation, Mobility, Energy. It is <b>software only</b>: no hardware is needed.</p>

<div class="pg"></div>
<h2>How it works, step by step</h2>
{svg}
<div class="cap">One parcel from Supplier B to the Paint line (teal path). The link X1–GT is cut (red); nothing needs to be told, because the hubs already route around it. Dashed lines are drones, thick grey are trucks, blue are AMRs.</div>

<h3>A parcel's journey</h3>
<div class="step"><span class="num">1</span><div><b>Created.</b> A parcel appears at a supplier with a header: destination, priority, deadline.</div></div>
<div class="step"><span class="num">2</span><div><b>Hubs learn the way (every 1 s).</b> Each hub keeps a table of "cost to reach every destination through each neighbour" and gossips it to its neighbours. Cost includes travel time, dock time, an energy weight, and the <i>current queue delay</i> on that link, measured from the hub's own queue only.</div></div>
<div class="step"><span class="num">3</span><div><b>Carriers forward by a local score (every 0.1 s).</b> A waiting carrier scores each neighbour with <code>w = (Qu − Qv) + β·(Du − Dv)</code>. In words: send parcels when my queue is longer than my neighbour's (back-pressure), with a bias towards the neighbour that is closer to the destination. Positive score, go.</div></div>
<div class="step"><span class="num">4</span><div><b>Safety shield.</b> Before any move: is a dock free, is the lane clear (headway), does the battery cover the trip <i>and</i> the return, and is it allowed to fly? If not, veto.</div></div>
<div class="step"><span class="num">5</span><div><b>Hop, repeat.</b> The parcel moves one hop; the next hub repeats the decision until delivery.</div></div>
<div class="step"><span class="num">6</span><div><b>When something breaks,</b> neighbours notice (about 1 s for a cut link, about 3.5 s for a silent hub), their tables update, and parcels flow around the fault. No dispatcher is involved.</div></div>

<h3>Words you may be asked about</h3>
<div class="cols"><div>
<p><b>AMR:</b> autonomous mobile robot (warehouse or plant-floor robot).<br>
<b>JIT:</b> just-in-time; a part that arrives late stops the line.<br>
<b>SPOF:</b> single point of failure.<br>
<b>Distance-vector routing:</b> each router shares its cost-to-destination table with neighbours (the idea behind RIP).</p></div><div>
<p><b>Poisoned reverse:</b> a hub tells the neighbour it routes <i>through</i> that its own cost is infinite, which stops routing loops.<br>
<b>Back-pressure:</b> send work towards where the queue is shorter; proven throughput-optimal in networks.<br>
<b>EWMA:</b> a smoothed average, used so queue estimates do not flap.</p></div></div>

<div class="pg"></div>
<h2>What we built</h2>
<ul>
<li><b>Simulation engine</b> (<code>prototype/logimesh.js</code>): a plant with 14 hubs, 24 links and 42 carriers. It runs two control planes on the <b>same parcel stream and the same failures</b>: a strong <b>central planner</b> (global knowledge, load-aware routing, replans on every fault) and <b>LogiMesh</b>.</li>
<li><b>Live dashboard</b> (<code>prototype/index.html</code>): side-by-side maps, KPIs, a backlog chart, click-to-break any hub or link, and a scripted <b>Guided demo</b>.</li>
<li><b>Reproducible benchmark</b> (<code>prototype/bench.js</code>): 8 scenarios × {seeds} random seeds × 2 control planes, plus a fleet-scaling test. {runs} simulated runs in total; every number in the deck comes from it.</li>
</ul>

<h2>What the results say</h2>
<div class="stat">
<div><b>≈ parity</b><small>healthy network: {hC} vs {hM} parcels delivered</small></div>
<div><b>+{gain}%</b><small>more parcels delivered in a dispatcher outage ({dM} vs {dC})</small></div>
<div><b>{viol}</b><small>safety violations in {runs} simulated runs</small></div></div>
<table><tr><th>Scenario (300 s, mean of {seeds} seeds)</th><th>Central delivered</th><th>LogiMesh delivered</th><th>Central latency</th><th>LogiMesh latency</th></tr>{rows}</table>
<table><tr><th>Busiest node, messages per second (healthy)</th><th>Central dispatcher</th><th>LogiMesh hub</th></tr>{scal}</table>
<p>The dispatcher has to hear from every carrier, so its load grows with the fleet. A LogiMesh hub only talks to its neighbours, so its load stays flat.</p>

<div class="pg"></div>
<h2>Be honest about the limits</h2>
<p>Saying these out loud builds trust with the judges.</p>
<ul>
<li><b>Single faults are not our edge.</b> With one link cut, one hub down or a storm, a strong central planner performs about the same. Our advantage is when the planner itself fails, under compound failures, and at larger fleet sizes.</li>
<li><b>It is a simulation.</b> There is no real hardware. Energy numbers are <i>relative units from assumed coefficients</i>, not measurements.</li>
<li><b>We built the baseline ourselves.</b> It is deliberately strong (global knowledge, replans every 5 s and on every fault), but it is our implementation. We have not benchmarked a replicated or standby dispatcher.</li>
<li><b>The plant is one fixed layout</b> (14 hubs), not a real factory map.</li>
</ul>
<p>The benchmark also helped us find and fix two real flaws in our own first version: the mesh left a whole route idle until we added queue-aware link costs, and the safety shield did not reserve battery for the return trip until a test caught it. That is a good story to tell.</p>

<h2>Running the demo</h2>
<ol style="margin:3pt 0 6pt; padding-left:17pt">
<li>Open <code>prototype/index.html</code> in Chrome (double-click it; nothing to install). Use full screen when sharing over Teams.</li>
<li>Press <b>Guided demo</b>. It runs a captioned story at 8× speed (about 35 seconds): healthy → two links cut → storm grounds the drones → <b>dispatcher goes down</b> → everything restored.</li>
<li>Pause at the dispatcher outage and point at the backlog chart: the amber (central) line climbs, the teal (LogiMesh) line stays flat.</li>
<li>To improvise: click any hub or link on either map to break it, drag the <b>Msg loss</b> slider, or switch the <b>Overlay</b> to see each hub's own next-hop arrows.</li>
</ol>
<p><b>Code:</b> github.com/navdeepcodes/logimesh &nbsp;·&nbsp; <b>Re-run the numbers:</b> <code>cd prototype &amp;&amp; node bench.js</code></p>

<h2>The deck in one line per slide</h2>
<table class="l"><tr><th style="width:5%">#</th><th style="width:30%">Slide</th><th>Message</th></tr>
<tr><td>1</td><td>Title and team</td><td>LogiMesh moves goods like the internet moves packets</td></tr>
<tr><td>2</td><td>Problem definition</td><td>One dispatcher is a single point of failure ({loss}% fewer parcels delivered when it fails)</td></tr>
<tr><td>3</td><td>Proposed solution and plan</td><td>Parcel = packet, hub = router, carrier = link; 3 of 4 steps done</td></tr>
<tr><td>4</td><td>Technical design</td><td>Control plane (gossip) and data plane (forwarding + safety shield)</td></tr>
<tr><td>5</td><td>Feasibility and innovation</td><td>Control load stays flat as the fleet grows; four USPs</td></tr>
<tr><td>6</td><td>Results and prototype</td><td>Live prototype, parity when healthy, +{gain}% in a dispatcher outage</td></tr>
<tr><td>7</td><td>Impact, future scope, references</td><td>Software layer over existing fleets; next steps; 5 references</td></tr></table>

<div class="pg"></div>
<h2>Likely questions, and good answers</h2>
<div class="q"><b>Why not just run a backup dispatcher?</b>A standby dispatcher would remove the single point of failure, and we have not benchmarked that. But it still concentrates all messaging on one node (our scaling result), and adds failover delay and state-sync complexity. LogiMesh avoids both by design.</div>
<div class="q"><b>How is this different from auctions or contract-net?</b>Auctions assign a whole task to one robot through negotiation. We route a parcel hop by hop, so no one owns the full journey, and the same mechanism naturally handles mixed vehicle types and failures.</div>
<div class="q"><b>Is it real or just a simulation?</b>It is a simulation, and we say so. It is designed as a software layer, with a path to a digital twin, a ROS 2 bridge and standard fleet adapters (for example VDA 5050).</div>
<div class="q"><b>How do we know the numbers are not tuned?</b>Same parcel stream and failures for both sides, 10 random seeds, a strong baseline, and we report where we do <i>not</i> win. Anyone can re-run <code>node bench.js</code>.</div>
<div class="q"><b>What about collisions and safety?</b>Safety is a separate local layer (dock exclusion, lane headway, battery reserve, no-fly). Our checker counted {viol} violations over {runs} runs. This is a model of safety rules, not a certified safety case.</div>
<div class="q"><b>Why does it matter for automotive?</b>Just-in-time lines stop when a part is late, and plants run mixed fleets. A coordination layer that survives failures and scales is directly relevant to plant and yard logistics.</div>

<div class="foot">Prepared for the ByteBonds team. Figures are means over {seeds} seeds of our own simulation; references are listed on slide 7 of the deck.</div>
</body></html>"""

(here / 'LogiMesh_Team_Brief.html').write_text(html, encoding='utf-8')
chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
subprocess.run([chrome, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', f'--print-to-pdf={here / "LogiMesh_Team_Brief.pdf"}', f'file://{here / "LogiMesh_Team_Brief.html"}'], check=True, capture_output=True)
print('wrote', here / 'LogiMesh_Team_Brief.pdf')
