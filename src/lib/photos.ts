import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, all, get, run } from "./db";
import { terms } from "./knowledge";

/**
 * Photos ajoutées par l'administration (campus, salles, événements…).
 * Chaque photo a une courte description : l'assistant s'en sert pour choisir
 * la photo à montrer à côté de sa réponse. Aucune IA d'image n'est utilisée.
 */

export const MAX_PHOTO = 8 * 1024 * 1024; // 8 Mo
const PHOTOS_DIR = path.join(DATA_DIR, "photos");
const MAX_IN_PROMPT = 40; // photos proposées à l'IA pour une question
export const MAX_PER_ANSWER = 2;

export type PhotoRow = { id: number; file: string; caption: string; keywords: string; size: number; created_at: number };

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

/** Reconnaît le vrai format de l'image d'après ses premiers octets. */
function sniff(buf: Buffer): ".jpg" | ".png" | ".webp" | null {
  if (buf.length > 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ".png";
    if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return ".webp";
  }
  return null;
}

/** Vérifie et enregistre une photo. Renvoie la photo créée, ou un message d'erreur à afficher. */
export async function addPhoto(file: File, caption: string, keywords: string): Promise<PhotoRow | string> {
  if (file.size > MAX_PHOTO) return "La photo dépasse 8 Mo. Envoyez une version plus légère.";
  if (!caption.trim()) return "Ajoutez une courte description, par exemple « Bibliothèque, 1er étage ».";
  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = sniff(buffer);
  if (!ext) return "Format non pris en charge. Envoyez une photo .jpg, .png ou .webp.";

  const { lastInsertRowid } = run(
    "INSERT INTO photos (file, caption, keywords, size, created_at) VALUES ('', ?, ?, ?, ?)",
    caption.trim().slice(0, 200),
    keywords.trim().slice(0, 300),
    file.size,
    Date.now(),
  );
  const id = Number(lastInsertRowid);
  const stored = `${id}${ext}`;
  await mkdir(PHOTOS_DIR, { recursive: true });
  await writeFile(path.join(PHOTOS_DIR, stored), buffer);
  run("UPDATE photos SET file = ? WHERE id = ?", stored, id);
  return get<PhotoRow>("SELECT * FROM photos WHERE id = ?", id)!;
}

export function updatePhoto(id: number, caption?: unknown, keywords?: unknown) {
  if (typeof caption === "string" && caption.trim()) run("UPDATE photos SET caption = ? WHERE id = ?", caption.trim().slice(0, 200), id);
  if (typeof keywords === "string") run("UPDATE photos SET keywords = ? WHERE id = ?", keywords.trim().slice(0, 300), id);
}

export async function deletePhoto(id: number) {
  const row = get<{ file: string }>("SELECT file FROM photos WHERE id = ?", id);
  if (!row) return false;
  run("DELETE FROM photos WHERE id = ?", id);
  if (row.file) await unlink(path.join(PHOTOS_DIR, row.file)).catch(() => {});
  return true;
}

export function listPhotos(): PhotoRow[] {
  return all<PhotoRow>("SELECT * FROM photos WHERE file != '' ORDER BY created_at DESC, id DESC");
}

/** Fichier d'une photo, pour l'afficher. */
export async function readPhoto(id: number): Promise<{ data: Buffer; type: string } | null> {
  const row = get<{ file: string }>("SELECT file FROM photos WHERE id = ? AND file != ''", id);
  if (!row) return null;
  const data = await readFile(path.join(PHOTOS_DIR, row.file)).catch(() => null);
  return data ? { data, type: TYPES[path.extname(row.file)] || "application/octet-stream" } : null;
}

/**
 * Liste des photos à proposer à l'IA pour cette question.
 * S'il y en a beaucoup, on garde celles dont la description partage le plus de mots avec la question.
 */
export function photosFor(question: string): { id: number; caption: string; keywords: string }[] {
  const photos = listPhotos();
  if (photos.length <= MAX_IN_PROMPT) return photos;
  const q = new Set(terms(question));
  return photos
    .map((p) => ({ p, score: terms(`${p.caption} ${p.keywords}`).filter((w) => q.has(w)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_IN_PROMPT)
    .map((s) => s.p);
}
