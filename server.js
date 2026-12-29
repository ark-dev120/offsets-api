const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DB = path.join(__dirname, "games.json");
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

function getDatabase() {
  const parsed = JSON.parse(fs.readFileSync(DB, "utf8"));
  if (!parsed || !parsed.games || typeof parsed.games !== "object" || Array.isArray(parsed.games)) {
    throw new Error("games.json must contain a games object");
  }
  return parsed.games;
}
function normalize(value) { return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

// Safely evaluate only numeric literals joined by + or -; never execute source code.
function numericValue(expression) {
  const expr = String(expression).trim();
  if (!/^(?:0x[\da-f]+|\d+)(?:\s*[+-]\s*(?:0x[\da-f]+|\d+))*$/i.test(expr)) return null;
  const parts = expr.match(/[+-]?\s*(?:0x[\da-f]+|\d+)/gi);
  if (!parts) return null;
  let total = 0;
  for (const part of parts) {
    const s = part.replace(/\s/g, "");
    const sign = s[0] === "-" ? -1 : 1;
    const n = s.replace(/^[+-]/, "");
    total += sign * (n.toLowerCase().startsWith("0x") ? parseInt(n, 16) : Number(n));
  }
  return Number.isSafeInteger(total) ? total : null;
}
function parseOffsets(source) {
  if (source && typeof source === "object" && !Array.isArray(source)) return source;
  const output = {};
  if (typeof source !== "string") return output;
  // Includes DWORD/uintptr_t/uint64_t/size_t and other C/C++ numeric assignments.
  const pattern = /\b([A-Za-z_$][\w$]*)\s*=\s*((?:0x[\da-f]+|\d+)(?:\s*[+-]\s*(?:0x[\da-f]+|\d+))*)\s*(?:;|,)/gi;
  let m;
  while ((m = pattern.exec(source)) !== null) {
    const n = numericValue(m[2]);
    if (n === null) continue;
    output[m[1]] = /^\s*0x/i.test(m[2]) && !/[+-]/.test(m[2]) ? m[2].trim().toLowerCase() : n;
  }
  // Preserve numeric array elements as named entries (e.g. candidates[0]).
  const arrays = /\b([A-Za-z_$][\w$]*)\s*\[\s*\]\s*=\s*\{([^}]*)\}/g;
  while ((m = arrays.exec(source)) !== null) {
    const values = m[2].split(',').map(x => x.trim()).filter(Boolean);
    values.forEach((v, i) => {
      const n = numericValue(v);
      if (n !== null) output[`${m[1]}[${i}]`] = /^0x/i.test(v) ? v.toLowerCase() : n;
    });
  }
  return output;
}
const aliasMap = {
  pu: "pubgm", pub: "pubgm", pubg: "pubgm", pubgm: "pubgm", pubgmobile: "pubgm", pubgmobileglobal: "pubgm",
  ffmax: "free-fire-max-arm64", freefiremax: "free-fire-max-arm64", ffmax64: "free-fire-max-arm64",
  ffmax32: "free-fire-max-arm32", freefiremax32: "free-fire-max-arm32",
  ffi32: "free-fire-india-arm32", freefireindia32: "free-fire-india-arm32",
  ffi64: "free-fire-india-arm64", freefireindia64: "free-fire-india-arm64",
  ff32: "free-fire-arm32", ff64: "free-fire-global-arm64",
  counterstrike2: "cs2", counterstrike: "cs2", robrun: "robrun", rbx: "roblox"
};
function findGame(games, requested) {
  const wanted = normalize(requested);
  if (!wanted) return null;
  const target = aliasMap[wanted] || wanted;
  const entries = Object.entries(games);
  const candidatesFor = ([id, game]) => [id, game.id, game.name, game.slug, ...(Array.isArray(game.aliases) ? game.aliases : [])];
  const exact = entries.find(entry => candidatesFor(entry).some(x => normalize(x) === target));
  if (exact) return { id: exact[0], ...exact[1] };
  const prefix = entries.filter(entry => candidatesFor(entry).some(x => normalize(x).startsWith(wanted)));
  return prefix.length === 1 ? { id: prefix[0][0], ...prefix[0][1] } : null;
}
function getOffsetResults(game, search) {
  const all = parseOffsets(game.offsets ?? game.offsets_source ?? game.data);
  const query = String(search || "").toLowerCase();
  if (!query) return all;
  return Object.fromEntries(Object.entries(all).filter(([key, value]) => key.toLowerCase().includes(query) || String(value).toLowerCase().includes(query)));
}
function gameList(games) {
  return Object.entries(games).map(([id, game]) => ({ id, name: game.name || id, version: game.version ?? null, status: game.status ?? null, count: Object.keys(parseOffsets(game.offsets ?? game.offsets_source ?? game.data)).length }));
}
app.get("/", (_req, res) => res.json({ name: "HX Offset API", status: "online", version: "2.0.0", games_endpoint: "/api/offsets/games", endpoints: ["/api/offsets?game=pubgm", "/offsets?game=rust", "/getdump/pubgm"] }));
app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.get("/api/offsets/games", (_req, res) => {
  try { const games = getDatabase(); const list = gameList(games); res.json({ status: "success", count: list.length, games: list }); }
  catch (e) { res.status(500).json({ status: "error", message: e.message }); }
});
function searchOffsets(req, res) {
  try {
    const requested = req.query.game;
    if (!requested) return res.status(400).json({ status: "error", message: "Missing game parameter", usage: "/api/offsets?game=pubgm&search=GameState" });
    const games = getDatabase(); const game = findGame(games, requested);
    if (!game) return res.status(404).json({ status: "error", message: "Game not found or prefix is ambiguous", requested, availableGames: gameList(games).map(({id,name,version}) => ({id,name,version})) });
    const offsets = getOffsetResults(game, req.query.search);
    return res.json({ status: "success", game: game.name || game.id, game_id: game.id, version: game.version ?? null, search: req.query.search || null, count: Object.keys(offsets).length, offsets });
  } catch (e) { return res.status(500).json({ status: "error", message: e.message }); }
}
app.get("/offsets", searchOffsets);
app.get("/api/offsets", searchOffsets);
app.get("/getdump/:game", (req, res) => {
  try {
    const games = getDatabase(); const game = findGame(games, req.params.game);
    if (!game) return res.status(404).json({ status: "error", message: "Game not found or prefix is ambiguous", requested: req.params.game, availableGames: gameList(games).map(({id,name}) => ({id,name})) });
    const offsets = getOffsetResults(game, req.query.search);
    res.json({ status: "success", game: game.name || game.id, game_id: game.id, version: game.version ?? null, status_source: game.status ?? null, count: Object.keys(offsets).length, offsets, offsets_source: game.offsets_source ?? null });
  } catch (e) { res.status(500).json({ status: "error", message: e.message }); }
});
app.use((_req, res) => res.status(404).json({ status: "error", message: "Route not found" }));
app.listen(PORT, "0.0.0.0", () => console.log(`HX Offset API v2.0.0 running on port ${PORT}`));
