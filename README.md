# HX Dumpspace API (fixed)

Flask API for the public `Spuckwaffel/dumpspace` repository.

## Install (Arch Linux)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
python app.py
```

Listens on `http://127.0.0.1:5000` (also binds to LAN interfaces).

## Endpoints

- `GET /api/offsets/games`
- `GET /api/offsets?game=Rust`
- `GET /api/offsets?game=Rust&search=GWorld`
- `GET /offsets?game=Rust&search=GWorld` (alias)
- `GET /api/offsets?game=Rust&type=classes`
- `GET /api/offsets?game=Rust&platform=Steam`

Supported `type`: `offsets`, `classes`, `functions`, `structs`, `enums`.

The catalog parser supports both flat game entries and grouped entries containing
`platforms[]`. Each platform's `location` and `hash` are combined with its parent
game's `engine` and `name`. A game with multiple platform entries can be selected
with `platform=Steam`, or by its exact location/hash.

`search=all` or omitting `search` returns the complete selected dataset.

## Test

```bash
curl -s http://127.0.0.1:5000/api/offsets/games
curl -i "http://127.0.0.1:5000/api/offsets?game=Rust"
curl -i "http://127.0.0.1:5000/api/offsets?game=Rust&search=GWorld"
```

The API fetches current public data from Dumpspace on request and caches responses
in memory for five minutes. Upstream data availability and file names remain
controlled by Dumpspace.
