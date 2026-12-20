# Your First Pair: a campaign concept microsite for Lenskart

Static site at the repo root, served by GitHub Pages (deploy from branch `main`).

- **Hero**: a pinned "film" section. Real Lenskart product shots (Vincent Chase VC E15666) turn through 360° as you scroll, the headline changes word by word, and the photo hands over to line-art glasses that morph into each following fold.
- **Dotted ASCII field**: the world is drawn as dots. Through a lens (the cursor or the glasses) it resolves into sharp ASCII glyphs. Clicking sends a ripple ("blink") through the field. When idle, the lens moves and blinks on its own.
- **Concepts**: 01 The Blur Before (POV film), 02 A Hundred Small Firsts (social series), 03 Frame Your First (interactive frame finder + prescription slider).
- **Automation**: `.github/workflows/publish.yml` runs hourly and on manual dispatch. `scripts/build-live.mjs` picks the next story and stamps the run number, trigger and build time into `live.json`, the workflow commits it, and Pages republishes. The "Live · Today’s First" section reads it.

Concept work, not an official Lenskart site. Stories are illustrative, not real testimonials.

Run locally: `python3 -m http.server 8080` from the repo root
