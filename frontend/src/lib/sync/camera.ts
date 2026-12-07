/**
 * Opens the camera for QR scanning. Returns null when unavailable or denied (the UI then falls back to pasting
 * the text code). Keeping the stream open during pairing also stops Chromium from hiding local addresses behind
 * mDNS names, which makes the direct connection more reliable on some networks.
 */
const PROMPT_WAIT_MS = 10_000;

export async function acquireCamera(): Promise<MediaStream | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  let abandoned = false;
  const request = navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "environment" }, audio: false })
    .then((stream) => {
      if (abandoned) {
        stopCamera(stream); // the user answered the prompt after we stopped waiting: do not leave the camera on
        return null;
      }
      return stream;
    })
    .catch(() => null);
  // An unanswered permission prompt must not block pairing; the text-code path still works.
  const timeout = new Promise<null>((resolve) =>
    window.setTimeout(() => {
      abandoned = true;
      resolve(null);
    }, PROMPT_WAIT_MS)
  );
  return Promise.race([request, timeout]);
}

export function stopCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
