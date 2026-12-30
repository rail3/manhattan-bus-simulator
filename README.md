# Manhattan M15 SBS Bus Driver Simulator

A real-time **3D WebGL2** Manhattan bus driving simulator set along the iconic **MTA M15 Select Bus Service (SBS)** corridor (1st Avenue Uptown, E 57th St, 2nd Avenue Downtown, and E 14th St) built with zero external runtime dependencies and native ES modules.

**Live Webpage (GitHub Pages):** https://rail3.github.io/manhattan-bus-simulator/

## Highlights

- **Authentic MTA M15 SBS & Local Owl Operations**: Powered by official MTA Manhattan Bus Service headways & spans (`3m` AM Peak, `8m` Midday, `5–6m` PM Peak, `12m` Evening, `30m` Late Night Owl), real Mother Clara Hale & Tuskegee Airmen depot assignments, 12-stop MTA Bus Time stop codes (`#401686`–`#401818`), live On-Time Performance (OTP) scoring, early-timepoint holding, and Leader/Follower headway bus-bunching feedback.
- **NYC DOT 24-Hour Traffic, Speeds & Bottlenecks**: Hourly traffic volume (`180–1,950 veh/hr`), commercial speed curves, pedestrian density, and active corridor hotspots (Queensboro Bridge spillback at E 52–57 St, UN Plaza E 42–48 St, Queens-Midtown Tunnel E 34–38 St, and 2nd Ave ABLE bus-lane enforcement zones).
- **Real-World Weather Physics & Events**: Clear, Rain (`0.70×` wet-asphalt braking & cornering grip + animated raindrop overlay), and East River Marine Fog, plus ADA wheelchair ramp boarding cycles, ABLE bus-lane camera citations, and **7 curated shift scenarios**.
- **NYCT Bus Command Dispatch Dashboard (`Tab`)**: Live 12-stop timetable with `±mm:ss` schedule variance, interactive 24-hour NYC DOT Traffic & MTA Ridership chart, Leader/Follower headway visualizer, service-day (`Weekday`/`Saturday`/`Sunday`) & weather selectors, shift KPI scorecard, and timestamped NYCT Dispatch radio feed.
- **Real NYC Open Data Corridor & 64 Storefronts**: Built from NYC PLUTO building tax lots (3,200+ corridor buildings across E 14th–E 57th St), 64 verified East Side storefronts across multi-address buildings, active NYC DOB scaffolding sheds, LinkNYC kiosks, and DOHMH food safety letter grades.
- **Hybrid Auto-Drive Stack**: Combines Frenet Optimal Trajectory lattice planning, Stanley front-axle path tracking, and IDM + MOBIL lane-changing/overtaking with weather-aware speed capping and early-hold/ADA stop awareness.

## Controls

| Action | Key |
| --- | --- |
| Drive / Brake / Steer | `W A S D` or Arrow Keys |
| NYCT Dispatch, Timetable & Scenarios | `Tab` |
| Air Brake / Hold Stop | `Space` |
| Kneel & Open / Close Doors | `E` |
| Left / Right Turn Signals | `Q` / `Z` |
| Toggle Auto-Drive (Autopilot) | `P` |
| Cycle Camera (Chase / Driver / Drone) | `C` |
| Cycle Time of Day | `T` |
| Toggle Minimap / Horn | `N` / `H` |
| Reset Shift | `R` |

## Project Structure

```text
.
├── index.html                  # HUD, Dispatch drawer, welcome scenario modal & ES module entry
├── styles.css                  # Glassmorphic HUD, Dispatch dashboard, minimap & door-cam styles
└── src/
    ├── main.js                 # App bootstrap, input handling, cameras, scenarios & main loop
    ├── math.js                 # Math utilities, deterministic PRNG, mat4, instance packing
    ├── events.js               # Decoupled collision event bridge
    ├── sound.js                # Procedural Web Audio diesel bus & NYC soundscape
    ├── data/
    │   ├── nyc-open-data.js    # PLUTO blocks, DOB sheds, LinkNYC, 64 storefronts & multi-address clusters
    │   └── m15-schedule.js     # Real MTA M15 SBS/Owl headways, NYC DOT 24h traffic, hotspots & 7 scenarios
    ├── sim/
    │   └── operations.js       # Timetable, OTP, Leader/Follower bunching, ADA ramp, ABLE cam & radio log
    ├── textures.js             # 72-layer 512x512 WebGL2 texture array & storefront atlas
    ├── renderer.js             # WebGL2 renderer, PCF shadow map, dynamic point lights, weather & solar curve
    ├── city/
    │   ├── corridor.js         # M15 SBS avenues, streets, stops, route polyline & world lists
    │   └── build-manhattan.js  # City geometry, landmarks, multi-address storefront bays & props
    ├── entities/
    │   ├── bus.js              # M15 SBS bus physics (wet traction), kneeling, doors & 3D model
    │   ├── traffic.js          # Synchronized traffic signals & time/hotspot-scaled IDM/MOBIL traffic
    │   └── pedestrians.js      # Demand-weighted Manhattan sidewalk/crosswalk & boarding crowds
    ├── route.js                # M15 SBS stops, Stop Requested bell, ADA/early holds & scoring
    ├── autopilot.js            # Frenet Optimal Trajectory + Stanley + IDM/MOBIL AutoDriver
    └── ui/
        ├── hud-utils.js        # Toast alerts, US distance formatting & street detection
        ├── minimap.js          # Rotating East Side corridor GPS minimap
        ├── door-cam.js         # Live boarding/alighting door-camera canvas feed
        ├── weather-fx.js       # Animated NYC rain streaks & East River marine fog overlay
        └── dispatch-panel.js   # NYCT Dispatch drawer (timetable, 24h chart, scenarios & radio)
```

## Running Locally

Because the simulator uses native ES modules (`<script type="module">`), serve the repo folder with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a WebGL2-capable browser.
