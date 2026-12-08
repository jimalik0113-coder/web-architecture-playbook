// Intentionally vulnerable AI-generated SaaS starter — for reproducible audit demos only.
import express from "express";
import cors from "cors";

const app = express();
app.use(express.json());
app.use(cors({ origin: "*", credentials: true }));

// Typical AI-generated client helper storing JWT in browser localStorage (BBOC XSS risk)
export function saveClientSession(token) {
  localStorage.setItem("jwt_token", token);
}

app.get("/api/catalog", async (req, res) => {
  // Unparameterized SQLi + SELECT * + leading-wildcard LIKE + deep OFFSET scan
  const rows = await db.query(
    `SELECT * FROM books WHERE title LIKE '%${req.query.q}%' LIMIT 20 OFFSET 5000`
  );
  res.json(rows);
});

// Missing SIGTERM graceful shutdown causes 502 blips during rolling deploys
app.listen(8080, () => console.log("listening on :8080"));
