# Fathom

**Fathom** is a bioluminescent deep-sea maze chase that runs entirely in the
browser. You are a small glowing forager threading the flooded, pitch-dark
corridors of a trench, grazing drifting plankton while three very different
predators hunt you — each by a different signal you give off.

- **The Lure** (amber) tracks your *light*. Eat to glow, but go dim to slip away.
- **The Listener** (violet) hunts your *sound*. Pinging sonar feeds it — juke it
  around corners; it cannot turn at speed.
- **The Flare-fish** (orange) only sees in its flare. Break its light or ink it.

The trench is dark: you only know what your glow has touched or what a sonar
pulse has revealed. Clear every plankton to descend to a deeper, deadlier trench.

## How to run (development)

```sh
npm install      # install dependencies (Node.js + npm only)
npm run dev      # start Vite dev server, open the printed URL
```

## Production build

```sh
npm ci           # clean, reproducible install from the lockfile
npm run build    # emits the static site into dist/ (index.html at its root)
```

The build is a **Node project with no separate language toolchain** — only
npm-installed dependencies. The output in `dist/` is a self-contained static
site: serve that directory as-is (from any base path / sub-path) and the game
runs. No backend, no network calls, no credentials.

To preview the production build locally:

```sh
npm run preview   # serves dist/ on http://localhost:4173
```

## Controls

| Action | Keys |
| --- | --- |
| Move | Arrow keys or `W` `A` `S` `D` |
| Sonar pulse | `Space` |
| Ink cloud | `Shift` (either) |
| Pause | `Esc` or `P` |
| Menus / confirm / back | `Up`/`Down` + `Enter`/`Space`, `Esc` to go back |

- **Sonar** floods the corridors (around corners) and marks predators it finds,
  but it is loud — it draws the Listener.
- **Ink** blinds the sight-based Lure and Flare-fish, but does nothing to the
  Listener.

## How it is built

- **TypeScript** + **Vite** (relative base so it runs under any sub-path).
- Rendering is **Canvas 2D**; the provided sprite art under `assets/` is loaded
  with page-relative URLs and composited pixel-accutely (tiles/sprites) with
  soft additive light effects (sonar ring, flare bloom, vision glow).
- A **fixed 120 Hz simulation** drives grid-locked movement, the fog-of-war
  sensing (line-of-sight passive light vs. corridor-flooding sonar), brightness,
  the three predator AIs, scoring, lives, and descending depth.
- All art is the seeded `assets/` set; plankton, the bonus drifter, ink, the
  forager's glow, the HUD, and all text/menus are drawn in code.

## Project layout

```
src/
  constants.ts   palette, grid, speeds, timings
  mazegen.js     symmetric, connected, looped trench generator (plain JS)
  maze.ts        typed Maze wrapper (autotile, passability, plankton)
  assets.ts      loads the provided PNG sheets, pre-tints sonar frames
  input.ts       keyboard
  audio.ts       optional Web Audio synth (no files)
  creatures.ts   forager / predators / drifter + grid-locked motion + AI
  game.ts        state machine, sensing, scoring, predator orchestration
  render.ts      all drawing
  main.ts        boot, responsive stage scaling, fixed-timestep loop
proof/           verification screenshots + clips (title / gameplay / game-over / sonar / hunt)
```
