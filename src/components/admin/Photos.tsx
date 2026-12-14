"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, useToast } from "./AdminApp";

type Photo = { id: number; caption: string; keywords: string; size: number; created_at: number };

export default function Photos() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [keywords, setKeywords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [toast, setToast] = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setPhotos((await api<{ photos: Photo[] }>("/api/admin/photos")).photos);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données depuis le serveur
    load().catch((e: Error) => setError(e.message));
  }, [load]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- aperçu de la photo choisie
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Choisissez d'abord une photo.");
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("photo", file);
    form.append("description", caption);
    form.append("motscles", keywords);
    try {
      await api("/api/admin/photos", { method: "POST", body: form });
      setToast("Photo ajoutée. L'assistant peut maintenant la montrer.");
      setFile(null);
      setPreview(null);
      setCaption("");
      setKeywords("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (id: number, field: "caption" | "keywords", value: string) => {
    try {
      await api(`/api/admin/photos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      setToast("Modification enregistrée.");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/api/admin/photos/${id}`, { method: "DELETE" });
      setConfirmId(null);
      setToast("Photo supprimée.");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <div className="head">
        <div>
          <h2>Photos</h2>
          <p>Quand une question parle d&apos;un lieu ou d&apos;un événement, l&apos;assistant montre la photo qui correspond.</p>
        </div>
      </div>

      <form className="drop photo-form" onSubmit={submit}>
        <button type="button" className={`photo-pick${preview ? " has" : ""}`} onClick={() => fileRef.current?.click()}>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Aperçu de la photo choisie" />
          ) : (
            <>
              <svg viewBox="0 0 24 24">
                <rect x="3.5" y="5" width="17" height="14" rx="3" />
                <circle cx="9" cy="10" r="1.8" />
                <path d="M4.5 17l4.5-4 3.5 3 3-2.5 4 3.5" />
              </svg>
              <span>Choisir une photo</span>
            </>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setFile(f);
            e.target.value = "";
          }}
        />
        <div className="photo-fields">
          <label htmlFor="ph-cap">Description (ce que montre la photo)</label>
          <input
            id="ph-cap"
            type="text"
            required
            maxLength={200}
            placeholder="Ex. : Bibliothèque du campus de Fass Mbao, 1er étage"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
          <label htmlFor="ph-kw">Autres mots (facultatif)</label>
          <input
            id="ph-kw"
            type="text"
            maxLength={300}
            placeholder="Ex. : livres, salle de lecture, مكتبة"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
          />
          <p className="hint">Photo .jpg, .png ou .webp, 8 Mo au maximum. Une description précise aide l&apos;assistant à choisir la bonne photo.</p>
          <button className="btn btn-main" type="submit" disabled={busy || !file}>
            {busy ? "Envoi…" : "Ajouter la photo"}
          </button>
        </div>
      </form>

      {error && <div className="form-err" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {photos === null ? (
        <p className="empty">Chargement…</p>
      ) : photos.length === 0 ? (
        <div className="card"><p className="empty">Aucune photo pour le moment.</p></div>
      ) : (
        <div className="photo-grid">
          {photos.map((p) => (
            <div className="card photo-card" key={p.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/photos/${p.id}?v=${p.created_at}`} alt={p.caption} loading="lazy" />
              <label htmlFor={`cap-${p.id}`}>Description</label>
              <input
                id={`cap-${p.id}`}
                type="text"
                maxLength={200}
                defaultValue={p.caption}
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.caption && save(p.id, "caption", e.target.value)}
              />
              <label htmlFor={`kw-${p.id}`}>Autres mots</label>
              <input
                id={`kw-${p.id}`}
                type="text"
                maxLength={300}
                defaultValue={p.keywords}
                onBlur={(e) => e.target.value.trim() !== p.keywords && save(p.id, "keywords", e.target.value)}
              />
              {confirmId === p.id ? (
                <div className="confirm">
                  <span>Supprimer cette photo ?</span>
                  <span style={{ display: "flex", gap: 8 }}>
                    <button className="btn btn-ghost" onClick={() => setConfirmId(null)}>Annuler</button>
                    <button className="btn btn-danger" onClick={() => remove(p.id)}>Supprimer</button>
                  </span>
                </div>
              ) : (
                <button className="btn btn-ghost photo-del" onClick={() => setConfirmId(p.id)}>Supprimer</button>
              )}
            </div>
          ))}
        </div>
      )}
      {toast}
    </>
  );
}
