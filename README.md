# HX Offset API

Node.js 18+ / Express API. The API reads `games.json` and extracts numeric constants from each game's `offsets_source` C/C++ text when an `offsets` object is not provided.

## Run locally

```bash
npm install
npm start
```

Render settings:
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`

## Endpoints

- `GET /` — API status
- `GET /api/offsets/games` — list game IDs and names
- `GET /api/offsets?game=PUBGm` — all parsed PUBG Mobile constants
- `GET /api/offsets?game=PUBGm&search=GameState` — search constants
- `GET /offsets?game=PUBGm` — alias route
- `GET /getdump/PUBGm` — full parsed dump response

Game matching is case-insensitive and accepts `PUBG`, `PUBGm`, and `PUBGMobile` for the PUBGm entry.

The API only returns data present in `games.json`; it does not generate or verify game offsets.
