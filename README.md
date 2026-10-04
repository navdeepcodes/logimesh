# LogiMesh — packet-switched logistics for software-defined fleets

Team **BondBytes**, Nitte Meenakshi Institute of Technology — KPIT K-Impact 2.0.
Problem statement: *Decentralized Multi-Agent Coordination for Autonomous Logistics.*

LogiMesh routes parcels the way the internet routes packets. Parcels are packets, hubs are routers,
and trucks, AMRs and drones are links with different speed, capacity and energy cost. There is no
central dispatcher: hubs gossip cost-to-destination with their neighbours (distance-vector with
poisoned reverse, plus a queue-delay-aware link cost) and carriers forward parcels with a
shortest-path-biased back-pressure score. A local safety shield (dock exclusion, lane headway,
round-trip energy reserve, no-fly lock-out) vetoes unsafe moves.

## Run the prototype
Open `prototype/index.html` in a browser (no install). It shows a central planner and LogiMesh
side by side on the same parcel stream. Click any hub or link to break it, or press **Guided demo**.

## Reproduce the benchmark
```bash
cd prototype
node bench.js      # 8 scenarios x 10 seeds x 2 control planes + fleet scaling; writes results.json
```

## Headline results (mean of 10 seeds, 300 simulated seconds)
| Scenario | Central planner | LogiMesh |
|---|---|---|
| Healthy network | 258 delivered | 261 delivered |
| Dispatcher outage | 179 delivered | 261 delivered |
| Compound (dispatcher + gate + storm) | 179 delivered | 247 delivered |

Busiest-node control load as the fleet grows 1x -> 4x: central dispatcher 83 -> 260 msgs/s,
LogiMesh flat at 12 msgs/s. Safety-invariant violations: 0 across 220 simulated runs.

Honest read: for single link, hub or storm faults the central baseline (global knowledge, replans
on every fault) performs about the same. LogiMesh pulls ahead when the planner itself fails or the
fleet outgrows it. Energy values are relative units from assumed per-mode coefficients, not measurements.

## Layout
- `prototype/logimesh.js` — simulation engine (no DOM; runs in browser and Node)
- `prototype/index.html` — live dashboard
- `prototype/bench.js`, `results.json`, `bench-output.txt` — reproducible benchmark
- `deck/build.js` — builds the presentation (`cd deck && npm install && node build.js`)
- `deck/*.pptx`, `deck/*.pdf` — the submitted deck
