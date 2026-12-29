# HX Offset API v2.0.0

Node.js 18+ / Express API. The API reads all game entries from `games.json` and extracts numeric C/C++ constants from each `offsets_source`. It also returns the original source in `/getdump/:game`.

## Run locally

```bash
npm install
npm start
```

## Render
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`

## Endpoints
- `GET /` — service information
- `GET /health` — health check
- `GET /api/offsets/games` — canonical IDs, names, versions and parsed counts
- `GET /api/offsets?game=pubgm` — all PUBG Mobile constants
- `GET /api/offsets?game=rust&search=health` — search a game's constants
- `GET /offsets?game=cs2` — alias route
- `GET /getdump/free-fire-max-arm64` — parsed offsets plus original source

## Canonical game IDs
- `pubgm` — PUBGm
- `free-fire-max-arm64` — Free Fire MAX ARM64
- `roblox` — Roblox
- `robrun` — RobRun
- `cs2` — CS2
- `rust` — Rust
- `free-fire-max-arm32` — Free Fire MAX ARM32
- `free-fire-india-arm32` — Free Fire India ARM32
- `free-fire-india-arm64` — Free Fire India ARM64
- `free-fire-arm32` — Free Fire ARM32
- `free-fire-global-arm64` — Free Fire Global ARM64

Matching is case-insensitive, ignores spaces/punctuation, supports aliases and unique prefixes. Ambiguous prefixes return a clear 404 instead of selecting the wrong game.

**Important:** the API organizes and exposes the offsets already present in `games.json`; it cannot verify that offsets are current or correct for a live game build.
