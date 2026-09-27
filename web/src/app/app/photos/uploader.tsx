"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addPhoto } from "./actions";
import ui from "../ui.module.css";
import styles from "./photos.module.css";

const MAX_BYTES = 20 * 1024 * 1024; // PRD §6
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };

type Job = { name: string; state: "uploading" | "processing" | "done" | "error"; message?: string };

export function Uploader({ userId }: { userId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const busy = jobs.some((j) => j.state === "uploading" || j.state === "processing");

  async function upload(files: FileList) {
    const list = Array.from(files);
    setJobs(list.map((f) => ({ name: f.name, state: "uploading" })));
    const update = (i: number, patch: Partial<Job>) => setJobs((prev) => prev.map((j, k) => (k === i ? { ...j, ...patch } : j)));
    const supabase = createClient();

    // One at a time: phones on cellular handle this far better than parallel 20 MB uploads.
    for (const [i, file] of list.entries()) {
      const ext = TYPES[file.type];
      if (!ext) {
        update(i, { state: "error", message: "Not a supported image (use JPEG, PNG, WebP or HEIC)." });
        continue;
      }
      if (file.size > MAX_BYTES) {
        update(i, { state: "error", message: `Too large (${(file.size / 1048576).toFixed(1)} MB). The limit is 20 MB.` });
        continue;
      }
      const id = crypto.randomUUID();
      const { error } = await supabase.storage.from("photos").upload(`${userId}/${id}/original.${ext}`, file, { contentType: file.type });
      if (error) {
        update(i, { state: "error", message: "Upload failed. Check your connection and try again." });
        continue;
      }
      update(i, { state: "processing" });
      const r = await addPhoto(id, ext);
      update(i, r.error ? { state: "error", message: r.error } : { state: "done" });
    }
    router.refresh();
    if (input.current) input.current.value = "";
  }

  return (
    <section className={ui.card} aria-labelledby="up-h">
      <div className={ui.cardHead}>
        <h2 id="up-h" className={ui.cardTitle}>
          Add photos
        </h2>
        <span className={ui.fine}>JPEG, PNG, WebP or HEIC · up to 20 MB each</span>
      </div>
      <div className={ui.row}>
        <input
          ref={input}
          id="photo-input"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          className={styles.fileInput}
          onChange={(e) => e.target.files?.length && upload(e.target.files)}
          disabled={busy}
        />
        <label htmlFor="photo-input" className={`${ui.btn} ${styles.fileButton}`} aria-disabled={busy}>
          {busy ? "Adding photos…" : "Choose photos"}
        </label>
      </div>
      {jobs.length ? (
        <ul className={styles.jobs} aria-live="polite">
          {jobs.map((j, i) => (
            <li key={i} className={styles.job}>
              <span className={styles.jobName}>{j.name}</span>
              <span className={j.state === "error" ? ui.error : ui.fine}>
                {j.state === "uploading" ? "Uploading…" : j.state === "processing" ? "Preparing…" : j.state === "done" ? "Added" : j.message}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
