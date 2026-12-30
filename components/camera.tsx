"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "./app";
import { Icon } from "./icon";

const SIDE = 1024;

/**
 * Takes a square photo. The person fills the square with the piece, and only the square
 * is used, so hands, counters and other pieces around it do not confuse the matching.
 * Where the live camera is not available, a picked photo can be moved and zoomed instead.
 */
export function Camera({ onPhoto, onClose }: { onPhoto: (square: File) => void; onClose: () => void }) {
  const { t } = useApp();
  const video = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null), picker = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState<"starting" | "on" | "off">("starting");
  const [picked, setPicked] = useState<ImageBitmap | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null, gone = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (gone) return stream.getTracks().forEach((x) => x.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        setLive("on");
      } catch { if (!gone) setLive("off"); }
    })();
    return () => { gone = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, []);

  const draw = useCallback((target: HTMLCanvasElement) => {
    if (!picked) return;
    const pen = target.getContext("2d")!, scale = (target.width / Math.min(picked.width, picked.height)) * view.zoom;
    const w = picked.width * scale, h = picked.height * scale;
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, target.width, target.width);
    pen.drawImage(picked, (target.width - w) / 2 + view.x * target.width, (target.width - h) / 2 + view.y * target.width, w, h);
  }, [picked, view]);
  useEffect(() => { if (canvas.current) draw(canvas.current); }, [draw]);

  const move = (dx: number, dy: number, zoom = view.zoom) => {
    if (!picked) return;
    const short = Math.min(picked.width, picked.height), room = (n: number) => Math.max(0, ((n / short) * zoom - 1) / 2);
    const keep = (v: number, r: number) => Math.min(r, Math.max(-r, v));
    setView({ zoom, x: keep(view.x + dx, room(picked.width)), y: keep(view.y + dy, room(picked.height)) });
  };

  const take = () => {
    const out = document.createElement("canvas");
    out.width = out.height = SIDE;
    if (picked) draw(out);
    else {
      // The video fills the screen like object-fit: cover; find what is inside the guide.
      const v = video.current!, seen = v.getBoundingClientRect(), g = box.current!.getBoundingClientRect();
      const scale = Math.max(seen.width / v.videoWidth, seen.height / v.videoHeight);
      const left = (seen.width - v.videoWidth * scale) / 2, top = (seen.height - v.videoHeight * scale) / 2;
      out.getContext("2d")!.drawImage(v, (g.left - seen.left - left) / scale, (g.top - seen.top - top) / scale, g.width / scale, g.height / scale, 0, 0, SIDE, SIDE);
    }
    out.toBlob((blob) => blob && onPhoto(new File([blob], "piece.jpg", { type: "image/jpeg" })), "image/jpeg", 0.88);
  };

  return (
    <div className="camera" role="dialog" aria-modal="true" aria-label={t("takePhoto")}>
      {!picked && <video ref={video} playsInline muted />}
      <p>{live === "off" && !picked ? t("noCamera") : t("fillSquare")}</p>
      <div className="guide" ref={box}>
        {picked && <canvas ref={canvas} width={720} height={720}
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const w = e.currentTarget.clientWidth;
            move((e.clientX - drag.current.x) / w, (e.clientY - drag.current.y) / w);
            drag.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => { drag.current = null; }} />}
      </div>
      {picked && <label className="zoom">{t("zoom")}<input type="range" min={1} max={6} step={0.05} value={view.zoom} onChange={(e) => move(0, 0, Number(e.target.value))} /></label>}
      <div className="controls-bar">
        <button className="quiet" onClick={onClose}>{t("back")}</button>
        <button className="shoot" aria-label={t("takePhoto")} disabled={!picked && live !== "on"} onClick={take}><Icon name={picked ? "tick" : "camera"} size={34} /></button>
        <button className="quiet" onClick={() => picker.current?.click()}>{t("pickPhoto")}</button>
      </div>
      <input ref={picker} type="file" accept="image/*" hidden onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        try { setPicked(await createImageBitmap(file)); setView({ zoom: 1, x: 0, y: 0 }); } catch { /* not a picture: stay here */ }
      }} />
    </div>
  );
}
