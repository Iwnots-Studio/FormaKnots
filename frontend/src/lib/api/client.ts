import {
  appendWorkerTokenQuery,
  ensureDesktopWorkerReady,
  getWorkerAuthHeaders,
  resolveRuntimeApiBaseUrl,
} from "@/lib/platform/runtime";

export class WorkerApiError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, opts?: { code?: string; status?: number }) {
    super(message);
    this.name = "WorkerApiError";
    this.code = opts?.code;
    this.status = opts?.status;
  }
}

export function getApiBaseUrl(): string {
  return resolveRuntimeApiBaseUrl();
}

async function workerFetch(path: string, init: RequestInit = {}): Promise<Response> {
  await ensureDesktopWorkerReady();
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(getWorkerAuthHeaders())) {
    headers.set(k, v);
  }
  return fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
  });
}

export interface WorkerProcessedResult {
  blob: Blob;
  filename: string;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
  targetReached: boolean | null;
  engineUsed: string;
  removedFields?: number;
  pipelineReport?: Array<{
    step_index: number;
    operation: string;
    input_bytes: number;
    output_bytes: number;
    duration_ms: number;
    notes: string;
  }>;
}

export interface CapabilitiesStatus {
  modes: {
    office_to_pdf: string;
    pdf_compress: string;
    ocr: string;
    media: string;
  };
  ffmpeg: string | null;
  libreoffice: string | null;
  ghostscript: string | null;
  tesseract: string | null;
}

function parseFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1] || fallback;
}

export async function fetchWorkerCapabilities(): Promise<CapabilitiesStatus | null> {
  try {
    const res = await workerFetch("/api/v1/capabilities", {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as CapabilitiesStatus;
  } catch {
    return null;
  }
}

async function extractWorkerError(res: Response, prefix: string): Promise<WorkerApiError> {
  let detail = `${prefix} (${res.status})`;
  let code: string | undefined;
  try {
    const errBody = (await res.json()) as { error?: string; message?: string; detail?: string };
    detail = errBody.message || errBody.detail || detail;
    code = errBody.error;
  } catch {
    // ignore non-json error bodies
  }
  return new WorkerApiError(detail, { code, status: res.status });
}

function buildProcessedResult(
  blob: Blob,
  getHeader: (name: string) => string | null,
  fallbackFilename: string,
  originalBytesFallback: number
): WorkerProcessedResult {
  const origHeader = getHeader("X-Original-Bytes");
  const outHeader = getHeader("X-Output-Bytes");
  const savedHeader = getHeader("X-Saved-Percent");
  const targetHeader = getHeader("X-Target-Reached");
  const engineUsed = getHeader("X-Engine-Used") || "fastapi-worker";
  const removedFields = getHeader("X-Removed-Fields");
  const pipelineRaw = getHeader("X-Pipeline-Report");

  const originalBytes = origHeader ? Number(origHeader) : originalBytesFallback;
  const outputBytes = outHeader ? Number(outHeader) : blob.size;
  const savedPercent = savedHeader
    ? Number(savedHeader)
    : originalBytes > 0
      ? Number((((originalBytes - outputBytes) / originalBytes) * 100).toFixed(2))
      : 0;

  return {
    blob,
    filename: parseFilename(getHeader("Content-Disposition"), fallbackFilename),
    originalBytes,
    outputBytes,
    savedPercent: Math.max(0, savedPercent),
    targetReached: targetHeader === "true" ? true : targetHeader === "false" ? false : null,
    engineUsed,
    removedFields: removedFields ? Number(removedFields) : undefined,
    pipelineReport: pipelineRaw ? JSON.parse(pipelineRaw) : undefined,
  };
}

async function responseToProcessedResult(
  res: Response,
  fallbackFilename: string,
  originalBytesFallback: number
): Promise<WorkerProcessedResult> {
  const blob = await res.blob();
  return buildProcessedResult(
    blob,
    (name) => res.headers.get(name),
    fallbackFilename,
    originalBytesFallback
  );
}

export interface TransferProgressInfo {
  percent: number;
  stage: "uploading" | "processing" | "done";
}

export async function postWorkerForm(
  endpoint: string,
  formData: FormData,
  fallbackFilename: string,
  originalBytesFallback: number,
  onProgress?: (info: TransferProgressInfo) => void
): Promise<WorkerProcessedResult> {
  await ensureDesktopWorkerReady();
  if (!onProgress || typeof XMLHttpRequest === "undefined") {
    const res = await workerFetch(endpoint, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      throw await extractWorkerError(res, "Worker error");
    }

    onProgress?.({ percent: 100, stage: "done" });
    return responseToProcessedResult(res, fallbackFilename, originalBytesFallback);
  }

  return new Promise<WorkerProcessedResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${getApiBaseUrl()}${endpoint}`, true);
    for (const [k, v] of Object.entries(getWorkerAuthHeaders())) {
      xhr.setRequestHeader(k, v);
    }
    xhr.responseType = "blob";

    let simPercent = 60;
    let simTimer: ReturnType<typeof setInterval> | null = null;
    const stopSim = () => {
      if (simTimer) {
        clearInterval(simTimer);
        simTimer = null;
      }
    };

    onProgress({ percent: 5, stage: "uploading" });

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const upPct = Math.round(5 + (ev.loaded / ev.total) * 50);
        onProgress({ percent: Math.min(55, upPct), stage: "uploading" });
      }
    };

    xhr.upload.onload = () => {
      simPercent = 60;
      onProgress({ percent: simPercent, stage: "processing" });
      simTimer = setInterval(() => {
        if (simPercent < 93) {
          simPercent = Math.min(93, simPercent + (simPercent < 80 ? 5 : 2));
          onProgress({ percent: simPercent, stage: "processing" });
        }
      }, 280);
    };

    xhr.onload = async () => {
      stopSim();
      const blob = xhr.response instanceof Blob ? xhr.response : new Blob();
      if (xhr.status < 200 || xhr.status >= 300) {
        let detail = `Worker error (${xhr.status})`;
        let code: string | undefined;
        try {
          const rawText = await blob.text();
          const parsed = JSON.parse(rawText) as {
            error?: string;
            message?: string;
            detail?: string;
          };
          detail = parsed.message || parsed.detail || detail;
          code = parsed.error;
        } catch {
          // ignore non-json error bodies
        }
        reject(new WorkerApiError(detail, { code, status: xhr.status }));
        return;
      }

      onProgress({ percent: 100, stage: "done" });

      resolve(
        buildProcessedResult(
          blob,
          (name) => xhr.getResponseHeader(name),
          fallbackFilename,
          originalBytesFallback
        )
      );
    };

    xhr.onerror = () => {
      stopSim();
      reject(
        new WorkerApiError("Network request to local worker failed.", {
          code: "network_unreachable",
        })
      );
    };

    xhr.send(formData);
  });
}

export async function purgeServerTempFiles(): Promise<number> {
  const res = await workerFetch("/api/v1/privacy/purge", {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error("Unable to purge temporary worker storage.");
  }
  const data = (await res.json()) as { removed_workspaces: number };
  return data.removed_workspaces;
}

export async function inspectFileMetadataOnWorker(file: File): Promise<{
  file_type: string;
  metadata: Record<string, string>;
  field_count: number;
}> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await workerFetch("/api/v1/privacy/inspect", {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    throw new Error("Metadata inspection failed on worker.");
  }
  return (await res.json()) as {
    file_type: string;
    metadata: Record<string, string>;
    field_count: number;
  };
}

export interface PdfCompareDiffPage {
  page: number;
  changed: boolean;
  image_b64: string;
}

export interface PdfCompareResult {
  page_count_a: number;
  page_count_b: number;
  changed_pages: number[];
  similarity_percent: number;
  text_diffs: Array<{ page: number; diff: string }>;
  visual_diffs: PdfCompareDiffPage[];
}

export async function comparePdfsOnWorker(fileA: File, fileB: File): Promise<PdfCompareResult> {
  const fd = new FormData();
  fd.append("file_a", fileA);
  fd.append("file_b", fileB);
  const res = await workerFetch("/api/v1/pdf/compare", {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    throw await extractWorkerError(res, "PDF comparison failed");
  }
  return (await res.json()) as PdfCompareResult;
}

export interface PdfFormFieldInfo {
  page: number;
  name: string;
  field_type: string;
  value: string | boolean | null;
  options: string[];
}

export async function inspectPdfFormsOnWorker(file: File): Promise<{
  field_count: number;
  fields: PdfFormFieldInfo[];
}> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await workerFetch("/api/v1/pdf/forms/inspect", {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    throw await extractWorkerError(res, "PDF form inspection failed");
  }
  return (await res.json()) as {
    field_count: number;
    fields: PdfFormFieldInfo[];
  };
}

export interface MediaJobProgressEvent {
  job_id: string;
  status: "queued" | "running" | "done" | "cancelled" | "error";
  progress: number;
  eta_sec: number | null;
  error?: string;
  output_bytes?: number;
}

export async function startMediaJob(
  file: File,
  options: Record<string, unknown>
): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("options_json", JSON.stringify(options));
  const res = await workerFetch("/api/v1/jobs/media", {
    method: "POST",
    body: fd,
  });
  if (!res.ok) {
    throw await extractWorkerError(res, "Failed to start media job");
  }
  const data = (await res.json()) as { job_id: string };
  return data.job_id;
}

export function subscribeMediaJobEvents(
  jobId: string,
  onEvent: (evt: MediaJobProgressEvent) => void,
  onError?: (err: Error) => void
): () => void {
  const es = new EventSource(appendWorkerTokenQuery(`${getApiBaseUrl()}/api/v1/jobs/${jobId}/events`));
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as MediaJobProgressEvent;
      onEvent(parsed);
      if (["done", "cancelled", "error"].includes(parsed.status)) {
        es.close();
      }
    } catch {
      // ignore malformed keepalive events
    }
  };
  es.onerror = () => {
    es.close();
    onError?.(
      new WorkerApiError("Lost SSE connection to media worker.", {
        code: "network_unreachable",
      })
    );
  };
  return () => es.close();
}

export async function cancelMediaJob(jobId: string): Promise<void> {
  await workerFetch(`/api/v1/jobs/${jobId}/cancel`, {
    method: "POST",
  });
}

export async function downloadMediaJob(
  jobId: string,
  fallbackFilename: string,
  originalBytesFallback: number
): Promise<WorkerProcessedResult> {
  const res = await workerFetch(`/api/v1/jobs/${jobId}/download`);
  if (!res.ok) {
    throw await extractWorkerError(res, "Media download failed");
  }
  return responseToProcessedResult(res, fallbackFilename, originalBytesFallback);
}
