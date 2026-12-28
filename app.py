from flask import Flask, request, jsonify
import gzip
import json
import time
from threading import Lock
from urllib.parse import quote

import requests

app = Flask(__name__)

# Official Dumpspace data repository.
BASE = "https://raw.githubusercontent.com/Spuckwaffel/dumpspace/refs/heads/main"
GAME_LIST_URL = f"{BASE}/Games/GameList.json"
TIMEOUT = 30
DATASET_TIMEOUT = 60
CACHE_SECONDS = 300

session = requests.Session()
session.headers.update({"User-Agent": "HX-Dumpspace-API/1.1"})
cache = {}
cache_lock = Lock()

DATASET_FILES = {
    "offsets": "OffsetsInfo.json.gz",
    "classes": "ClassesInfo.json.gz",
    "functions": "FunctionsInfo.json.gz",
    "structs": "StructsInfo.json.gz",
    "enums": "EnumsInfo.json.gz",
}


def cached_get(url, cache_key, decode_json=False, timeout=TIMEOUT):
    now = time.time()
    with cache_lock:
        entry = cache.get(cache_key)
        if entry and now - entry["time"] < CACHE_SECONDS:
            return entry["data"]

    response = session.get(url, timeout=timeout)
    response.raise_for_status()
    data = response.json() if decode_json else response.content

    with cache_lock:
        cache[cache_key] = {"time": now, "data": data}
    return data


def get_raw_game_list():
    payload = cached_get(GAME_LIST_URL, "game-list", decode_json=True)
    if isinstance(payload, dict):
        games = payload.get("games", [])
    elif isinstance(payload, list):
        games = payload
    else:
        raise ValueError("Unexpected GameList.json format")
    if not isinstance(games, list):
        raise ValueError("GameList.json 'games' field is not a list")
    return games


def normalize_games():
    """
    Supports both published catalog layouts:
    1) Flat entries: {engine, location, hash, name, ...}
    2) Grouped entries: {engine, name, platforms:[{location, hash, platform, ...}]}
    Each normalized result represents one platform/location dataset.
    """
    normalized = []
    for entry in get_raw_game_list():
        if not isinstance(entry, dict):
            continue

        engine = entry.get("engine")
        platforms = entry.get("platforms")

        if isinstance(platforms, list):
            for platform_entry in platforms:
                if not isinstance(platform_entry, dict):
                    continue
                game = dict(entry)
                game.pop("platforms", None)
                game.update(platform_entry)
                game["engine"] = platform_entry.get("engine") or engine
                game["name"] = entry.get("name") or platform_entry.get("name")
                if game.get("location") and game.get("engine"):
                    normalized.append(game)
        else:
            game = dict(entry)
            if game.get("location") and game.get("engine"):
                normalized.append(game)

    return normalized


def game_label(game):
    return str(game.get("name") or game.get("location") or game.get("hash") or "")


def find_game(query, platform=""):
    query = query.strip().lower()
    platform = platform.strip().lower()
    if not query:
        return None

    games = normalize_games()
    if platform:
        games = [g for g in games if str(g.get("platform", "")).lower() == platform]

    def values(game):
        return [
            str(game.get("name") or ""),
            str(game.get("location") or ""),
            str(game.get("hash") or ""),
            str(game.get("platform") or ""),
        ]

    exact = [g for g in games if query in [v.lower() for v in values(g) if v]]
    partial = [g for g in games if any(query in v.lower() for v in values(g) if v)]
    matches = exact or partial

    if not matches:
        return None
    if len(matches) == 1:
        return matches[0]

    # A game name may have multiple platform builds. Prefer the newest upload
    # when the user supplied only the game name; explicit location/hash remains
    # the way to select a specific build.
    exact_names = [g for g in matches if str(g.get("name", "")).lower() == query]
    if exact_names:
        matches = exact_names
        matches.sort(key=lambda g: int(g.get("uploaded") or 0), reverse=True)
        if len(matches) == 1:
            return matches[0]

    # If all matches point to the same location, collapse duplicates.
    unique = {}
    for game in matches:
        unique[str(game.get("location", ""))] = game
    matches = list(unique.values())
    if len(matches) == 1:
        return matches[0]
    return {"_ambiguous": matches}


def download_dataset(game, dataset):
    engine = str(game.get("engine") or "").strip("/")
    location = str(game.get("location") or "").strip("/")
    if not engine or not location:
        raise ValueError("Selected game has no engine/location metadata")

    filename = DATASET_FILES[dataset]
    # Quote each path segment while preserving folder separators.
    safe_engine = quote(engine, safe="-_")
    safe_location = "/".join(quote(part, safe="-_.") for part in location.split("/"))
    url = f"{BASE}/Games/{safe_engine}/{safe_location}/{filename}"

    compressed = cached_get(url, f"dataset:{url}", timeout=DATASET_TIMEOUT)
    try:
        raw = gzip.decompress(compressed)
    except OSError:
        # Some HTTP clients/proxies may already decompress gzip content.
        raw = compressed
    try:
        return json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"{filename} did not contain valid JSON") from exc


def filter_value(value, query):
    """Recursively retain matching keys/values while preserving JSON structure."""
    q = query.casefold()
    if isinstance(value, dict):
        result = {}
        for key, child in value.items():
            if q in str(key).casefold():
                result[key] = child
            else:
                filtered = filter_value(child, q)
                if filtered not in ({}, [], None):
                    result[key] = filtered
        return result
    if isinstance(value, list):
        result = []
        for child in value:
            if q in json.dumps(child, ensure_ascii=False).casefold():
                result.append(child)
            else:
                filtered = filter_value(child, q)
                if filtered not in ({}, [], None):
                    result.append(filtered)
        return result
    return value if q in str(value).casefold() else None


@app.get("/")
def home():
    return jsonify({
        "name": "HX Dumpspace API",
        "source": "Spuckwaffel/dumpspace",
        "endpoints": {
            "games": "/api/offsets/games",
            "all_offsets": "/api/offsets?game=Rust",
            "search_offsets": "/api/offsets?game=Rust&search=GWorld",
            "legacy_search": "/offsets?game=Rust&search=GWorld",
        },
        "types": list(DATASET_FILES),
    })


@app.get("/api/offsets/games")
def games_endpoint():
    try:
        games = normalize_games()
        return jsonify({"count": len(games), "games": games})
    except requests.RequestException as exc:
        return jsonify({"error": "Could not retrieve Dumpspace game list", "details": str(exc)}), 502
    except (ValueError, KeyError) as exc:
        return jsonify({"error": "Could not parse Dumpspace game list", "details": str(exc)}), 502


@app.get("/offsets")
@app.get("/api/offsets")
def offsets_endpoint():
    game_query = request.args.get("game", "").strip()
    search = request.args.get("search", "").strip()
    platform = request.args.get("platform", "").strip()
    dataset = request.args.get("type", "offsets").strip().lower()

    if not game_query:
        return jsonify({"error": "Missing required query parameter: game"}), 400
    if dataset not in DATASET_FILES:
        return jsonify({
            "error": "Invalid dataset type",
            "available_types": list(DATASET_FILES),
        }), 400

    try:
        selected = find_game(game_query, platform)
        if selected is None:
            return jsonify({"error": "Game not found", "game": game_query}), 404
        if "_ambiguous" in selected:
            return jsonify({
                "error": "Multiple game/platform matches. Use an exact location, hash, or platform.",
                "matches": selected["_ambiguous"],
            }), 409

        data = download_dataset(selected, dataset)
        if search and search.casefold() != "all":
            data = filter_value(data, search)

        return jsonify({
            "game": selected,
            "type": dataset,
            "search": search or None,
            "data": data,
        })
    except FileNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except requests.HTTPError as exc:
        status = exc.response.status_code if exc.response is not None else 502
        if status == 404:
            return jsonify({
                "error": "Dataset file not found for this game/platform.",
                "details": str(exc),
                "game": selected if "selected" in locals() else game_query,
                "type": dataset,
            }), 404
        return jsonify({"error": "Dumpspace request failed", "details": str(exc)}), 502
    except requests.RequestException as exc:
        return jsonify({"error": "Dumpspace request failed", "details": str(exc)}), 502
    except (ValueError, KeyError, TypeError) as exc:
        return jsonify({"error": "Could not parse Dumpspace dataset", "details": str(exc)}), 502


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
