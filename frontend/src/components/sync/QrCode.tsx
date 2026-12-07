"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

/** Black on white with a quiet zone, regardless of theme, so any scanner can read it. */
export function QrCode({ value, label, size = 480 }: { value: string; label: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let alive = true;
    QRCode.toCanvas(canvas, value, { errorCorrectionLevel: "L", margin: 2, width: size, color: { dark: "#000000", light: "#ffffff" } })
      .then(() => alive && setFailed(false))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (failed) {
    return (
      <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
        QR too large. Use the text code below.
      </p>
    );
  }
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      width={size}
      height={size}
      className="mx-auto h-auto max-w-full rounded-lg border border-slate-200 bg-white dark:border-slate-700"
    />
  );
}
