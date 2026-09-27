"use client";
/* eslint-disable @next/next/no-img-element -- private signed URLs; next/image would need remote config and re-encode */

import { useEffect, useRef, useState, useTransition } from "react";
import { deletePhoto, movePhoto, pinPhoto, saveCaption } from "./actions";
import { regenerateCaption } from "../live-actions";
import ui from "../ui.module.css";
import styles from "./photos.module.css";

export type PhotoItem = { id: string; caption: string | null; caption_locked: boolean; width: number | null; height: number | null; thumb: string | null };

export function PhotoGrid({ photos: fromServer, pinnedId }: { photos: PhotoItem[]; pinnedId: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (preview) dialog.current?.showModal();
    else dialog.current?.close();
  }, [preview]);
  // Local order so a move shows instantly; the server's order wins whenever it arrives.
  const [photos, setPhotos] = useState(fromServer);
  const [moveError, setMoveError] = useState<string | null>(null);
  useEffect(() => setPhotos(fromServer), [fromServer]);

  async function move(id: string, dir: -1 | 1) {
    const before = photos;
    const i = photos.findIndex((p) => p.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    setPhotos(next);
    setMoveError(null);
    const r = await movePhoto(id, dir);
    if (r.error) {
      setPhotos(before);
      setMoveError(r.error);
    }
  }

  if (!photos.length) {
    return (
      <section className={ui.card}>
        <p className={ui.help}>No photos yet. Add a few favourites and the frame will start showing them.</p>
      </section>
    );
  }
  return (
    <section aria-label="Your photos">
      {moveError ? (
        <p className={ui.error} role="alert">
          {moveError}
        </p>
      ) : null}
      <ul className={styles.grid}>
        {photos.map((p, i) => (
          <PhotoCard key={p.id} photo={p} index={i} count={photos.length} pinned={p.id === pinnedId} onPreview={() => setPreview(p.id)} onMove={(d) => move(p.id, d)} />
        ))}
      </ul>
      <dialog ref={dialog} className={styles.dialog} aria-label="Frame preview" onClose={() => setPreview(null)}>
        {preview ? (
          <div className={styles.previewBox}>
            <div className={styles.bezel}>
              <img src={`/api/photos/${preview}/preview`} alt="This photo as the frame shows it" width={800} height={480} />
            </div>
            <div className={ui.row} style={{ justifyContent: "space-between" }}>
              <span className={ui.fine}>How it looks on the frame (black and white, with the caption beside it).</span>
              <button type="button" className={ui.btnGhost} onClick={() => setPreview(null)} autoFocus>
                Close
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}

function PhotoCard({
  photo,
  index,
  count,
  pinned,
  onPreview,
  onMove,
}: {
  photo: PhotoItem;
  index: number;
  count: number;
  pinned: boolean;
  onPreview: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [locked, setLocked] = useState(photo.caption_locked);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.error ?? null);
    });

  return (
    <li className={styles.card} aria-busy={pending}>
      <button type="button" className={styles.thumbButton} onClick={onPreview} aria-label={`Preview photo ${index + 1} on the frame`}>
        {photo.thumb ? <img src={photo.thumb} alt="" className={styles.thumb} loading="lazy" /> : <div className={styles.thumbMissing}>No preview</div>}
        {pinned ? <span className={styles.badge}>Pinned</span> : null}
      </button>

      {editing ? (
        <form
          className={styles.captionForm}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await saveCaption(photo.id, caption, locked);
              if (!r.error) setEditing(false);
              return r;
            });
          }}
        >
          <textarea className={ui.textarea} value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} aria-label="Caption" autoFocus />
          <span className={ui.fine}>{120 - caption.length} characters left</span>
          <label className={ui.check}>
            <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
            Keep this caption (AI won&apos;t replace it)
          </label>
          <div className={ui.row}>
            <button type="submit" className={ui.btnSmall} disabled={pending}>
              Save caption
            </button>
            <button type="button" className={ui.link} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p className={styles.caption}>
          {photo.caption ? `“${photo.caption}”` : <span className={ui.fine}>No caption yet</span>}
          {photo.caption_locked ? <span className={ui.fine}> · kept</span> : null}
        </p>
      )}

      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.actions}>
        <button type="button" className={ui.btnSmall} disabled={pending || index === 0} onClick={() => onMove(-1)} aria-label={`Move photo ${index + 1} earlier`}>
          ←
        </button>
        <button type="button" className={ui.btnSmall} disabled={pending || index === count - 1} onClick={() => onMove(1)} aria-label={`Move photo ${index + 1} later`}>
          →
        </button>
        <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => run(() => pinPhoto(pinned ? null : photo.id))} aria-label={`${pinned ? "Unpin" : "Pin"} photo ${index + 1}`}>
          {pinned ? "Unpin" : "Pin"}
        </button>
        {!editing ? (
          <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => setEditing(true)} aria-label={`Edit caption of photo ${index + 1}`}>
            Caption
          </button>
        ) : null}
        {!editing && !photo.caption_locked ? (
          <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => run(() => regenerateCaption(photo.id))} aria-label={`New AI caption for photo ${index + 1}`}>
            {pending ? "Writing…" : "New caption"}
          </button>
        ) : null}
        <button
          type="button"
          className={ui.btnSmall}
          disabled={pending}
          aria-label={`Delete photo ${index + 1}`}
          onClick={() => {
            if (confirm("Delete this photo? It will be removed from the frame and from storage.")) run(() => deletePhoto(photo.id));
          }}
        >
          Delete
        </button>
      </div>
    </li>
  );
}
