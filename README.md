# HX Offset API

## Requirements
- Node.js 18+

## Install and run
```bash
npm install
npm start
```

Server listens on port 3000 by default. Set `PORT` to change it.

## Endpoints
- `GET /` — API status
- `GET /api/offsets/games` — list game IDs
- `GET /offsets?game=rust&search=World` — search offsets
- `GET /api/offsets?game=rust&search=World` — same search route

`search` is optional. If omitted, all offsets for that game are returned.

## Add offsets
Edit `games.json`. Use lowercase IDs for game keys, e.g. `rust`.
The ten included entries are placeholders; offset objects are empty until you add verified data.
