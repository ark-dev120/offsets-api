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
  if (!parsed || !parsed.games || typeof parsed.games !== "object") {
    throw new Error("games.json must contain a games object");
  }
  return parsed.games;
}

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseOffsets(source) {
  if (source && typeof source === "object" && !Array.isArray(source)) return source;
  const output = {};
  if (typeof source !== "string") return output;

  // Extract named C/C++ constants such as: const DWORD Name = 0x123;
  // and: inline constexpr std::uint64_t name = 123;
  const pattern = /\b([A-Za-z_$][\w$]*)\s*=\s*(0x[0-9a-fA-F]+|\d+)\s*(?:;|,)/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const key = match[1];
    const raw = match[2];
    output[key] = raw.toLowerCase().startsWith("0x") ? raw : Number(raw);
  }
  return output;
}

function findGame(games, requested) {
  const wanted = normalize(requested);
  if (!wanted) return null;
  const aliases = { pubg: "pubgm", pubgmobile: "pubgm", pubgmobileglobal: "pubgm" };
  const target = aliases[wanted] || wanted;

  for (const [id, game] of Object.entries(games)) {
    const candidates = [id, game.name, game.id, game.slug, game.aliases || []].flat();
    if (candidates.some(candidate => {
      const candidateName = normalize(candidate);
      return candidateName === target || (target === "pubgm" && candidateName === "pubg");
    })) return { id, ...game };
  }
  return null;
}

function getOffsetResults(game, search) {
  const all = parseOffsets(game.offsets ?? game.offsets_source ?? game.data);
  const query = String(search || "").toLowerCase();
  if (!query) return all;
  return Object.fromEntries(Object.entries(all).filter(([key, value]) =>
    key.toLowerCase().includes(query) || String(value).toLowerCase().includes(query)
  ));
}

app.get("/", (_req, res) => {
  res.json({
    name: "HX Offset API",
    status: "online",
    version: "1.1.0",
    endpoints: ["/api/offsets/games", "/api/offsets?game=PUBGm", "/offsets?game=PUBGm", "/getdump/PUBGm"]
  });
});

app.get("/api/offsets/games", (_req, res) => {
  try {
    const games = getDatabase();
    res.json({
      status: "success",
      count: Object.keys(games).length,
      games: Object.entries(games).map(([id, game]) => ({
        id,
        name: game.name || id,
        version: game.version ?? null,
        status: game.status ?? null
      }))
    });
  } catch (error) {
    res.status(500).json({ status: "error", message: error.message });
  }
});

function searchOffsets(req, res) {
  try {
    const requested = req.query.game;
    if (!requested) return res.status(400).json({ status: "error", message: "Missing game parameter" });
    const games = getDatabase();
    const game = findGame(games, requested);
    if (!game) {
      return res.status(404).json({ status: "error", message: "Game not found", requested, availableGames: Object.keys(games) });
    }
    const offsets = getOffsetResults(game, req.query.search);
    return res.json({
      status: "success",
      game: game.name || game.id,
      game_id: game.id,
      version: game.version ?? null,
      search: req.query.search || null,
      count: Object.keys(offsets).length,
      offsets
    });
  } catch (error) {
    return res.status(500).json({ status: "error", message: error.message });
  }
}

app.get("/offsets", searchOffsets);
app.get("/api/offsets", searchOffsets);

app.get("/getdump/:game", (req, res) => {
  try {
    const games = getDatabase();
    const game = findGame(games, req.params.game);
    if (!game) return res.status(404).json({ status: "error", message: "Game not found", game: req.params.game });
    const offsets = getOffsetResults(game, req.query.search);
    res.json({
      status: "success",
      game: game.name || game.id,
      game_id: game.id,
      version: game.version ?? null,
      status_source: game.status ?? null,
      count: Object.keys(offsets).length,
      offsets
    });
  } catch (error) {
    res.status(500).json({ status: "error", message: error.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`HX Offset API running on port ${PORT}`);
});
