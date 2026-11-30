"use client";

import React, { createContext, useContext, useState } from "react";

interface StagedFilesContextValue {
  stagedFiles: File[];
  setStagedFiles: (files: File[]) => void;
  clearStagedFiles: () => void;
}

const StagedFilesContext = createContext<StagedFilesContextValue | null>(null);

export function StagedFilesProvider({ children }: { children: React.ReactNode }) {
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const clearStagedFiles = () => setStagedFiles([]);

  return (
    <StagedFilesContext.Provider value={{ stagedFiles, setStagedFiles, clearStagedFiles }}>
      {children}
    </StagedFilesContext.Provider>
  );
}

export function useStagedFiles(): StagedFilesContextValue {
  const ctx = useContext(StagedFilesContext);
  if (!ctx) {
    throw new Error("useStagedFiles must be used inside StagedFilesProvider");
  }
  return ctx;
}
