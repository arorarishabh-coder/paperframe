"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { DOODLE_H, DOODLE_W } from "@/lib/notes-text";
import ui from "./ui.module.css";

export type DoodlePadHandle = { png: () => string | null; clear: () => void };

const PENS = [
  { id: "fine", label: "Fine", width: 7 },
  { id: "bold", label: "Bold", width: 14 },
] as const;

/**
 * A black-on-white drawing pad sized to the frame's note area (5:3). Strokes are kept as point
 * lists so Undo is exact; `png()` returns a PNG data URL, or null while the pad is empty.
 * Pens are thick on purpose: the frame shows the drawing at about half size, in pure black.
 */
export const DoodlePad = forwardRef<DoodlePadHandle, { onChange?: (empty: boolean) => void }>(function DoodlePad({ onChange }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<{ w: number; pts: [number, number][] }[]>([]);
  const drawing = useRef(false);
  const [pen, setPen] = useState<(typeof PENS)[number]["id"]>("fine");
  const [count, setCount] = useState(0);

  const redraw = () => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#000";
    g.fillStyle = "#000";
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const s of strokes.current) {
      g.lineWidth = s.w;
      if (s.pts.length === 1) {
        g.beginPath();
        g.arc(s.pts[0][0], s.pts[0][1], s.w / 2, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.beginPath();
      g.moveTo(s.pts[0][0], s.pts[0][1]);
      for (const [x, y] of s.pts.slice(1)) g.lineTo(x, y);
      g.stroke();
    }
  };

  useEffect(redraw, []);
  useEffect(() => onChange?.(count === 0), [count, onChange]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * DOODLE_W, ((e.clientY - r.top) / r.height) * DOODLE_H];
  };

  useImperativeHandle(ref, () => ({
    png: () => (strokes.current.length ? (canvas.current?.toDataURL("image/png") ?? null) : null),
    clear: () => {
      strokes.current = [];
      setCount(0);
      redraw();
    },
  }));

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <canvas
        ref={canvas}
        width={DOODLE_W}
        height={DOODLE_H}
        aria-label="Drawing pad: draw with your finger or mouse"
        role="img"
        style={{ width: "100%", aspectRatio: `${DOODLE_W} / ${DOODLE_H}`, background: "#fff", border: "1px solid var(--ink)", borderRadius: 6, touchAction: "none", cursor: "crosshair" }}
        onPointerDown={(e) => {
          if (!e.isPrimary || drawing.current) return; // a second finger doesn't draw
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          strokes.current.push({ w: PENS.find((p) => p.id === pen)!.width, pts: [point(e)] });
          setCount(strokes.current.length);
          redraw();
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !e.isPrimary) return;
          const s = strokes.current.at(-1);
          const g = canvas.current?.getContext("2d");
          if (!s || !g) return;
          const prev = s.pts.at(-1)!;
          const next = point(e);
          s.pts.push(next);
          // Only the new segment is drawn; a full redraw happens on undo/clear.
          g.strokeStyle = "#000";
          g.lineWidth = s.w;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(prev[0], prev[1]);
          g.lineTo(next[0], next[1]);
          g.stroke();
        }}
        onPointerUp={(e) => e.isPrimary && (drawing.current = false)}
        onPointerCancel={(e) => e.isPrimary && (drawing.current = false)}
      />
      <div className={ui.row}>
        {PENS.map((p) => (
          <button key={p.id} type="button" className={ui.btnSmall} aria-pressed={pen === p.id} onClick={() => setPen(p.id)} style={pen === p.id ? { background: "var(--ink)", color: "var(--paper)" } : undefined}>
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className={ui.btnSmall}
          disabled={!count}
          onClick={() => {
            strokes.current.pop();
            setCount(strokes.current.length);
            redraw();
          }}
        >
          Undo
        </button>
        <button
          type="button"
          className={ui.btnSmall}
          disabled={!count}
          onClick={() => {
            strokes.current = [];
            setCount(0);
            redraw();
          }}
        >
          Clear
        </button>
      </div>
    </div>
  );
});

/** Write / Draw switch, shared with the family link page. */
export function ModeSwitch({ mode, setMode }: { mode: "write" | "draw"; setMode: (m: "write" | "draw") => void }) {
  return (
    <div className={ui.row} role="group" aria-label="Note type">
      {(["write", "draw"] as const).map((m) => (
        <button key={m} type="button" className={ui.btnSmall} aria-pressed={mode === m} onClick={() => setMode(m)} style={mode === m ? { background: "var(--ink)", color: "var(--paper)" } : undefined}>
          {m === "write" ? "Write" : "Draw"}
        </button>
      ))}
    </div>
  );
}
