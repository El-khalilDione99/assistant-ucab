import { mkdirSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Client } from "@libsql/client";

/**
 * Base de données SQLite.
 *
 * - Si TURSO_DATABASE_URL et TURSO_AUTH_TOKEN sont réglés, la base est chez Turso
 *   (SQLite en ligne, offre gratuite) : rien n'est perdu quand le serveur redémarre.
 * - Sinon, la base est un simple fichier dans le dossier DATA_DIR (par défaut ./data).
 *   Sur un hébergement, choisir un dossier qui n'est pas effacé quand on redéploie le site.
 */
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

/** Vrai quand la base est en ligne chez Turso. */
export const REMOTE = Boolean(process.env.TURSO_DATABASE_URL?.trim());

/**
 * Vrai quand les données risquent d'être effacées : sur Render, sans Turso ni disque (DATA_DIR non réglé),
 * tout ce qui est écrit sur le serveur disparaît à chaque mise en veille ou redémarrage.
 * L'espace administration affiche alors un avertissement.
 */
export const TEMPORARY_STORAGE = Boolean(process.env.RENDER) && !process.env.DATA_DIR && !REMOTE;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  kind TEXT NOT NULL,            -- pdf | doc | scan | texte
  file TEXT,                     -- nom du fichier d'origine dans DATA_DIR/fichiers
  size INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,          -- wait | ok | err
  error TEXT,
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY,
  visitor TEXT NOT NULL,
  ts INTEGER NOT NULL,
  mobile INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visits_ts ON visits(ts);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY,
  visitor TEXT NOT NULL,
  ts INTEGER NOT NULL,
  lang TEXT NOT NULL,            -- fr | ar
  mobile INTEGER NOT NULL,
  topic TEXT NOT NULL,
  answered INTEGER NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS questions_ts ON questions(ts);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- un numéro n'est jamais réutilisé (cache des navigateurs)
  file TEXT NOT NULL,            -- nom de la photo (ex. 12.jpg), ou ancien fichier dans DATA_DIR/photos
  caption TEXT NOT NULL,         -- courte description, ex. « Bibliothèque, 1er étage »
  keywords TEXT NOT NULL DEFAULT '', -- autres mots (synonymes, arabe…)
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
-- Contenu des photos, en morceaux de 512 Ko (la base en ligne accepte mal les très gros envois).
CREATE TABLE IF NOT EXISTS photo_parts (
  photo_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (photo_id, n)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export type Param = string | number | null | Uint8Array;
export type Row = Record<string, string | number | null>;

type Backend = {
  all(sql: string, params: Param[]): Promise<Record<string, unknown>[]>;
  run(sql: string, params: Param[]): Promise<{ lastInsertRowid: number; changes: number }>;
};

/** Base en ligne (Turso), par HTTP : aucun module natif à installer. */
async function remoteBackend(): Promise<Backend> {
  const { createClient } = await import("@libsql/client/http");
  let url = process.env.TURSO_DATABASE_URL!.trim();
  // L'adresse donnée par Turso commence par libsql:// ; on passe par HTTPS.
  if (url.startsWith("libsql://")) url = `https://${url.slice("libsql://".length)}`;
  const client: Client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() });
  await client.executeMultiple(SCHEMA);
  return {
    async all(sql, params) {
      const rs = await client.execute({ sql, args: params });
      return rs.rows.map((r) => {
        const o: Record<string, unknown> = {};
        rs.columns.forEach((c, i) => {
          const v = r[i];
          o[c] = v instanceof ArrayBuffer ? Buffer.from(v) : typeof v === "bigint" ? Number(v) : v;
        });
        return o;
      });
    },
    async run(sql, params) {
      const rs = await client.execute({ sql, args: params });
      return { lastInsertRowid: Number(rs.lastInsertRowid ?? 0), changes: rs.rowsAffected };
    },
  };
}

/** Base locale : un fichier SQLite dans DATA_DIR (module intégré à Node.js). */
async function localBackend(): Promise<Backend> {
  const { DatabaseSync } = await import("node:sqlite");
  mkdirSync(DATA_DIR, { recursive: true });
  const d: DatabaseSync = new DatabaseSync(path.join(DATA_DIR, "ucab.db"));
  d.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;");
  d.exec(SCHEMA);
  return {
    async all(sql, params) {
      return d.prepare(sql).all(...params) as Record<string, unknown>[];
    },
    async run(sql, params) {
      const r = d.prepare(sql).run(...params);
      return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
  };
}

const g = globalThis as unknown as { __ucabDb?: Promise<Backend> };

function db(): Promise<Backend> {
  if (!g.__ucabDb) {
    g.__ucabDb = REMOTE ? remoteBackend() : localBackend();
    // Si la connexion échoue, on réessaiera à la prochaine demande.
    g.__ucabDb.catch((err) => {
      console.error("[db]", err);
      g.__ucabDb = undefined;
    });
  }
  return g.__ucabDb;
}

export async function all<T = Row>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await (await db()).all(sql, params)) as T[];
}

export async function get<T = Row>(sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await all<T>(sql, ...params))[0];
}

export async function run(sql: string, ...params: Param[]) {
  return (await db()).run(sql, params);
}
