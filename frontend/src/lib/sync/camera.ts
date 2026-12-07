/**
 * Camera access for QR scanning, always on demand.
 *
 * - `acquireCamera` returns null when unavailable or denied (the UI then falls back to the text code).
 * - Without a device id it asks for the rear camera as a preference only (`ideal`), so laptops with a single
 *   webcam are not rejected the way a strict `facingMode` would reject them.
 * - `listCameras` powers the picker; labels are empty until the user has granted permission once.
 * Keeping a stream open during pairing also stops Chromium from hiding local addresses behind mDNS names, which
 * makes the direct connection more reliable on some networks.
 */
const PROMPT_WAIT_MS = 60_000;

export interface CameraInfo {
  deviceId: string;
  label: string;
}

export function isCameraSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

export async function acquireCamera(deviceId?: string): Promise<MediaStream | null> {
  if (!isCameraSupported()) return null;
  let abandoned = false;
  const video: MediaTrackConstraints = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } };
  const request = navigator.mediaDevices
    .getUserMedia({ video, audio: false })
    .then((stream) => {
      if (abandoned) {
        stopCamera(stream); // the user answered the prompt after we stopped waiting: do not leave the camera on
        return null;
      }
      return stream;
    })
    .catch(() => null);
  // An unanswered permission prompt must not block pairing; the text-code path still works.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      abandoned = true;
      resolve(null);
    }, PROMPT_WAIT_MS);
  });
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function listCameras(): Promise<CameraInfo[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((d) => d.kind === "videoinput" && d.deviceId)
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
  } catch {
    return [];
  }
}

export function activeDeviceId(stream: MediaStream | null): string | null {
  return stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
}

export function stopCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
