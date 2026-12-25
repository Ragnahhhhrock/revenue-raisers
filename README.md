# Revenue Raisers

A mobile-first isometric game about hiding speed cameras in a busy city. It is satire: the only thing that counts is the money.

- `npm start` serves the game (no build step, no dependencies).
- `npm test` checks the simulation.
- `npm run balance` plays full days with scripted players, for tuning.

## Rules

- Scout the city while the clock is stopped, drag camera vehicles beside the roads, then start the day. A day and night last 144 seconds.
- A camera fines anyone over the limit whom it can see for long enough. Trees, hedges, signs and buildings block its view.
- Drivers who see a camera in time slow down. The same obstacles hide it from them, so the best spots block the approach but not the camera's own view.
- Each fine teaches drivers about that place. Move on when the ring fills.
- Night means less traffic, faster drivers and cameras that are harder to see.
- More vehicles and a lower speed limit are paid for out of the revenue. Crashes are reported and never count.

## Layout

- `public/js/city.js`: roads, crossings and scenery
- `public/js/sight.js`: lines of sight, for cameras and for drivers
- `public/js/sim.js`: traffic, fines and the day; no DOM, plain JSON state
- `public/js/render.js`: canvas drawing, night lighting and flashes
- `public/js/audio.js`: synthesised music and sound effects
- `public/js/main.js`: input, read-outs and game loop

`worker.js` and `wrangler.toml` publish `public/` to Cloudflare.
