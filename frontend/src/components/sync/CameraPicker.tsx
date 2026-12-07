"use client";

import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { activeDeviceId, listCameras, type CameraInfo } from "@/lib/sync/camera";

/** Lets the user choose which camera scans the code (laptops and phones often expose several). */
export function CameraPicker({
  stream,
  label,
  disabled,
  onPick,
}: {
  stream: MediaStream | null;
  label: string;
  disabled?: boolean;
  onPick: (deviceId: string) => void;
}) {
  const [cameras, setCameras] = useState<CameraInfo[]>([]);
  const current = activeDeviceId(stream) ?? "";

  useEffect(() => {
    let alive = true;
    // Re-read after the stream starts: only then do the browsers reveal device labels.
    void listCameras().then((list) => alive && setCameras(list));
    return () => {
      alive = false;
    };
  }, [stream]);

  if (cameras.length < 2) return null;
  return (
    <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
      <Camera className="h-4 w-4" aria-hidden="true" />
      {label}
      <select
        value={current}
        disabled={disabled}
        onChange={(e) => onPick(e.target.value)}
        className="min-h-[44px] min-w-0 max-w-full flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      >
        {cameras.map((cam) => (
          <option key={cam.deviceId} value={cam.deviceId}>
            {cam.label}
          </option>
        ))}
      </select>
    </label>
  );
}
