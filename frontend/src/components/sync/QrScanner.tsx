"use client";

import { useEffect, useRef } from "react";

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}
type DetectorCtor = new (opts: { formats: string[] }) => DetectorLike;

/**
 * Scans QR codes from an already-open camera stream. Uses the native BarcodeDetector where the WebView has it and
 * falls back to the bundled jsQR otherwise (no CDN). Calls `onCode` once per distinct text starting with one of `prefixes`.
 */
export function QrScanner({
  stream,
  prefixes,
  onCode,
  label,
}: {
  stream: MediaStream;
  prefixes: readonly string[];
  onCode: (text: string) => void;
  label: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const handled = useRef(new Set<string>());
  const onCodeRef = useRef(onCode);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    const native = Native ? new Native({ formats: ["qr_code"] }) : null;
    let jsqr: typeof import("jsqr").default | null = null;
    let stopped = false;
    let busy = false;

    const emit = (text: string) => {
      if (!prefixes.some((p) => text.startsWith(p)) || handled.current.has(text)) return;
      handled.current.add(text);
      onCodeRef.current(text);
    };

    const tick = async () => {
      if (stopped || busy || video.readyState < 2 || !ctx) return;
      busy = true;
      try {
        if (native) {
          const found = await native.detect(video);
          if (found[0]) emit(found[0].rawValue);
        } else {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (!w || !h) return;
          const scale = Math.min(1, 640 / w);
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          jsqr ??= (await import("jsqr")).default;
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const res = jsqr(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
          if (res) emit(res.data);
        }
      } catch {
        /* a bad frame is not an error */
      } finally {
        busy = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 250);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      video.srcObject = null;
    };
  }, [stream, prefixes]);

  return (
    <video
      ref={videoRef}
      muted
      playsInline
      aria-label={label}
      className="mx-auto aspect-square w-full max-w-sm rounded-lg border border-slate-200 bg-black object-cover dark:border-slate-700"
    />
  );
}
