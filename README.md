# Window Snake

Snake played on the windows of a Toronto skyscraper. The snake is a run of lit windows. Each move switches one window block on at the head and one off at the tail.

Play: https://git.marcuschiu.com/window-snake/ · Source: https://github.com/TheRealMarcusChiu/window-snake

Static site with no build step and no dependencies. Open `index.html` through any static server, or publish the folder with GitHub Pages.

## Play

- Steer with the arrow keys or WASD, by swiping the tower, or with the on-screen arrows.
- Space starts, pauses and resumes. R restarts.
- Settings switches between night (the default) and day. The choice and your best score are saved in `localStorage` when it is available. If it isn't, the game still runs; nothing is saved.
- Opening Settings or leaving the tab pauses the game.
- Hitting a wall or the snake's own body ends the game. Lighting every window wins.

## How the photograph is used

The site uses one real photograph, `assets/toronto-towers.jpg`. It is a looking-up view of glass towers in Toronto's financial district.

- **Facade mapping.** A grid of 24 window columns by 32 floors was traced on the centre-right tower. The quad is `QUAD` in `app.js`. A projective (homography) map, `projector` in `engine.js`, sends the 12×16 game grid onto that quad, so each game cell covers 2×2 real windows. The perspective lean matches the photo.
- **Shared transform.** The photo `<img>` and the game `<canvas>` share a single scale and offset, so the drawn windows stay on the real mullions at every viewport size.
- **Windows on and off.** Windows inside the playfield are dimmed ("off"). Snake and food windows are drawn lit, with a warm glow at night.
- **Day and night.** Both are the same photograph with different CSS filters and sky/scrim overlays. They are not two separate photographs.

Credit: photograph by [Sean Pollock / Unsplash](https://unsplash.com/photos/low-angle-photo-of-high-rise-buildings-PhYq704ffdA), used under the [Unsplash License](https://unsplash.com/license). It is bundled locally; nothing is hotlinked at runtime.

## Files

- `index.html`, `style.css`, `app.js`: page, layout, input and rendering
- `engine.js`: pure game rules and projection math
- `test/`: `node --test` engine and static-asset tests
- `scripts/qa.py`: Playwright browser checks

## Test

```sh
node --test
python3 scripts/qa.py                    # serves this folder on a free port
BASE_URL=https://example.github.io/window-snake/ python3 scripts/qa.py
```

`qa.py` saves screenshots to `QA_OUT`, which defaults to `/root/window-snake-ops/screens`. They are kept outside the repo.
