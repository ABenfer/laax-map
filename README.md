# 3D ski map Flims Laax Falera (unofficial)

A private, non-commercial 3D map of the ski area for winter 2026/27. It is not made, checked or approved by LAAX, the Weisse Arena Group or the SLF.

**It does not show what is open, and it is not an avalanche assessment.** Signs, closures and patrol on the mountain always win. Read the [SLF bulletin](https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/) yourself. No warranty of any kind; use at your own risk.

## How it runs

- `site/` is the whole page, without a build step.
- `update.mjs` fetches the SLF bulletin and snow station data. The workflow runs it four times a day and deploys to GitHub Pages.
- If the SLF data cannot be fetched, nothing is deployed. The bulletin on the page runs out by itself, and the map then stops ranking freeride routes.
- GitHub pauses scheduled runs after 60 days without a commit. Start them again under **Actions**.

## Data and licences

| What | Source | Terms |
|---|---|---|
| `site/data/terrain.json` | © swisstopo, DHM25, cut to the area | [Free use with source reference](https://www.swisstopo.admin.ch/en/conditions-geodata) |
| Pistes, lifts and parks in `site/data/ski.json` | © OpenStreetMap contributors, changed and extended | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); this file is offered under the same licence |
| `site/data/conditions.json` | WSL Institute for Snow and Avalanche Research SLF, [www.slf.ch](https://www.slf.ch) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened |
| Opening times, hut positions, freeride route numbers | Facts read from laax.com on 23 December 2026 | |
| `site/data/huts.json` | Single prices read from the huts' menus on 23 December 2026, the rest estimated | |
| `site/vendor/three.module.min.js` | three.js | MIT, see `three-LICENSE.txt` |
| `site/vendor/inter.woff2` | Inter | SIL Open Font License, see `inter-LICENSE.txt` |

LAAX is a brand of the Weisse Arena Group and is used here only to say which place the map shows.
