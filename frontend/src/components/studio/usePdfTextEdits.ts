"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PdfTextEdit, PdfTextRun } from "@/lib/pdf-edit/textRuns";
import {
  clearSamplingCache,
  extractPageTextRuns,
  getRunDisplayGeometry,
  sampleRunColors,
  type RunDisplayGeometry,
} from "@/lib/pdf-edit/pageText";

interface ColorSample {
  bgHex: string;
  inkHex: string;
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type PdfJsDoc = any;

/**
 * State for editing existing PDF text in PDF Studio: text runs per original
 * page, their on-screen geometry for the active page, and the user's edits.
 */
export function usePdfTextEdits(pdfDoc: PdfJsDoc, origPageNum: number | null, extraRotation: number) {
  const [runsByPage, setRunsByPage] = useState<Record<number, PdfTextRun[]>>({});
  const [geometry, setGeometry] = useState<Record<string, RunDisplayGeometry>>({});
  const [edits, setEdits] = useState<Record<string, PdfTextEdit>>({});
  const [samples, setSamples] = useState<Record<string, ColorSample>>({});
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loadingPage, setLoadingPage] = useState<number | null>(null);
  const [extractError, setExtractError] = useState<unknown>(null);
  const docRef = useRef<PdfJsDoc>(null);

  const reset = useCallback(() => {
    if (docRef.current) clearSamplingCache(docRef.current);
    docRef.current = null;
    setRunsByPage({});
    setGeometry({});
    setEdits({});
    setSamples({});
    setSelectedRunId(null);
    setExtractError(null);
  }, []);

  // Extract runs for the active page (once per page) and lay them out.
  useEffect(() => {
    if (!pdfDoc || origPageNum === null) return;
    docRef.current = pdfDoc;
    let cancelled = false;
    (async () => {
      try {
        let runs = runsByPage[origPageNum];
        if (!runs) {
          setLoadingPage(origPageNum);
          runs = await extractPageTextRuns(pdfDoc, origPageNum);
          if (cancelled) return;
          setRunsByPage((prev) => ({ ...prev, [origPageNum]: runs as PdfTextRun[] }));
        }
        const geo = await getRunDisplayGeometry(pdfDoc, origPageNum, extraRotation, runs);
        if (!cancelled) setGeometry(geo);
      } catch (err) {
        if (!cancelled) setExtractError(err);
      } finally {
        if (!cancelled) setLoadingPage(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, origPageNum, extraRotation, runsByPage]);

  const runs = useMemo(
    () => (origPageNum === null ? [] : runsByPage[origPageNum] ?? []),
    [runsByPage, origPageNum]
  );

  const selectRun = useCallback(
    async (run: PdfTextRun | null) => {
      if (!run) {
        setSelectedRunId(null);
        return;
      }
      setSelectedRunId(run.id);
      if (edits[run.id] || !pdfDoc) return;
      const sample = samples[run.id] ?? (await sampleRunColors(pdfDoc, run));
      setSamples((prev) => ({ ...prev, [run.id]: sample }));
      setEdits((prev) =>
        prev[run.id]
          ? prev
          : {
              ...prev,
              [run.id]: {
                ...run,
                newText: run.text,
                newFontSize: run.fontSize,
                colorHex: sample.inkHex,
                bgHex: sample.bgHex,
              },
            }
      );
    },
    [edits, samples, pdfDoc]
  );

  const updateEdit = useCallback((runId: string, patch: Partial<PdfTextEdit>) => {
    setEdits((prev) => (prev[runId] ? { ...prev, [runId]: { ...prev[runId], ...patch } } : prev));
  }, []);

  const revertEdit = useCallback((runId: string) => {
    setEdits((prev) => {
      const next = { ...prev };
      delete next[runId];
      return next;
    });
    setSelectedRunId((cur) => (cur === runId ? null : cur));
  }, []);

  const clearPageEdits = useCallback((pageNum: number) => {
    setEdits((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([, e]) => e.pageNum !== pageNum))
    );
    setSelectedRunId(null);
  }, []);

  const isChanged = useCallback(
    (edit: PdfTextEdit) => {
      const s = samples[edit.id];
      return (
        edit.newText !== edit.text ||
        Math.abs(edit.newFontSize - edit.fontSize) > 0.01 ||
        (s !== undefined && (s.inkHex !== edit.colorHex || s.bgHex !== edit.bgHex))
      );
    },
    [samples]
  );

  /** Edits that actually change something, ready for export. */
  const changedEdits = useMemo(
    () => Object.values(edits).filter((e) => isChanged(e)),
    [edits, isChanged]
  );

  return {
    runs,
    geometry,
    edits,
    changedEdits,
    isChanged,
    selectedRunId,
    selectedEdit:
      selectedRunId && edits[selectedRunId]?.pageNum === origPageNum ? edits[selectedRunId] : null,
    loading: loadingPage !== null && loadingPage === origPageNum,
    extractError,
    selectRun,
    updateEdit,
    revertEdit,
    clearPageEdits,
    reset,
  };
}

export type PdfTextEditsState = ReturnType<typeof usePdfTextEdits>;
