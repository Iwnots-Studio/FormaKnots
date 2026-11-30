"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export default function ToolError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <AlertTriangle className="mx-auto h-10 w-10 text-red-500" />
      <h1 className="mt-3 text-xl font-bold">Unable to load tool workspace</h1>
      <div className="mt-5 flex justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="min-h-[44px] cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white"
        >
          Retry
        </button>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
