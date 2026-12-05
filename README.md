# Terrain Association Trainer

A browser game, built with [Phaser 3](https://phaser.io), for practicing terrain association as taught in
**TC 3-25.26, *Map Reading and Land Navigation***.

Each round shows a 1:24,000-style topographic map with four candidate points (A–D) and a rendered
point-of-view image from one of them. The player decides which point they are standing on, then gets
feedback that names the terrain feature, its 8-digit MGRS grid, the TC 3-25.26 description of the feature,
how it looks on the map, and how the ground falls or rises around the observer.

## Features

- **Procedural terrain**: every round is a new 8 × 8 km height field (hills, ridges with spurs and draws,
  valleys, depressions), so the map and the view are always the same ground.
- **Map symbology** after TC 3-25.26 ch. 3: brown contours at a 10 m interval with 50 m index contours and
  labels, depression contours with tick marks, green woods, blue perennial and intermittent streams, a red
  hard-surface road, a dashed trail, black buildings and spot elevations.
- **MGRS**: a 1,000 m grid with principal digits; answers give 8-digit grids (10 m) such as `17S PU 2202 1350`.
  The sheet is notional; the grid zone and 100 km square are real formats, not a real location.
- **Terrain features** after TC 3-25.26 ch. 10: candidates are classified as hill, saddle, valley, ridge,
  depression, draw or spur from the ground around them (cliff, cut and fill are covered in the reference).
- **Levels**: Basic (azimuth tape shown), Advanced (no azimuth), Expert (no azimuth, all four points are the
  same kind of feature where the terrain allows). Ten rounds per session with a per-feature breakdown.

The page reflows for phones: view, map, a sticky A–D answer bar, then feedback. Woods are drawn in the view as ground cover so the land form stays visible, relief fades off the edge of the sheet so the views are dominated by mapped ground, and hill answers always sit on a mapped summit.

Controls: drag or pinch to pan and zoom, wheel or `+`/`−` to zoom, `1`–`4` or `A`–`D` to answer, `Enter` for the next round.

## Run locally

It is a static site with no build step. Serve the folder with any web server, for example:

```sh
npx http-server -p 8080 .
```

and open http://localhost:8080. (Opening `index.html` from disk will not work because it uses ES modules.)

## Hosting

`.github/workflows/pages.yml` deploys the site to GitHub Pages on every push to `main`.
In the repository settings, Pages must use **GitHub Actions** as its source.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page, reference sheet of terrain features |
| `src/terrain.js` | Height field, streams, road and trail, woods, feature classification, MGRS |
| `src/maprender.js` | Topographic map drawing (contours, symbols, grid) |
| `src/povrender.js` | Point-of-view ray-cast render |
| `src/features.js` | Terrain feature text paraphrased from TC 3-25.26 ch. 10 |
| `src/game.js` | Phaser scene: rounds, map pan/zoom, answers, feedback, scoring |
| `tools/viewcheck.html` | Dev check: map plus the view from all four points, to confirm the render matches the contours |
| `lib/phaser.min.js` | Phaser 3.80.1 (MIT), vendored so the site has no CDN dependency |
