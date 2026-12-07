export interface BrowserMediaOptions {
  outputFormat: string;
  crf?: number;
  audioBitrateKbps?: number;
  resolution?: string;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
  muteAudio?: boolean;
  upscaleFactor?: number;
  upscaleSharpen?: boolean;
  audioSampleRate?: number;
  audioEnhance?: boolean;
}

interface UmdFfmpegInstance {
  on(event: "progress", cb: (evt: { progress: number; time: number }) => void): void;
  load(config: { coreURL: string; wasmURL: string }): Promise<boolean>;
  writeFile(path: string, data: Uint8Array): Promise<boolean>;
  exec(args: string[]): Promise<number>;
  readFile(path: string): Promise<Uint8Array | string>;
  deleteFile(path: string): Promise<boolean>;
}

declare global {
  interface Window {
    FFmpegWASM?: {
      FFmpeg: new () => UmdFfmpegInstance;
    };
  }
}

let cachedFfmpeg: UmdFfmpegInstance | null = null;
let scriptLoadPromise: Promise<void> | null = null;

function ensureFfmpegUmdScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser FFmpeg WASM only runs inside a browser."));
  }
  if (window.FFmpegWASM?.FFmpeg) {
    return Promise.resolve();
  }
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/vendor/ffmpeg/ffmpeg.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load local /vendor/ffmpeg/ffmpeg.js."));
      document.head.appendChild(script);
    });
  }
  return scriptLoadPromise;
}

async function fetchToBlobUrl(url: string, mimeType: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch (err) {
    throw new Error(
      `FFmpeg WASM engine could not be loaded: ${err instanceof Error ? err.message : "unknown error"}`
    );
  }
  if (!res.ok) {
    throw new Error(`Unable to fetch FFmpeg WASM core asset (${res.status}).`);
  }
  const buf = await res.arrayBuffer();
  return URL.createObjectURL(new Blob([buf], { type: mimeType }));
}

async function getBrowserFfmpeg(onProgress?: (pct: number) => void): Promise<UmdFfmpegInstance> {
  await ensureFfmpegUmdScript();
  const Ctor = window.FFmpegWASM?.FFmpeg;
  if (!Ctor) {
    throw new Error("FFmpegWASM runtime global was not initialized.");
  }

  if (!cachedFfmpeg) {
    const ffmpeg = new Ctor();
    // Self-hosted core (copied by scripts/sync-vendor-assets.mjs) — no CDN, works offline.
    // Hosted web deploys whose static-file limit is below the 32 MB wasm (e.g. Cloudflare Workers
    // assets, 25 MiB/file) may point NEXT_PUBLIC_FFMPEG_CORE_URL at their own object storage.
    const baseURL = (
      process.env.NEXT_PUBLIC_FFMPEG_CORE_URL?.trim() ||
      new URL("/vendor/ffmpeg/core", window.location.href).href
    ).replace(/\/$/, "");
    await ffmpeg.load({
      coreURL: await fetchToBlobUrl(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await fetchToBlobUrl(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
    });
    cachedFfmpeg = ffmpeg;
  }

  if (onProgress) {
    cachedFfmpeg.on("progress", ({ progress }) => {
      const clamped = Math.max(0, Math.min(99, Math.round(progress * 100)));
      onProgress(clamped);
    });
  }
  return cachedFfmpeg;
}

export async function processMediaInBrowser(
  file: File,
  opts: BrowserMediaOptions,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; filename: string; engineUsed: string }> {
  const ffmpeg = await getBrowserFfmpeg(onProgress);

  const extIn = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "mp4";
  const inName = `input.${extIn}`;
  const outExt = opts.outputFormat.toLowerCase();
  const stem = file.name.replace(/\.[^.]+$/, "");
  const outName = `${stem}.${outExt}`;

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  await ffmpeg.writeFile(inName, rawBytes);

  const args: string[] = [];
  if (opts.trimStartSec !== undefined && opts.trimStartSec !== null) {
    args.push("-ss", String(opts.trimStartSec));
  }
  args.push("-i", inName);
  if (opts.trimEndSec !== undefined && opts.trimEndSec !== null) {
    args.push("-to", String(opts.trimEndSec));
  }

  const audioOnly = ["mp3", "wav", "m4a", "ogg", "flac", "opus"].includes(outExt);
  const factor = opts.upscaleFactor && opts.upscaleFactor > 1 ? opts.upscaleFactor : 1;
  if (audioOnly) {
    args.push("-vn");
    if (opts.audioEnhance) {
      args.push("-af", "highpass=f=30,treble=g=2.5:f=4000,loudnorm=I=-14:TP=-1.5:LRA=11");
    }
    if (opts.audioSampleRate && opts.audioSampleRate > 0) {
      args.push("-ar", String(opts.audioSampleRate));
    }
    if (opts.audioBitrateKbps) {
      args.push("-b:a", `${opts.audioBitrateKbps}k`);
    }
  } else if (outExt === "gif") {
    const gifWidth = Math.min(1920, Math.round(480 * factor));
    const sharp = opts.upscaleSharpen && factor > 1 ? ",unsharp=5:5:0.65:3:3:0.30" : "";
    args.push("-vf", `fps=12,scale=${gifWidth}:-1:flags=lanczos${sharp}`);
  } else {
    if (opts.muteAudio) args.push("-an");
    const vFilters: string[] = [];
    const scaleHeights: Record<string, number> = {
      "2160p": 2160,
      "1440p": 1440,
      "1080p": 1080,
      "720p": 720,
      "480p": 480,
      "360p": 360,
    };
    if (factor > 1) {
      vFilters.push(`scale=trunc(iw*${factor}/2)*2:trunc(ih*${factor}/2)*2:flags=lanczos`);
      if (opts.upscaleSharpen !== false) {
        vFilters.push("unsharp=5:5:0.75:3:3:0.35");
      }
    } else if (opts.resolution && scaleHeights[opts.resolution]) {
      const flag = opts.resolution === "2160p" || opts.resolution === "1440p" ? ":flags=lanczos" : "";
      vFilters.push(`scale=-2:${scaleHeights[opts.resolution]}${flag}`);
    }
    if (vFilters.length > 0) {
      args.push("-vf", vFilters.join(","));
    }
    if (opts.audioSampleRate && opts.audioSampleRate > 0 && !opts.muteAudio) {
      args.push("-ar", String(opts.audioSampleRate));
    }
    args.push("-crf", String(opts.crf ?? 26), "-preset", "veryfast");
  }

  args.push(outName);

  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    throw new Error(`Browser FFmpeg WASM exited with status ${code}.`);
  }

  const data = await ffmpeg.readFile(outName);
  try {
    await ffmpeg.deleteFile(inName);
    await ffmpeg.deleteFile(outName);
  } catch {
    // ignore virtual FS cleanup errors
  }

  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const copied = new Uint8Array(bytes.byteLength);
  copied.set(bytes);
  const mime =
    outExt === "gif"
      ? "image/gif"
      : audioOnly
        ? `audio/${outExt === "mp3" ? "mpeg" : outExt}`
        : `video/${outExt}`;
  onProgress?.(100);
  return {
    blob: new Blob([copied.buffer], { type: mime }),
    filename: outName,
    engineUsed: "browser-ffmpeg-wasm",
  };
}
