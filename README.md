# Revenue Raisers

A mobile-first isometric game about hiding speed cameras on a busy road.

- `npm start` serves the game (no build step, no dependencies).
- `npm test` checks the simulation.
- `npm run balance` plays full days with scripted players, for tuning.

## Rules

- A day lasts 90 seconds. Reach the target before it ends.
- Cameras fine anyone over the 60 km/h limit. Sneakier spots multiply the fine and are noticed less.
- Every fine teaches drivers about that spot. Once word is out they brake, so move the camera and let the spot cool down.
- Extra cameras are paid for out of the revenue.

## Layout

- `js/road.js`: road shape and camera spots
- `js/sim.js`: traffic, fines and driver awareness; no DOM, plain JSON state
- `js/render.js`: canvas drawing
- `js/main.js`: input, HUD and game loop
