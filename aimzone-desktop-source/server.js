"use strict";
const express = require("express");
const session = require("express-session");
const SQLiteStoreFactory = require("connect-sqlite3");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, "aimzone.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    score INTEGER NOT NULL,
    hits INTEGER NOT NULL,
    shots INTEGER NOT NULL,
    accuracy REAL NOT NULL,
    duration INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS scores_user_date ON scores(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS scores_score ON scores(score DESC);
`);

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: "20kb" }));
const SQLiteStore = SQLiteStoreFactory(session);
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
  secret: process.env.SESSION_SECRET || "CHANGE-ME-before-deploy-please-use-a-long-random-secret",
  resave: false,
  saveUninitialized: false,
  name: "aimzone.sid",
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
const scoreLimiter = rateLimit({ windowMs: 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false });

function csrf(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  next();
}
app.use(csrf);
function requireCsrf(req, res, next) {
  const token = req.get("x-csrf-token");
  if (!token || token !== req.session.csrfToken) return res.status(403).json({ error: "Jeton de sécurité invalide. Recharge la page." });
  next();
}
function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Connecte-toi pour continuer." });
  next();
}
function cleanUser(row) {
  return row ? { id: row.id, username: row.username, createdAt: row.created_at } : null;
}

app.get("/api/config", (req, res) => res.json({ csrfToken: req.session.csrfToken }));
app.get("/api/me", (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db.prepare("SELECT id, username, created_at FROM users WHERE id = ?").get(req.session.userId);
  if (!user) { req.session.destroy(() => {}); return res.json({ user: null }); }
  res.json({ user: cleanUser(user) });
});

app.post("/api/register", authLimiter, requireCsrf, async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username))
    return res.status(400).json({ error: "Le pseudo doit contenir 3 à 16 caractères : lettres, chiffres ou _." });
  if (password.length < 8 || password.length > 72)
    return res.status(400).json({ error: "Le mot de passe doit contenir entre 8 et 72 caractères." });
  if (db.prepare("SELECT id FROM users WHERE username = ?").get(username))
    return res.status(409).json({ error: "Ce pseudo est déjà utilisé." });
  const hash = await bcrypt.hash(password, 12);
  try {
    const result = db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(username, hash);
    req.session.userId = Number(result.lastInsertRowid);
    req.session.csrfToken = crypto.randomBytes(24).toString("hex");
    res.status(201).json({ user: { id: Number(result.lastInsertRowid), username } });
  } catch {
    res.status(409).json({ error: "Impossible de créer ce compte. Essaie un autre pseudo." });
  }
});

app.post("/api/login", authLimiter, requireCsrf, async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
  if (!user || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ error: "Pseudo ou mot de passe incorrect." });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "Erreur de session." });
    req.session.userId = user.id;
    req.session.csrfToken = crypto.randomBytes(24).toString("hex");
    res.json({ user: cleanUser(user), csrfToken: req.session.csrfToken });
  });
});

app.post("/api/logout", requireCsrf, (req, res) => {
  req.session.destroy(err => {
    if (err) return res.status(500).json({ error: "Déconnexion impossible." });
    res.clearCookie("aimzone.sid", { httpOnly: true, sameSite: "strict", secure: isProduction });
    res.json({ ok: true });
  });
});

app.post("/api/scores", requireAuth, scoreLimiter, requireCsrf, (req, res) => {
  const mode = String(req.body.mode || "");
  const score = Number(req.body.score);
  const hits = Number(req.body.hits);
  const shots = Number(req.body.shots);
  const duration = Number(req.body.duration);
  const allowedModes = ["precision", "reflex", "speed"];
  if (!allowedModes.includes(mode) ||
      !Number.isInteger(score) || score < 0 || score > 100000 ||
      !Number.isInteger(hits) || hits < 0 || hits > 1000 ||
      !Number.isInteger(shots) || shots < hits || shots > 2000 ||
      !Number.isInteger(duration) || duration < 10 || duration > 120 ||
      (shots === 0 && hits !== 0)) {
    return res.status(400).json({ error: "Résultat invalide." });
  }
  const accuracy = shots ? Math.round((hits / shots) * 10000) / 100 : 0;
  db.prepare(`INSERT INTO scores (user_id, mode, score, hits, shots, accuracy, duration)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(req.session.userId, mode, score, hits, shots, accuracy, duration);
  res.status(201).json({ ok: true, accuracy });
});

app.get("/api/dashboard", requireAuth, (req, res) => {
  const userId = req.session.userId;
  const totals = db.prepare(`
    SELECT COUNT(*) games, COALESCE(SUM(score),0) totalScore,
           COALESCE(MAX(score),0) bestScore,
           COALESCE(ROUND(AVG(accuracy),1),0) avgAccuracy
    FROM scores WHERE user_id = ?`).get(userId);
  const recent = db.prepare(`
    SELECT mode, score, hits, shots, accuracy, duration, created_at
    FROM scores WHERE user_id = ? ORDER BY id DESC LIMIT 8`).all(userId);
  const rank = db.prepare(`
    SELECT COUNT(*) + 1 AS rank FROM (
      SELECT user_id, MAX(score) best FROM scores GROUP BY user_id
      HAVING best > (SELECT COALESCE(MAX(score),0) FROM scores WHERE user_id = ?)
    )`).get(userId).rank;
  res.json({ ...totals, rank, recent });
});

app.get("/api/leaderboard", (req, res) => {
  const rows = db.prepare(`
    SELECT u.username, MAX(s.score) bestScore,
           ROUND(AVG(s.accuracy),1) avgAccuracy, COUNT(s.id) games
    FROM users u JOIN scores s ON s.user_id = u.id
    GROUP BY u.id ORDER BY bestScore DESC, avgAccuracy DESC LIMIT 50`).all();
  res.json({ players: rows });
});

app.get("/api/profile/:username", (req, res) => {
  const user = db.prepare("SELECT id, username, created_at FROM users WHERE username = ?").get(req.params.username);
  if (!user) return res.status(404).json({ error: "Joueur introuvable." });
  const stats = db.prepare(`
    SELECT COUNT(*) games, COALESCE(MAX(score),0) bestScore,
           COALESCE(ROUND(AVG(accuracy),1),0) avgAccuracy
    FROM scores WHERE user_id = ?`).get(user.id);
  const recent = db.prepare(`SELECT mode, score, accuracy, created_at FROM scores
                             WHERE user_id = ? ORDER BY id DESC LIMIT 10`).all(user.id);
  res.json({ user: cleanUser(user), ...stats, recent });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AIMZONE est lancé : http://localhost:${PORT}`);
});
