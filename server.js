const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DB = path.join(__dirname, "games.json");

app.use(express.json({ limit: "100kb" }));

function getDatabase() {
  return JSON.parse(fs.readFileSync(DB, "utf8"));
}

app.get("/", (req, res) => {
  res.json({ name: "HX Offset API", status: "online", version: "1.0.0" });
});

app.get("/api/offsets/games", (req, res) => {
  const db = getDatabase();
  res.json({
    status: "success",
    count: Object.keys(db.games).length,
    games: Object.keys(db.games)
  });
});

function searchOffsets(req, res) {
  let db;
  try {
    db = getDatabase();
  } catch {
    return res.status(500).json({ status: "error", message: "Database could not be read" });
  }

  const gameName = String(req.query.game || "").toLowerCase();
  const search = String(req.query.search || "").toLowerCase();

  if (!gameName) {
    return res.status(400).json({ status: "error", message: "Missing game parameter" });
  }

  const game = db.games[gameName];
  if (!game) {
    return res.status(404).json({
      status: "error",
      message: "Game not found",
      availableGames: Object.keys(db.games)
    });
  }

  const offsets = game.offsets || {};
  const results = Object.fromEntries(
    Object.entries(offsets).filter(([key, value]) =>
      key.toLowerCase().includes(search) ||
      String(value).toLowerCase().includes(search)
    )
  );

  res.json({
    status: "success",
    game: game.name,
    version: game.version,
    search: search || null,
    count: Object.keys(results).length,
    offsets: results
  });
}

app.get("/offsets", searchOffsets);
app.get("/api/offsets", searchOffsets);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`HX Offset API running on port ${PORT}`);
});
