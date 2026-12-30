# Manhattan M15 SBS Bus Driver Simulator

A real-time **3D WebGL2** Manhattan bus driving simulator set along the iconic **MTA M15 Select Bus Service (SBS)** corridor (1st Avenue Uptown, E 57th St, 2nd Avenue Downtown, and E 14th St) built with zero external runtime dependencies and native ES modules.

**Live Webpage (GitHub Pages):** https://rail3.github.io/manhattan-bus-simulator/

## Highlights

- **Real NYC Open Data Corridor**: Built from NYC PLUTO building tax lots (3,200+ corridor buildings across E 14th–E 57th St), active NYC DOB sidewalk scaffolding sheds, NYC LinkNYC Wi-Fi kiosks, and DOHMH food safety letter grades (`A`/`B`).
- **64 Real Storefronts & Multi-Address Buildings**: Ground-floor storefronts feature 64 verified East Side Manhattan businesses with exact street numbers, 18 category-tailored procedural storefront styles, varied 3D awnings/marquees, projecting perpendicular blade/neon signs, category sidewalk props, and single buildings spanning multiple consecutive street addresses.
- **MIT Open-Source Hybrid Auto-Drive Stack**: Combines Frenet Optimal Trajectory quintic/quartic lattice planning, Stanley front-axle path tracking, and IDM + MOBIL lane-changing/overtaking around double-parked delivery vans and stopped traffic.
- **Dynamic 24-Hour Manhattan & Rush Hour**: Continuous solar lighting & sky reflections, 2048×2048 PCF shadows, glowing windows/neon at dusk & night, rush-hour passenger surges, Stop Requested passenger chime, live boarding/alighting door camera, rotating corridor GPS minimap, and Web Audio procedural bus soundscape.

## Controls

| Action | Key |
| --- | --- |
| Drive / Brake / Steer | `W A S D` or Arrow Keys |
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
├── index.html                  # HUD, modals, and ES module entry point
├── styles.css                  # Glassmorphic HUD, minimap, door-cam, and modal styles
└── src/
    ├── main.js                 # App bootstrap, input handling, cameras, and main loop
    ├── math.js                 # Math utilities, deterministic PRNG, mat4, instance packing
    ├── events.js               # Decoupled collision event bridge
    ├── sound.js                # Procedural Web Audio diesel bus & NYC soundscape
    ├── data/
    │   └── nyc-open-data.js    # PLUTO blocks, DOB sheds, LinkNYC, 64 storefronts & multi-address clusters
    ├── textures.js             # 72-layer 512x512 WebGL2 texture array & storefront atlas
    ├── renderer.js             # WebGL2 renderer, PCF shadow map, dynamic point lights, solar curve
    ├── city/
    │   ├── corridor.js         # M15 SBS avenues, streets, stops, route polyline & world lists
    │   └── build-manhattan.js  # City geometry, landmarks, multi-address storefront bays & props
    ├── entities/
    │   ├── bus.js              # M15 SBS bus physics, kneeling, doors & 3D model
    │   ├── traffic.js          # Synchronized traffic signals & IDM/MOBIL NYC traffic
    │   └── pedestrians.js      # Animated Manhattan sidewalk/crosswalk & boarding crowds
    ├── route.js                # M15 SBS stops, Stop Requested bell, all-door boarding & scoring
    ├── autopilot.js            # Frenet Optimal Trajectory + Stanley + IDM/MOBIL AutoDriver
    └── ui/
        ├── hud-utils.js        # Toast alerts, US distance formatting & street detection
        ├── minimap.js          # Rotating East Side corridor GPS minimap
        └── door-cam.js         # Live boarding/alighting door-camera canvas feed
```

## Running Locally

Because the simulator uses native ES modules (`<script type="module">`), serve the repo folder with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a WebGL2-capable browser.
