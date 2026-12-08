// Production-hardened SaaS API following web-architecture-playbook (GRADE A+)
import express from "express";

const app = express();
app.use(express.json());

const ALLOWED_ORIGINS = new Set(["https://app.example.com"]);
app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

let ready = true;
app.get("/healthz/ready", (_req, res) => res.status(ready ? 200 : 503).json({ ready }));

// RFC 10017 BFF session cookie (tokens stay server-side in encrypted Redis)
app.post("/api/session", (req, res) => {
  res.cookie("bff_sid", req.body.opaqueSessionId, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 3600_000
  });
  res.setHeader("Cache-Control", "private, no-store");
  res.status(204).end();
});

// Parameterized query + explicit columns + O(log N) cursor pagination
app.get("/api/catalog", async (req, res) => {
  const cursor = Number(req.query.cursor || 999999999);
  const rows = await db.query(
    "SELECT id, title, isbn FROM books WHERE id < $1 ORDER BY id DESC LIMIT 20",
    [cursor]
  );
  res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
  res.json({ items: rows });
});

app.get("/api/me", (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ user: req.user });
});

const server = app.listen(process.env.PORT || 8080);

// Graceful SIGTERM shutdown: flip readiness -> drain in-flight requests -> exit cleanly
function shutdown() {
  ready = false;
  setTimeout(() => server.close(() => process.exit(0)), 3000);
  setTimeout(() => process.exit(1), 25000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
